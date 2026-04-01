const Fastify = require('fastify');
const { importPKCS8, importSPKI, SignJWT, jwtVerify } = require('jose');
const { PORT_TOKEN_SERVICE, JWT_ISSUER, TOKEN_TTL_SECONDS, KEY_ROTATION_HOURS } = require('../../lib/config');
const { requireInternalApiKey } = require('../../lib/http');
const { ensureInitialKeyMaterial, rotateKeyMaterial, loadActiveSigningKey, readPublicPemByKid } = require('../../lib/keys');
const { logAudit } = require('../../lib/audit');

const app = Fastify({ logger: true });

async function issueJwt(payload) {
  const { privateKey, kid } = loadActiveSigningKey();
  const importedKey = await importPKCS8(privateKey, 'RS256');
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'RS256', kid, typ: 'JWT' })
    .setIssuer(JWT_ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
    .sign(importedKey);
}

async function verifyJwt(token) {
  const [headerBase64] = token.split('.');
  const header = JSON.parse(Buffer.from(headerBase64, 'base64url').toString('utf8'));
  const publicPem = readPublicPemByKid(header.kid);
  if (!publicPem) {
    throw new Error('unknown_kid');
  }
  const key = await importSPKI(publicPem, 'RS256');
  return jwtVerify(token, key, { issuer: JWT_ISSUER });
}

app.get('/health', async () => {
  ensureInitialKeyMaterial();
  return { ok: true, service: 'token-service' };
});

app.post('/internal/issue', async (req, reply) => {
  if (!requireInternalApiKey(req, reply)) return;
  const { sub, scope = '', client_id, acr = undefined, include_id_token = false, token_use = 'access' } = req.body || {};
  if (!sub || !client_id) return reply.code(400).send({ error: 'sub_and_client_id_required' });

  const accessPayload = {
    sub,
    aud: client_id,
    client_id,
    scope,
    token_use,
    ...(acr ? { acr } : {})
  };

  const access_token = await issueJwt(accessPayload);
  let id_token;
  if (include_id_token) {
    id_token = await issueJwt({ sub, aud: client_id, client_id, acr, token_use: 'id' });
  }

  await logAudit({ service: 'token-service', event_type: 'token_issued', actor: sub, target: client_id, metadata: { scope, acr, token_use } });
  return {
    access_token,
    id_token,
    token_type: 'Bearer',
    expires_in: TOKEN_TTL_SECONDS
  };
});

app.post('/internal/introspect', async (req, reply) => {
  if (!requireInternalApiKey(req, reply)) return;
  const { token } = req.body || {};
  if (!token) return reply.code(400).send({ error: 'token_required' });
  try {
    const verified = await verifyJwt(token);
    return { active: true, claims: verified.payload, protectedHeader: verified.protectedHeader };
  } catch (error) {
    return { active: false, error: error.message };
  }
});

app.post('/internal/rotate', async (req, reply) => {
  if (!requireInternalApiKey(req, reply)) return;
  const meta = rotateKeyMaterial();
  await logAudit({ service: 'token-service', event_type: 'signing_keys_rotated', actor: 'system', target: meta.active_kid, metadata: meta });
  return { ok: true, ...meta };
});

ensureInitialKeyMaterial();
setInterval(async () => {
  try {
    const meta = rotateKeyMaterial();
    await logAudit({ service: 'token-service', event_type: 'signing_keys_rotated', actor: 'system', target: meta.active_kid, metadata: meta });
    app.log.info({ kid: meta.active_kid }, 'rotated signing keys');
  } catch (error) {
    app.log.error(error, 'failed to rotate signing keys');
  }
}, KEY_ROTATION_HOURS * 60 * 60 * 1000);

app.listen({ port: PORT_TOKEN_SERVICE, host: '0.0.0.0' })
  .then(() => app.log.info(`token-service listening on ${PORT_TOKEN_SERVICE}`))
  .catch((error) => {
    app.log.error(error);
    process.exit(1);
  });

const Fastify = require('fastify');
const formbody = require('@fastify/formbody');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const {
  PORT_AUTH_SERVER,
  AUTH_CODE_TTL_SECONDS,
  CLIENT_REGISTRY_URL,
  CONSENT_SERVICE_URL,
  TOKEN_SERVICE_URL
} = require('../../lib/config');
const { fetchJson } = require('../../lib/http');
const { verifyPkce } = require('../../lib/pkce');
const { redis } = require('../../lib/redis');
const { enforceRateLimit } = require('../../lib/rate-limit');
const { logAudit } = require('../../lib/audit');

const app = Fastify({ logger: true });
app.register(formbody);

function parseClientAuth(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Basic ')) {
    const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
    const [client_id, client_secret] = decoded.split(':');
    return { client_id, client_secret };
  }
  return {
    client_id: req.body?.client_id,
    client_secret: req.body?.client_secret
  };
}

async function getClient(clientId) {
  return fetchJson(`${CLIENT_REGISTRY_URL}/internal/clients/${encodeURIComponent(clientId)}`);
}

async function validateClientTokenAuth(req, reply, requestedGrantType) {
  const { client_id, client_secret } = parseClientAuth(req);
  if (!client_id || !client_secret) {
    reply.code(401).send({ error: 'invalid_client', error_description: 'client credentials required' });
    return null;
  }
  const client = await getClient(client_id);
  const valid = await bcrypt.compare(client_secret, client.client_secret_hash);
  if (!valid) {
    reply.code(401).send({ error: 'invalid_client', error_description: 'client secret invalid' });
    return null;
  }
  if (!client.grant_types.includes(requestedGrantType)) {
    reply.code(400).send({ error: 'unauthorized_client' });
    return null;
  }
  if (client.require_mtls && req.headers['x-client-verify'] !== 'SUCCESS') {
    reply.code(401).send({ error: 'invalid_client', error_description: 'mTLS certificate required' });
    return null;
  }
  return client;
}

app.get('/health', async () => ({ ok: true, service: 'auth-server' }));

app.get('/authorize', async (req, reply) => {
  const rate = await enforceRateLimit(`authorize:${req.ip}`);
  if (!rate.allowed) return reply.code(429).send({ error: 'rate_limit_exceeded', retry_after: rate.retryAfter });

  const {
    response_type,
    client_id,
    redirect_uri,
    scope = 'openid',
    state,
    code_challenge,
    code_challenge_method = 'S256',
    consent_id
  } = req.query || {};

  if (response_type !== 'code') return reply.code(400).send({ error: 'unsupported_response_type' });
  if (!client_id || !redirect_uri) return reply.code(400).send({ error: 'client_id_and_redirect_uri_required' });

  const client = await getClient(client_id);
  if (!client.redirect_uris.includes(redirect_uri)) {
    return reply.code(400).send({ error: 'invalid_redirect_uri' });
  }
  if (client.require_pkce && (!code_challenge || code_challenge_method !== 'S256')) {
    return reply.code(400).send({ error: 'pkce_required', error_description: 'S256 PKCE is mandatory' });
  }

  const user_id = req.headers['x-user-id'];
  const sca_passed = req.headers['x-sca-passed'] === 'true';
  const acr = req.headers['x-acr'] || 'urn:bank:sca:otp';
  if (!user_id || !sca_passed) {
    return reply.code(401).send({
      error: 'login_required',
      error_description: 'Authenticate the user and complete SCA before calling /authorize',
      demo_hint: 'Use identity-service then call /authorize with x-user-id and x-sca-passed=true headers'
    });
  }

  if (consent_id) {
    const consent = await fetchJson(`${CONSENT_SERVICE_URL}/internal/consents/${encodeURIComponent(consent_id)}`);
    if (consent.status !== 'approved') return reply.code(400).send({ error: 'consent_not_approved' });
    if (consent.user_id !== user_id || consent.client_id !== client_id) {
      return reply.code(400).send({ error: 'consent_context_mismatch' });
    }
  }

  const code = `code-${crypto.randomUUID()}`;
  await redis.setex(
    `auth_code:${code}`,
    AUTH_CODE_TTL_SECONDS,
    JSON.stringify({
      code,
      client_id,
      redirect_uri,
      scope,
      user_id,
      acr,
      code_challenge,
      code_challenge_method,
      consent_id: consent_id || null,
      created_at: new Date().toISOString()
    })
  );

  await logAudit({ service: 'auth-server', event_type: 'authorization_code_issued', actor: user_id, target: client_id, ip: req.ip, metadata: { scope, consent_id, acr } });
  const location = `${redirect_uri}${redirect_uri.includes('?') ? '&' : '?'}code=${encodeURIComponent(code)}${state ? `&state=${encodeURIComponent(state)}` : ''}`;
  return reply.redirect(location);
});

app.post('/token', async (req, reply) => {
  const rate = await enforceRateLimit(`token:${req.ip}`);
  if (!rate.allowed) return reply.code(429).send({ error: 'rate_limit_exceeded', retry_after: rate.retryAfter });

  const grant_type = req.body?.grant_type;
  if (!grant_type) return reply.code(400).send({ error: 'grant_type_required' });

  if (grant_type === 'authorization_code') {
    const client = await validateClientTokenAuth(req, reply, 'authorization_code');
    if (!client) return;

    const { code, redirect_uri, code_verifier } = req.body;
    const raw = await redis.get(`auth_code:${code}`);
    if (!raw) return reply.code(400).send({ error: 'invalid_grant', error_description: 'authorization code invalid or expired' });
    const stored = JSON.parse(raw);

    if (stored.client_id !== client.client_id || stored.redirect_uri !== redirect_uri) {
      return reply.code(400).send({ error: 'invalid_grant', error_description: 'redirect URI or client mismatch' });
    }
    if (!verifyPkce(code_verifier, stored.code_challenge, stored.code_challenge_method)) {
      return reply.code(400).send({ error: 'invalid_grant', error_description: 'PKCE verification failed' });
    }

    await redis.del(`auth_code:${code}`);
    const tokenResponse = await fetchJson(`${TOKEN_SERVICE_URL}/internal/issue`, {
      method: 'POST',
      body: JSON.stringify({
        sub: stored.user_id,
        scope: stored.scope,
        client_id: client.client_id,
        acr: stored.acr,
        include_id_token: stored.scope.split(/\s+/).includes('openid'),
        token_use: 'access'
      })
    });

    await logAudit({ service: 'auth-server', event_type: 'token_exchanged', actor: stored.user_id, target: client.client_id, ip: req.ip, metadata: { grant_type } });
    return tokenResponse;
  }

  if (grant_type === 'client_credentials') {
    const client = await validateClientTokenAuth(req, reply, 'client_credentials');
    if (!client) return;
    const requestedScope = (req.body?.scope || '').trim();
    const allowedScopes = client.scopes || [];
    const grantedScopes = requestedScope
      ? requestedScope.split(/\s+/).filter((scope) => allowedScopes.includes(scope))
      : allowedScopes;

    const tokenResponse = await fetchJson(`${TOKEN_SERVICE_URL}/internal/issue`, {
      method: 'POST',
      body: JSON.stringify({
        sub: client.client_id,
        scope: grantedScopes.join(' '),
        client_id: client.client_id,
        token_use: 'access'
      })
    });

    await logAudit({ service: 'auth-server', event_type: 'client_credentials_issued', actor: client.client_id, target: client.client_id, ip: req.ip, metadata: { grant_type, scope: grantedScopes } });
    return tokenResponse;
  }

  return reply.code(400).send({ error: 'unsupported_grant_type' });
});

app.post('/introspect', async (req, reply) => {
  const client = await validateClientTokenAuth(req, reply, 'client_credentials');
  if (!client) return;
  const { token } = req.body || {};
  if (!token) return reply.code(400).send({ error: 'token_required' });
  const result = await fetchJson(`${TOKEN_SERVICE_URL}/internal/introspect`, {
    method: 'POST',
    body: JSON.stringify({ token })
  });
  return result;
});

app.listen({ port: PORT_AUTH_SERVER, host: '0.0.0.0' })
  .then(() => app.log.info(`auth-server listening on ${PORT_AUTH_SERVER}`))
  .catch((error) => {
    app.log.error(error);
    process.exit(1);
  });

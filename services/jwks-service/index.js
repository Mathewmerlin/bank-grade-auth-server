const Fastify = require('fastify');
const { PORT_JWKS_SERVICE, JWT_ISSUER } = require('../../lib/config');
const { loadPublicJwks, ensureInitialKeyMaterial } = require('../../lib/keys');

const app = Fastify({ logger: true });

app.get('/health', async () => {
  ensureInitialKeyMaterial();
  return { ok: true, service: 'jwks-service' };
});

app.get('/.well-known/jwks.json', async () => {
  const jwks = await loadPublicJwks();
  return {
    issuer: JWT_ISSUER,
    rotated_at: jwks.rotated_at,
    keys: jwks.keys
  };
});

app.listen({ port: PORT_JWKS_SERVICE, host: '0.0.0.0' })
  .then(() => app.log.info(`jwks-service listening on ${PORT_JWKS_SERVICE}`))
  .catch((error) => {
    app.log.error(error);
    process.exit(1);
  });

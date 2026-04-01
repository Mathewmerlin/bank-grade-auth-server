const Fastify = require('fastify');
const bcrypt = require('bcryptjs');
const { PORT_CLIENT_REGISTRY, DEMO_CLIENT_ID, DEMO_CLIENT_SECRET, DEMO_REDIRECT_URI } = require('../../lib/config');
const { query, healthcheck } = require('../../lib/db');
const { requireInternalApiKey } = require('../../lib/http');
const { logAudit } = require('../../lib/audit');

const app = Fastify({ logger: true });

async function seedDemoClient() {
  const hash = await bcrypt.hash(DEMO_CLIENT_SECRET, 12);
  await query(
    `INSERT INTO oauth_clients (client_id, client_secret_hash, redirect_uris, grant_types, scopes, token_endpoint_auth_method, require_pkce, require_mtls)
     VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6, $7, $8)
     ON CONFLICT (client_id) DO NOTHING`,
    [
      DEMO_CLIENT_ID,
      hash,
      JSON.stringify([DEMO_REDIRECT_URI]),
      JSON.stringify(['authorization_code', 'client_credentials']),
      JSON.stringify(['openid', 'accounts', 'payments', 'internal']),
      'client_secret_basic',
      true,
      false
    ]
  );
}

async function getClient(clientId) {
  const result = await query('SELECT * FROM oauth_clients WHERE client_id = $1', [clientId]);
  return result.rows[0] || null;
}

function publicClientRow(row) {
  if (!row) return null;
  return {
    client_id: row.client_id,
    redirect_uris: row.redirect_uris,
    grant_types: row.grant_types,
    scopes: row.scopes,
    token_endpoint_auth_method: row.token_endpoint_auth_method,
    require_pkce: row.require_pkce,
    require_mtls: row.require_mtls,
    created_at: row.created_at
  };
}

app.get('/health', async () => {
  await healthcheck();
  return { ok: true, service: 'client-registry' };
});

app.get('/internal/clients/:clientId', async (req, reply) => {
  if (!requireInternalApiKey(req, reply)) return;
  const client = await getClient(req.params.clientId);
  if (!client) return reply.code(404).send({ error: 'client_not_found' });
  return client;
});

app.get('/clients', async () => {
  const result = await query('SELECT * FROM oauth_clients ORDER BY created_at DESC LIMIT 100');
  return { items: result.rows.map(publicClientRow) };
});

app.post('/clients', async (req, reply) => {
  const {
    client_id,
    client_secret,
    redirect_uris = [],
    grant_types = ['authorization_code'],
    scopes = ['openid'],
    token_endpoint_auth_method = 'client_secret_basic',
    require_pkce = true,
    require_mtls = false
  } = req.body || {};

  if (!client_id || !client_secret || !Array.isArray(redirect_uris) || redirect_uris.length === 0) {
    return reply.code(400).send({ error: 'invalid_client_registration_request' });
  }

  const hash = await bcrypt.hash(client_secret, 12);
  await query(
    `INSERT INTO oauth_clients (client_id, client_secret_hash, redirect_uris, grant_types, scopes, token_endpoint_auth_method, require_pkce, require_mtls)
     VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6, $7, $8)`,
    [client_id, hash, JSON.stringify(redirect_uris), JSON.stringify(grant_types), JSON.stringify(scopes), token_endpoint_auth_method, require_pkce, require_mtls]
  );

  await logAudit({ service: 'client-registry', event_type: 'client_registered', actor: client_id, target: client_id, metadata: { grant_types, scopes } });
  const client = await getClient(client_id);
  return reply.code(201).send(publicClientRow(client));
});

app.ready()
  .then(seedDemoClient)
  .then(() => app.listen({ port: PORT_CLIENT_REGISTRY, host: '0.0.0.0' }))
  .then(() => app.log.info(`client-registry listening on ${PORT_CLIENT_REGISTRY}`))
  .catch((error) => {
    app.log.error(error);
    process.exit(1);
  });

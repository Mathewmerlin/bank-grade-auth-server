const Fastify = require('fastify');
const crypto = require('crypto');
const { PORT_CONSENT_SERVICE } = require('../../lib/config');
const { query, healthcheck } = require('../../lib/db');
const { requireInternalApiKey } = require('../../lib/http');
const { logAudit } = require('../../lib/audit');

const app = Fastify({ logger: true });

app.get('/health', async () => {
  await healthcheck();
  return { ok: true, service: 'consent-service' };
});

app.post('/consents', async (req, reply) => {
  const { user_id, client_id, scopes = [], status = 'pending' } = req.body || {};
  if (!user_id || !client_id || !Array.isArray(scopes) || scopes.length === 0) {
    return reply.code(400).send({ error: 'user_id_client_id_and_scopes_required' });
  }
  const id = `consent-${crypto.randomUUID()}`;
  await query(
    `INSERT INTO consents (id, user_id, client_id, scope, status, approved_at)
     VALUES ($1, $2, $3, $4, $5, CASE WHEN $5 = 'approved' THEN NOW() ELSE NULL END)`,
    [id, user_id, client_id, scopes.join(' '), status]
  );
  await logAudit({ service: 'consent-service', event_type: 'consent_created', actor: user_id, target: id, metadata: { client_id, scopes, status } });
  return reply.code(201).send({ id, user_id, client_id, scopes, status });
});

app.post('/consents/:id/approve', async (req, reply) => {
  const result = await query(`UPDATE consents SET status = 'approved', approved_at = NOW() WHERE id = $1 RETURNING *`, [req.params.id]);
  const consent = result.rows[0];
  if (!consent) return reply.code(404).send({ error: 'consent_not_found' });
  await logAudit({ service: 'consent-service', event_type: 'consent_approved', actor: consent.user_id, target: consent.id, metadata: { client_id: consent.client_id, scope: consent.scope } });
  return consent;
});

app.post('/consents/:id/revoke', async (req, reply) => {
  const result = await query(`UPDATE consents SET status = 'revoked', revoked_at = NOW() WHERE id = $1 RETURNING *`, [req.params.id]);
  const consent = result.rows[0];
  if (!consent) return reply.code(404).send({ error: 'consent_not_found' });
  await logAudit({ service: 'consent-service', event_type: 'consent_revoked', actor: consent.user_id, target: consent.id, metadata: { client_id: consent.client_id, scope: consent.scope } });
  return consent;
});

app.get('/consents', async (req) => {
  const { user_id, client_id, status } = req.query || {};
  const clauses = [];
  const params = [];
  if (user_id) { params.push(user_id); clauses.push(`user_id = $${params.length}`); }
  if (client_id) { params.push(client_id); clauses.push(`client_id = $${params.length}`); }
  if (status) { params.push(status); clauses.push(`status = $${params.length}`); }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const result = await query(`SELECT * FROM consents ${where} ORDER BY created_at DESC LIMIT 100`, params);
  return { items: result.rows };
});

app.get('/internal/consents/:id', async (req, reply) => {
  if (!requireInternalApiKey(req, reply)) return;
  const result = await query('SELECT * FROM consents WHERE id = $1', [req.params.id]);
  const consent = result.rows[0];
  if (!consent) return reply.code(404).send({ error: 'consent_not_found' });
  return consent;
});

app.listen({ port: PORT_CONSENT_SERVICE, host: '0.0.0.0' })
  .then(() => app.log.info(`consent-service listening on ${PORT_CONSENT_SERVICE}`))
  .catch((error) => {
    app.log.error(error);
    process.exit(1);
  });

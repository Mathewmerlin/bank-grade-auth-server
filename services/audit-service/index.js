const Fastify = require('fastify');
const { PORT_AUDIT_SERVICE } = require('../../lib/config');
const { query, healthcheck } = require('../../lib/db');
const { requireInternalApiKey } = require('../../lib/http');

const app = Fastify({ logger: true });

app.get('/health', async () => {
  await healthcheck();
  return { ok: true, service: 'audit-service' };
});

app.post('/events', async (req, reply) => {
  if (!requireInternalApiKey(req, reply)) return;
  const {
    service = 'unknown',
    event_type = 'unknown',
    actor = null,
    target = null,
    ip = req.ip,
    metadata = {}
  } = req.body || {};

  const result = await query(
    `INSERT INTO audit_events (service, event_type, actor, target, ip, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, created_at`,
    [service, event_type, actor, target, ip, metadata]
  );

  return { ok: true, id: result.rows[0].id, created_at: result.rows[0].created_at };
});

app.get('/events', async (req) => {
  const { service, event_type, actor, limit = 50 } = req.query || {};
  const clauses = [];
  const params = [];
  if (service) { params.push(service); clauses.push(`service = $${params.length}`); }
  if (event_type) { params.push(event_type); clauses.push(`event_type = $${params.length}`); }
  if (actor) { params.push(actor); clauses.push(`actor = $${params.length}`); }
  params.push(Math.min(Number(limit) || 50, 200));
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const result = await query(
    `SELECT id, service, event_type, actor, target, ip, metadata, created_at
     FROM audit_events ${where}
     ORDER BY id DESC
     LIMIT $${params.length}`,
    params
  );
  return { items: result.rows };
});

app.listen({ port: PORT_AUDIT_SERVICE, host: '0.0.0.0' })
  .then(() => app.log.info(`audit-service listening on ${PORT_AUDIT_SERVICE}`))
  .catch((error) => {
    app.log.error(error);
    process.exit(1);
  });

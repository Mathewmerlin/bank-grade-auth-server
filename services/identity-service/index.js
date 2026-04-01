const Fastify = require('fastify');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { PORT_IDENTITY_SERVICE, DEMO_MODE, DEMO_USER_EMAIL, DEMO_USER_PASSWORD } = require('../../lib/config');
const { query, healthcheck } = require('../../lib/db');
const { logAudit } = require('../../lib/audit');

const app = Fastify({ logger: true });

async function seedDemoUser() {
  const hash = await bcrypt.hash(DEMO_USER_PASSWORD, 12);
  await query(
    `INSERT INTO users (id, email, password_hash, mfa_enabled, sca_methods, kyc_status)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)
     ON CONFLICT (id) DO NOTHING`,
    ['user-demo', DEMO_USER_EMAIL, hash, true, JSON.stringify(['otp']), 'verified']
  );
}

app.get('/health', async () => {
  await healthcheck();
  return { ok: true, service: 'identity-service' };
});

app.post('/users/register', async (req, reply) => {
  const { email, password, mfa_enabled = true, kyc_status = 'pending' } = req.body || {};
  if (!email || !password) return reply.code(400).send({ error: 'email_and_password_required' });
  const id = `user-${crypto.randomUUID()}`;
  const hash = await bcrypt.hash(password, 12);
  await query(
    `INSERT INTO users (id, email, password_hash, mfa_enabled, sca_methods, kyc_status)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
    [id, email, hash, mfa_enabled, JSON.stringify(['otp']), kyc_status]
  );
  await logAudit({ service: 'identity-service', event_type: 'user_registered', actor: id, target: id, metadata: { email, kyc_status } });
  return reply.code(201).send({ id, email, mfa_enabled, kyc_status });
});

app.post('/auth/password/verify', async (req, reply) => {
  const { email, password } = req.body || {};
  const result = await query('SELECT id, email, password_hash, mfa_enabled, kyc_status FROM users WHERE email = $1', [email]);
  const user = result.rows[0];
  if (!user) return reply.code(401).send({ error: 'invalid_credentials' });
  const valid = await bcrypt.compare(password || '', user.password_hash);
  if (!valid) {
    await logAudit({ service: 'identity-service', event_type: 'password_verify_failed', actor: user.id, target: user.id, metadata: { email } });
    return reply.code(401).send({ error: 'invalid_credentials' });
  }
  await logAudit({ service: 'identity-service', event_type: 'password_verified', actor: user.id, target: user.id, metadata: { email } });
  return { user_id: user.id, email: user.email, mfa_required: user.mfa_enabled, kyc_status: user.kyc_status };
});

app.post('/auth/sca/challenge', async (req, reply) => {
  const { user_id, method = 'otp' } = req.body || {};
  if (!user_id) return reply.code(400).send({ error: 'user_id_required' });
  const challenge_id = `sca-${crypto.randomUUID()}`;
  const otp_code = `${Math.floor(100000 + Math.random() * 900000)}`;
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

  await query(
    `INSERT INTO sca_challenges (id, user_id, otp_code, method, status, expires_at)
     VALUES ($1, $2, $3, $4, 'pending', $5)`,
    [challenge_id, user_id, otp_code, method, expiresAt]
  );

  await logAudit({ service: 'identity-service', event_type: 'sca_challenge_created', actor: user_id, target: challenge_id, metadata: { method } });
  return {
    challenge_id,
    method,
    expires_at: expiresAt,
    ...(DEMO_MODE ? { otp_code } : {})
  };
});

app.post('/auth/sca/verify', async (req, reply) => {
  const { challenge_id, otp_code } = req.body || {};
  const result = await query('SELECT * FROM sca_challenges WHERE id = $1', [challenge_id]);
  const challenge = result.rows[0];
  if (!challenge) return reply.code(404).send({ error: 'challenge_not_found' });
  if (challenge.status !== 'pending') return reply.code(400).send({ error: 'challenge_not_pending' });
  if (new Date(challenge.expires_at) < new Date()) return reply.code(400).send({ error: 'challenge_expired' });
  if (challenge.otp_code !== otp_code) {
    await logAudit({ service: 'identity-service', event_type: 'sca_verify_failed', actor: challenge.user_id, target: challenge_id, metadata: { method: challenge.method } });
    return reply.code(401).send({ error: 'invalid_otp' });
  }

  await query(`UPDATE sca_challenges SET status = 'verified', verified_at = NOW() WHERE id = $1`, [challenge_id]);
  await logAudit({ service: 'identity-service', event_type: 'sca_verified', actor: challenge.user_id, target: challenge_id, metadata: { method: challenge.method } });

  return {
    user_id: challenge.user_id,
    sca_passed: true,
    method: challenge.method,
    acr: 'urn:bank:sca:otp'
  };
});

app.get('/users/:id', async (req, reply) => {
  const result = await query('SELECT id, email, mfa_enabled, sca_methods, kyc_status, created_at FROM users WHERE id = $1', [req.params.id]);
  const user = result.rows[0];
  if (!user) return reply.code(404).send({ error: 'user_not_found' });
  return user;
});

app.ready()
  .then(seedDemoUser)
  .then(() => app.listen({ port: PORT_IDENTITY_SERVICE, host: '0.0.0.0' }))
  .then(() => app.log.info(`identity-service listening on ${PORT_IDENTITY_SERVICE}`))
  .catch((error) => {
    app.log.error(error);
    process.exit(1);
  });

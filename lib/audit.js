const { AUDIT_SERVICE_URL } = require('./config');
const { fetchJson } = require('./http');

async function logAudit(event) {
  try {
    await fetchJson(`${AUDIT_SERVICE_URL}/events`, {
      method: 'POST',
      body: JSON.stringify(event)
    });
  } catch (error) {
    console.error('audit_log_failed', error.message);
  }
}

module.exports = { logAudit };

const { INTERNAL_API_KEY } = require('./config');

async function fetchJson(url, options = {}) {
  const headers = {
    'content-type': 'application/json',
    'x-internal-api-key': INTERNAL_API_KEY,
    ...(options.headers || {})
  };
  const response = await fetch(url, { ...options, headers });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!response.ok) {
    const error = new Error(data.message || data.error || `HTTP ${response.status}`);
    error.statusCode = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

function requireInternalApiKey(req, reply) {
  const key = req.headers['x-internal-api-key'];
  if (key !== INTERNAL_API_KEY) {
    reply.code(401).send({ error: 'unauthorized_internal_call' });
    return false;
  }
  return true;
}

module.exports = { fetchJson, requireInternalApiKey };

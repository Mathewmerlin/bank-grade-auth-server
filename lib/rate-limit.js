const { redis } = require('./redis');
const { RATE_LIMIT_WINDOW_SECONDS, RATE_LIMIT_MAX_REQUESTS } = require('./config');

async function enforceRateLimit(key, limit = RATE_LIMIT_MAX_REQUESTS, windowSeconds = RATE_LIMIT_WINDOW_SECONDS) {
  const current = await redis.incr(key);
  if (current === 1) {
    await redis.expire(key, windowSeconds);
  }
  return {
    allowed: current <= limit,
    current,
    limit,
    retryAfter: windowSeconds
  };
}

module.exports = { enforceRateLimit };

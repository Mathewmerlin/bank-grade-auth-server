const Redis = require('ioredis');

const REDIS_HOST = process.env.REDIS_HOST || 'redis';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function createRedisClient(retries = 10, delay = 3000) {
  let client;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      client = new Redis({ host: REDIS_HOST, port: REDIS_PORT });
      await client.ping();
      console.log(`✅ Connected to Redis on ${REDIS_HOST}:${REDIS_PORT}`);
      return client;
    } catch (err) {
      console.log(`⚠️  Redis connection failed (attempt ${attempt}/${retries})`);
      if (attempt === retries) throw err;
      await wait(delay);
    }
  }
}

module.exports = createRedisClient;

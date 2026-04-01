module.exports = {
  databaseUrl: process.env.DATABASE_URL || 'postgres://bank_user:password@postgres:5432/bank_user',
  redisUrl: process.env.REDIS_URL || 'redis://redis:6379',
  authServerUrl: process.env.AUTH_SERVER_URL || 'http://localhost:4000',
  authServerPort: process.env.AUTH_SERVER_PORT || 4000
};

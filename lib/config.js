require('dotenv').config();

function env(name, fallback = undefined) {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function envAny(names, fallback = undefined) {
  for (const name of names) {
    if (process.env[name] !== undefined) {
      return process.env[name];
    }
  }
  if (fallback !== undefined) {
    return fallback;
  }
  throw new Error(`Missing required environment variable: ${names.join(' or ')}`);
}

function optionalEnv(name) {
  return process.env[name];
}

function buildDatabaseUrl() {
  const explicitUrl = optionalEnv('DATABASE_URL');
  if (explicitUrl) {
    return explicitUrl;
  }

  const host = optionalEnv('POSTGRES_HOST');
  const database = optionalEnv('POSTGRES_DB');
  const user = optionalEnv('POSTGRES_USER');
  const password = optionalEnv('POSTGRES_PASSWORD');

  if (host && database && user && password) {
    const port = optionalEnv('POSTGRES_PORT') || '5432';
    return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${database}`;
  }

  return undefined;
}

const PORT_AUTH_SERVER = Number(envAny(['PORT_AUTH_SERVER', 'AUTH_SERVER_PORT'], '4000'));
const PORT_TOKEN_SERVICE = Number(envAny(['PORT_TOKEN_SERVICE', 'TOKEN_SERVICE_PORT'], '4002'));
const PORT_JWKS_SERVICE = Number(envAny(['PORT_JWKS_SERVICE', 'JWKS_SERVICE_PORT'], '4001'));
const PORT_IDENTITY_SERVICE = Number(envAny(['PORT_IDENTITY_SERVICE', 'IDENTITY_SERVICE_PORT'], '4003'));
const PORT_CONSENT_SERVICE = Number(envAny(['PORT_CONSENT_SERVICE', 'CONSENT_SERVICE_PORT'], '4004'));
const PORT_CLIENT_REGISTRY = Number(envAny(['PORT_CLIENT_REGISTRY', 'CLIENT_REGISTRY_PORT'], '4005'));
const PORT_AUDIT_SERVICE = Number(envAny(['PORT_AUDIT_SERVICE', 'AUDIT_SERVICE_PORT'], '4006'));

module.exports = {
  env,
  envAny,
  NODE_ENV: env('NODE_ENV', 'development'),
  DEMO_MODE: env('DEMO_MODE', 'true') === 'true',
  INTERNAL_API_KEY: env('INTERNAL_API_KEY', 'change-this-in-production'),
  JWT_ISSUER: env('JWT_ISSUER', 'https://localhost'),
  KEY_ROTATION_HOURS: Number(env('KEY_ROTATION_HOURS', '24')),
  KEYS_DIR: env('KEYS_DIR', './keys'),
  TOKEN_TTL_SECONDS: Number(env('TOKEN_TTL_SECONDS', '900')),
  AUTH_CODE_TTL_SECONDS: Number(env('AUTH_CODE_TTL_SECONDS', '300')),
  DATABASE_URL: envAny(['DATABASE_URL'], buildDatabaseUrl()),
  REDIS_URL: envAny(['REDIS_URL'], `redis://${env('REDIS_HOST', 'localhost')}:${env('REDIS_PORT', '6379')}`),
  AUTH_SERVER_URL: env('AUTH_SERVER_URL', `http://localhost:${PORT_AUTH_SERVER}`),
  TOKEN_SERVICE_URL: env('TOKEN_SERVICE_URL', `http://localhost:${PORT_TOKEN_SERVICE}`),
  JWKS_SERVICE_URL: env('JWKS_SERVICE_URL', `http://localhost:${PORT_JWKS_SERVICE}`),
  IDENTITY_SERVICE_URL: env('IDENTITY_SERVICE_URL', `http://localhost:${PORT_IDENTITY_SERVICE}`),
  CONSENT_SERVICE_URL: env('CONSENT_SERVICE_URL', `http://localhost:${PORT_CONSENT_SERVICE}`),
  CLIENT_REGISTRY_URL: env('CLIENT_REGISTRY_URL', `http://localhost:${PORT_CLIENT_REGISTRY}`),
  AUDIT_SERVICE_URL: env('AUDIT_SERVICE_URL', `http://localhost:${PORT_AUDIT_SERVICE}`),
  PORT_AUTH_SERVER,
  PORT_TOKEN_SERVICE,
  PORT_JWKS_SERVICE,
  PORT_IDENTITY_SERVICE,
  PORT_CONSENT_SERVICE,
  PORT_CLIENT_REGISTRY,
  PORT_AUDIT_SERVICE,
  RATE_LIMIT_WINDOW_SECONDS: Number(env('REDIS_RATE_LIMIT_WINDOW_SECONDS', '60')),
  RATE_LIMIT_MAX_REQUESTS: Number(env('REDIS_RATE_LIMIT_MAX_REQUESTS', '60')),
  DEMO_USER_EMAIL: env('DEMO_USER_EMAIL', 'demo.user@example.com'),
  DEMO_USER_PASSWORD: env('DEMO_USER_PASSWORD', 'DemoBank!123'),
  DEMO_CLIENT_ID: env('DEMO_CLIENT_ID', 'demo-web'),
  DEMO_CLIENT_SECRET: env('DEMO_CLIENT_SECRET', 'DemoClientSecret!123'),
  DEMO_REDIRECT_URI: env('DEMO_REDIRECT_URI', 'https://oauthdebugger.com/debug')
};

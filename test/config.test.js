const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const CONFIG_PATH = require.resolve('../lib/config');

function withEnv(overrides, run) {
  const previous = {};

  for (const [key, value] of Object.entries(overrides)) {
    previous[key] = process.env[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }

  try {
    return run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

function loadConfigFresh() {
  delete require.cache[CONFIG_PATH];
  return require('../lib/config');
}

function withIsolatedCwd(run) {
  const previousCwd = process.cwd();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bank-auth-config-'));

  process.chdir(tempDir);

  try {
    return run();
  } finally {
    process.chdir(previousCwd);
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

test('config supports legacy *_PORT names and derives DATABASE_URL from postgres variables', () => {
  withIsolatedCwd(() =>
    withEnv(
      {
        DATABASE_URL: undefined,
        POSTGRES_HOST: 'db.internal',
        POSTGRES_PORT: '5544',
        POSTGRES_DB: 'bank_auth',
        POSTGRES_USER: 'bank user',
        POSTGRES_PASSWORD: 'p@ss word',
        PORT_AUTH_SERVER: undefined,
        AUTH_SERVER_PORT: '4100',
        PORT_TOKEN_SERVICE: undefined,
        TOKEN_SERVICE_PORT: '4102',
        PORT_JWKS_SERVICE: undefined,
        JWKS_SERVICE_PORT: '4101',
        PORT_IDENTITY_SERVICE: undefined,
        IDENTITY_SERVICE_PORT: '4103',
        PORT_CONSENT_SERVICE: undefined,
        CONSENT_SERVICE_PORT: '4104',
        PORT_CLIENT_REGISTRY: undefined,
        CLIENT_REGISTRY_PORT: '4105',
        PORT_AUDIT_SERVICE: undefined,
        AUDIT_SERVICE_PORT: '4106',
        AUTH_SERVER_URL: undefined,
        TOKEN_SERVICE_URL: undefined,
        JWKS_SERVICE_URL: undefined,
        IDENTITY_SERVICE_URL: undefined,
        CONSENT_SERVICE_URL: undefined,
        CLIENT_REGISTRY_URL: undefined,
        AUDIT_SERVICE_URL: undefined,
        REDIS_URL: undefined,
        REDIS_HOST: 'redis.internal',
        REDIS_PORT: '6381'
      },
      () => {
        const config = loadConfigFresh();

        assert.equal(config.DATABASE_URL, 'postgresql://bank%20user:p%40ss%20word@db.internal:5544/bank_auth');
        assert.equal(config.REDIS_URL, 'redis://redis.internal:6381');
        assert.equal(config.PORT_AUTH_SERVER, 4100);
        assert.equal(config.PORT_TOKEN_SERVICE, 4102);
        assert.equal(config.PORT_JWKS_SERVICE, 4101);
        assert.equal(config.PORT_IDENTITY_SERVICE, 4103);
        assert.equal(config.PORT_CONSENT_SERVICE, 4104);
        assert.equal(config.PORT_CLIENT_REGISTRY, 4105);
        assert.equal(config.PORT_AUDIT_SERVICE, 4106);
        assert.equal(config.AUTH_SERVER_URL, 'http://localhost:4100');
        assert.equal(config.TOKEN_SERVICE_URL, 'http://localhost:4102');
        assert.equal(config.AUDIT_SERVICE_URL, 'http://localhost:4106');
      }
    )
  );
});

test('config prefers explicit DATABASE_URL and PORT_* names when present', () => {
  withIsolatedCwd(() =>
    withEnv(
      {
        DATABASE_URL: 'postgresql://explicit-user:explicit-pass@explicit-host:5432/explicit-db',
        PORT_AUTH_SERVER: '5000',
        AUTH_SERVER_PORT: '4100',
        AUTH_SERVER_URL: undefined
      },
      () => {
        const config = loadConfigFresh();

        assert.equal(config.DATABASE_URL, 'postgresql://explicit-user:explicit-pass@explicit-host:5432/explicit-db');
        assert.equal(config.PORT_AUTH_SERVER, 5000);
        assert.equal(config.AUTH_SERVER_URL, 'http://localhost:5000');
      }
    )
  );
});

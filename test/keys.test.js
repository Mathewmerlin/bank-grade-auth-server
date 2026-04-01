const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const CONFIG_PATH = require.resolve('../lib/config');
const KEYS_PATH = require.resolve('../lib/keys');

function loadKeysModule(tempDir) {
  const previousKeysDir = process.env.KEYS_DIR;
  process.env.KEYS_DIR = tempDir;

  delete require.cache[CONFIG_PATH];
  delete require.cache[KEYS_PATH];

  const keys = require('../lib/keys');

  return {
    keys,
    restore() {
      delete require.cache[CONFIG_PATH];
      delete require.cache[KEYS_PATH];
      if (previousKeysDir === undefined) {
        delete process.env.KEYS_DIR;
      } else {
        process.env.KEYS_DIR = previousKeysDir;
      }
    }
  };
}

test('key helpers create, rotate, and expose JWKS material', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bank-auth-keys-'));
  const { keys, restore } = loadKeysModule(tempDir);

  try {
    const initial = keys.ensureInitialKeyMaterial();
    const active = keys.loadActiveSigningKey();

    assert.equal(typeof initial.active_kid, 'string');
    assert.equal(active.kid, initial.active_kid);
    assert.match(active.privateKey, /BEGIN PRIVATE KEY/);
    assert.match(active.publicKey, /BEGIN PUBLIC KEY/);

    const rotated = keys.rotateKeyMaterial();
    const jwks = await keys.loadPublicJwks();

    assert.notEqual(rotated.active_kid, initial.active_kid);
    assert.equal(jwks.keys.length, 2);
    assert.deepEqual(
      jwks.keys.map((key) => key.kid).sort(),
      [initial.active_kid, rotated.active_kid].sort()
    );
    assert.match(keys.readPublicPemByKid(initial.active_kid), /BEGIN PUBLIC KEY/);
    assert.match(keys.readPublicPemByKid(rotated.active_kid), /BEGIN PUBLIC KEY/);
    assert.equal(keys.readPublicPemByKid('missing-kid'), null);
  } finally {
    restore();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

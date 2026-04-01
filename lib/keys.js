const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { importSPKI, exportJWK } = require('jose');
const { KEYS_DIR } = require('./config');

const META_FILE = path.join(KEYS_DIR, 'meta.json');
const ACTIVE_PRIVATE_FILE = path.join(KEYS_DIR, 'active_private.pem');
const ACTIVE_PUBLIC_FILE = path.join(KEYS_DIR, 'active_public.pem');
const PREVIOUS_PUBLIC_FILE = path.join(KEYS_DIR, 'previous_public.pem');
const PREVIOUS_KID_FILE = path.join(KEYS_DIR, 'previous_kid.txt');

function ensureDir() {
  fs.mkdirSync(KEYS_DIR, { recursive: true });
}

function generateKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
  return { publicKey, privateKey, kid: `key-${Date.now()}` };
}

function writeMeta(meta) {
  fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2));
}

function readMeta() {
  if (!fs.existsSync(META_FILE)) return null;
  return JSON.parse(fs.readFileSync(META_FILE, 'utf8'));
}

function ensureInitialKeyMaterial() {
  ensureDir();
  const meta = readMeta();
  if (meta && fs.existsSync(ACTIVE_PRIVATE_FILE) && fs.existsSync(ACTIVE_PUBLIC_FILE)) {
    return meta;
  }
  const pair = generateKeyPair();
  fs.writeFileSync(ACTIVE_PRIVATE_FILE, pair.privateKey);
  fs.writeFileSync(ACTIVE_PUBLIC_FILE, pair.publicKey);
  writeMeta({ active_kid: pair.kid, rotated_at: new Date().toISOString() });
  return readMeta();
}

function rotateKeyMaterial() {
  ensureInitialKeyMaterial();
  const currentMeta = readMeta();
  if (fs.existsSync(ACTIVE_PUBLIC_FILE)) {
    fs.copyFileSync(ACTIVE_PUBLIC_FILE, PREVIOUS_PUBLIC_FILE);
    fs.writeFileSync(PREVIOUS_KID_FILE, currentMeta.active_kid, 'utf8');
  }
  const pair = generateKeyPair();
  fs.writeFileSync(ACTIVE_PRIVATE_FILE, pair.privateKey);
  fs.writeFileSync(ACTIVE_PUBLIC_FILE, pair.publicKey);
  writeMeta({ active_kid: pair.kid, rotated_at: new Date().toISOString() });
  return readMeta();
}

function loadActiveSigningKey() {
  const meta = ensureInitialKeyMaterial();
  return {
    kid: meta.active_kid,
    privateKey: fs.readFileSync(ACTIVE_PRIVATE_FILE, 'utf8'),
    publicKey: fs.readFileSync(ACTIVE_PUBLIC_FILE, 'utf8')
  };
}

async function loadPublicJwks() {
  const meta = ensureInitialKeyMaterial();
  const keys = [];
  const activePem = fs.readFileSync(ACTIVE_PUBLIC_FILE, 'utf8');
  const activeJwk = await exportJWK(await importSPKI(activePem, 'RS256'));
  keys.push({ ...activeJwk, kid: meta.active_kid, use: 'sig', alg: 'RS256' });

  if (fs.existsSync(PREVIOUS_PUBLIC_FILE) && fs.existsSync(PREVIOUS_KID_FILE)) {
    const previousPem = fs.readFileSync(PREVIOUS_PUBLIC_FILE, 'utf8');
    const previousKid = fs.readFileSync(PREVIOUS_KID_FILE, 'utf8').trim();
    const previousJwk = await exportJWK(await importSPKI(previousPem, 'RS256'));
    keys.push({ ...previousJwk, kid: previousKid, use: 'sig', alg: 'RS256' });
  }
  return { keys, rotated_at: meta.rotated_at };
}

function readPublicPemByKid(kid) {
  const meta = ensureInitialKeyMaterial();
  if (kid === meta.active_kid && fs.existsSync(ACTIVE_PUBLIC_FILE)) {
    return fs.readFileSync(ACTIVE_PUBLIC_FILE, 'utf8');
  }
  if (fs.existsSync(PREVIOUS_KID_FILE) && fs.readFileSync(PREVIOUS_KID_FILE, 'utf8').trim() === kid && fs.existsSync(PREVIOUS_PUBLIC_FILE)) {
    return fs.readFileSync(PREVIOUS_PUBLIC_FILE, 'utf8');
  }
  return null;
}

module.exports = {
  ensureInitialKeyMaterial,
  rotateKeyMaterial,
  loadActiveSigningKey,
  loadPublicJwks,
  readPublicPemByKid
};

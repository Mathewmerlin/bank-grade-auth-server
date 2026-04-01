const test = require('node:test');
const assert = require('node:assert/strict');

const { base64url, sha256, verifyPkce } = require('../lib/pkce');

test('base64url removes padding and replaces url-unsafe characters', () => {
  assert.equal(base64url(Buffer.from([251, 255])), '-_8');
});

test('verifyPkce accepts a valid S256 challenge', () => {
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const challenge = base64url(sha256(verifier));

  assert.equal(verifyPkce(verifier, challenge, 'S256'), true);
});

test('verifyPkce rejects missing values, mismatches, and unsupported methods', () => {
  const verifier = 'plain-text-verifier';
  const challenge = base64url(sha256(verifier));

  assert.equal(verifyPkce('', challenge, 'S256'), false);
  assert.equal(verifyPkce(verifier, '', 'S256'), false);
  assert.equal(verifyPkce(verifier, `${challenge}x`, 'S256'), false);
  assert.equal(verifyPkce(verifier, challenge, 'plain'), false);
});

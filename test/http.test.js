const test = require('node:test');
const assert = require('node:assert/strict');

const CONFIG_PATH = require.resolve('../lib/config');
const HTTP_PATH = require.resolve('../lib/http');

function withInternalApiKey(key, run) {
  const previous = process.env.INTERNAL_API_KEY;
  process.env.INTERNAL_API_KEY = key;

  delete require.cache[CONFIG_PATH];
  delete require.cache[HTTP_PATH];

  try {
    return run(require('../lib/http'));
  } finally {
    delete require.cache[CONFIG_PATH];
    delete require.cache[HTTP_PATH];
    if (previous === undefined) {
      delete process.env.INTERNAL_API_KEY;
    } else {
      process.env.INTERNAL_API_KEY = previous;
    }
  }
}

test('fetchJson sends internal auth header and parses JSON responses', async () => {
  await withInternalApiKey('test-key', async ({ fetchJson }) => {
    const originalFetch = global.fetch;
    let call;

    global.fetch = async (url, options) => {
      call = { url, options };
      return {
        ok: true,
        text: async () => JSON.stringify({ ok: true, nested: { value: 1 } })
      };
    };

    try {
      const result = await fetchJson('http://service/internal', {
        method: 'POST',
        headers: { 'x-extra': '1' },
        body: JSON.stringify({ hello: 'world' })
      });

      assert.deepEqual(result, { ok: true, nested: { value: 1 } });
      assert.equal(call.url, 'http://service/internal');
      assert.equal(call.options.method, 'POST');
      assert.equal(call.options.headers['x-internal-api-key'], 'test-key');
      assert.equal(call.options.headers['content-type'], 'application/json');
      assert.equal(call.options.headers['x-extra'], '1');
    } finally {
      global.fetch = originalFetch;
    }
  });
});

test('fetchJson surfaces non-OK responses with parsed error payload', async () => {
  await withInternalApiKey('test-key', async ({ fetchJson }) => {
    const originalFetch = global.fetch;
    global.fetch = async () => ({
      ok: false,
      status: 403,
      text: async () => JSON.stringify({ error: 'forbidden' })
    });

    try {
      await assert.rejects(
        () => fetchJson('http://service/internal'),
        (error) => {
          assert.equal(error.message, 'forbidden');
          assert.equal(error.statusCode, 403);
          assert.deepEqual(error.data, { error: 'forbidden' });
          return true;
        }
      );
    } finally {
      global.fetch = originalFetch;
    }
  });
});

test('requireInternalApiKey rejects invalid callers', async () => {
  await withInternalApiKey('expected-key', ({ requireInternalApiKey }) => {
    const reply = {
      statusCode: undefined,
      payload: undefined,
      code(value) {
        this.statusCode = value;
        return this;
      },
      send(value) {
        this.payload = value;
        return this;
      }
    };

    const allowed = requireInternalApiKey(
      { headers: { 'x-internal-api-key': 'wrong-key' } },
      reply
    );

    assert.equal(allowed, false);
    assert.equal(reply.statusCode, 401);
    assert.deepEqual(reply.payload, { error: 'unauthorized_internal_call' });
  });
});

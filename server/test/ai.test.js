import './env.js'; // must stay first
import assert from 'node:assert/strict';
import test from 'node:test';
import { encryptSecret, decryptSecret, reEncryptEnvelope, activeEncryptionKeyVersion } from '../src/utils/aiVault.js';
import { cloudflareProvider, parseStreamLine } from '../src/ai/cloudflareAdapter.js';
import { AIProviderError } from '../src/ai/providerContract.js';

test('AI credential envelope roundtrip uses authenticated encryption', () => {
  const envelope = encryptSecret('test-provider-secret');
  assert.equal(activeEncryptionKeyVersion(), envelope.keyVersion);
  assert.notEqual(envelope.ciphertext, 'test-provider-secret');
  assert.equal(decryptSecret(envelope), 'test-provider-secret');
  const modified = { ...envelope, authTag: 'AAAA'.padEnd(envelope.authTag.length, 'A') };
  assert.throws(() => decryptSecret(modified));
});

test('AI credential re-encryption and historical envelope support', () => {
  const oldEnvelope = encryptSecret('old-provider-secret');
  const reEncrypted = reEncryptEnvelope(oldEnvelope);
  assert.equal(decryptSecret(reEncrypted), 'old-provider-secret');
  assert.equal(reEncrypted.keyVersion, activeEncryptionKeyVersion());
});

test('Cloudflare stream line parser extracts incremental text', () => {
  assert.deepEqual(parseStreamLine('data: {"response":"Hello"}'), { response: 'Hello' });
  assert.equal(parseStreamLine('data: [DONE]'), null);
  assert.equal(parseStreamLine('not-json'), null);
});

test('Cloudflare adapter classifies invalid credentials', async () => {
  await assert.rejects(
    cloudflareProvider.generate({
      credential: {
        accountId: 'test-account',
        iv: 'invalid',
        authTag: 'invalid',
        ciphertext: 'invalid',
        keyVersion: activeEncryptionKeyVersion(),
      },
      model: 'test-model',
      messages: [{ role: 'user', content: 'hello' }],
      stream: false,
      fetchImpl: async () => new Response(JSON.stringify({ success: false }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    }),
    (error) => error instanceof AIProviderError && error.category === 'authentication_failure',
  );
});

test('Cloudflare adapter streams incremental chunks', async () => {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: {"response":"Hello "}\n'));
      controller.enqueue(new TextEncoder().encode('data: {"response":"world"}\n'));
      controller.enqueue(new TextEncoder().encode('data: [DONE]\n'));
      controller.close();
    },
  });
  let received = '';
  const envelope = encryptSecret('test-token');
  const result = await cloudflareProvider.generate({
    credential: { ...envelope, accountId: 'test-account' },
    model: 'test-model',
    messages: [{ role: 'user', content: 'hello' }],
    stream: true,
    onDelta: (chunk) => { received += chunk; },
    fetchImpl: async () => new Response(stream, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    }),
  });
  assert.equal(received, 'Hello world');
  assert.equal(result.content, 'Hello world');
  assert.equal(result.provider, 'cloudflare');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt, translate } from '../translate.mjs';

const stream = (chunks) => new Response(new ReadableStream({
  start(c) { for (const x of chunks) c.enqueue(typeof x === 'string' ? new TextEncoder().encode(x) : x); c.close(); },
}));
const run = async (input) => {
  let out = '';
  for await (const t of translate({ from: 'en', to: 'ja', ...input }, new AbortController().signal)) out += t;
  return out;
};

test('reads a Claude stream, even split mid-character', async () => {
  process.env.ANTHROPIC_API_KEY = 'test';
  const bytes = new TextEncoder().encode([
    { type: 'message_start' },
    { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'x' } },
    { type: 'content_block_delta', delta: { type: 'text_delta', text: 'どこで' } },
    { type: 'content_block_delta', delta: { type: 'text_delta', text: '会う？' } },
  ].map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join(''));
  let sent;
  globalThis.fetch = async (url, init) => { sent = JSON.parse(init.body); return stream([...bytes].map((b) => new Uint8Array([b]))); };
  assert.equal(await run({ text: 'Where should we meet?' }), 'どこで会う？');
  assert.equal(sent.model, 'claude-sonnet-5-5');
  assert.deepEqual(sent.thinking, { type: 'between_tools' });
  for (const banned of ['temperature', 'top_p', 'top_k']) assert.ok(!(banned in sent));
});

test('reports a refusal and an API error', async () => {
  globalThis.fetch = async () => stream(['data: {"type":"message_delta","delta":{"stop_reason":"refusal"}}\n']);
  await assert.rejects(run({ text: 'x' }), /declined/);
  globalThis.fetch = async () => new Response('{"error":{"message":"invalid x-api-key"}}', { status: 401 });
  await assert.rejects(run({ text: 'x' }), /Claude Sonnet 5.5: invalid x-api-key/);
});

test('retries when the model is busy', async () => {
  let n = 0;
  globalThis.fetch = async () => (n++ ? stream(['data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"ok"}}\n']) : new Response('{}', { status: 529 }));
  assert.equal(await run({ text: 'x' }), 'ok');
});

test('reads an OpenAI-style stream and hides a local model’s thinking', async () => {
  process.env.LOCAL_MODEL_URL = 'http://box:1234/v1/';
  process.env.LOCAL_MODEL = 'qwen';
  let url;
  globalThis.fetch = async (u) => {
    url = u;
    return stream([...['<th', 'ink>hm', 'm</thi', 'nk>\n', '\n駅で', '会おう'].map((content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`), 'data: [DONE]\n']);
  };
  assert.equal(await run({ text: 'x', model: 'qwen' }), '駅で会おう');
  assert.equal(url, 'http://box:1234/v1/chat/completions');
});

test('the prompt carries context, politeness and terms', () => {
  const { system, user } = buildPrompt({ text: 'See you there.', from: 'en', to: 'ja', politeness: 'casual', terms: 'Kenji = ケンジ', context: [{ from: 'ja', text: '駅でいい？', out: 'Is the station OK?' }] });
  assert.match(system, /タメ口/);
  assert.match(system, /Kenji = ケンジ/);
  assert.match(user, /Japanese: 駅でいい？\n {2}\(translated as: Is the station OK\?\)/);
  assert.match(user, /Line to translate into Japanese:\nSee you there\.$/);
});

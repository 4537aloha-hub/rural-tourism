import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { extractAgentFlowAnswer } from '../src/services/agentFlow.js';

const silentLogger = { info() {}, error() {} };
const baseConfig = {
  apiUrl: 'http://127.0.0.1:3000/api',
  appSlug: 'rural-tourism-ai',
  appToken: 'af_app_test_secret_token',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('POST /api/ai/chat rejects empty, whitespace, missing, and oversized queries', async () => {
  const app = createApp({
    logger: silentLogger,
    agentFlow: baseConfig,
    agentFlowOptions: {
      fetchImpl: async () => {
        throw new Error('fetch should not be called');
      },
    },
  });

  for (const payload of [{}, { query: '' }, { query: '   \n\t  ' }, { query: '问'.repeat(1001) }]) {
    const res = await request(app).post('/api/ai/chat').send(payload).expect(400);
    assert.equal(res.body.code, 40000);
    assert.equal(res.body.data, null);
    assert.equal(typeof res.body.message, 'string');
  }
});

test('POST /api/ai/chat returns 503 when AgentFlow configuration is missing', async () => {
  let called = false;
  const app = createApp({
    logger: silentLogger,
    agentFlow: { apiUrl: 'http://127.0.0.1:3000/api', appSlug: 'rural-tourism-ai', appToken: '' },
    agentFlowOptions: {
      fetchImpl: async () => {
        called = true;
        return jsonResponse({});
      },
    },
  });

  const res = await request(app).post('/api/ai/chat').send({ query: '推荐生态乡村' }).expect(503);
  assert.equal(called, false);
  assert.deepEqual(res.body, {
    code: 50300,
    message: 'AI 助手服务尚未配置，请联系管理员',
    data: null,
  });
});

test('POST /api/ai/chat starts workflow run, polls until succeeded, and unwraps nested result', async () => {
  const calls: Array<{ url: string; method: string; auth: string | null; body?: string }> = [];
  let pollCount = 0;

  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      method: init?.method ?? 'GET',
      auth: headers.get('authorization'),
      body: typeof init?.body === 'string' ? init.body : undefined,
    });

    if (init?.method === 'POST') {
      return jsonResponse({ runId: 'run_12345' }, 202);
    }
    pollCount++;
    if (pollCount === 1) {
      return jsonResponse({ runId: 'run_12345', status: 'running' });
    }
    return jsonResponse({
      runId: 'run_12345',
      status: 'succeeded',
      result: [{ value: { text: '生态评价包含空气、水质、植被与噪声四个维度。' } }],
    });
  };

  const app = createApp({
    logger: silentLogger,
    agentFlow: baseConfig,
    agentFlowOptions: { fetchImpl: mockFetch, pollIntervalMs: 5, timeoutMs: 2000 },
  });

  const res = await request(app)
    .post('/api/ai/chat')
    .send({ query: '  生态评价有哪些维度和权重？  ' })
    .expect(200);

  assert.deepEqual(res.body, {
    code: 0,
    message: 'ok',
    data: {
      runId: 'run_12345',
      answer: '生态评价包含空气、水质、植被与噪声四个维度。',
    },
  });

  assert.equal(calls.length, 3);
  assert.equal(calls[0]?.url, 'http://127.0.0.1:3000/api/published-apps/rural-tourism-ai/runs');
  assert.equal(calls[0]?.method, 'POST');
  assert.equal(calls[0]?.auth, 'Bearer af_app_test_secret_token');
  assert.deepEqual(JSON.parse(calls[0]?.body ?? '{}'), {
    input: { query: '生态评价有哪些维度和权重？' },
  });
  assert.equal(
    calls[1]?.url,
    'http://127.0.0.1:3000/api/published-apps/rural-tourism-ai/runs/run_12345',
  );
  assert.equal(calls[1]?.method, 'GET');
  assert.equal(calls[1]?.auth, 'Bearer af_app_test_secret_token');
});

test('extractAgentFlowAnswer unwraps arrays, priority fields, and plain strings', () => {
  assert.equal(extractAgentFlowAnswer('纯文本回答'), '纯文本回答');
  assert.equal(extractAgentFlowAnswer([{ value: { text: '第一段' } }, { value: { text: '第二段' } }]), '第一段\n第二段');
  assert.equal(extractAgentFlowAnswer({ answer: '推荐安吉余村' }), '推荐安吉余村');
  assert.equal(extractAgentFlowAnswer({ output: { content: '综合评分 91 分' } }), '综合评分 91 分');
  assert.equal(extractAgentFlowAnswer({ context: '缺失指标按可用维度重归一' }), '缺失指标按可用维度重归一');
  assert.equal(extractAgentFlowAnswer({ result: { text: '嵌套结果' } }), '嵌套结果');
  assert.equal(extractAgentFlowAnswer({ empty: '   ' }), null);
});

test('POST /api/ai/chat handles failed, canceled, timeout, and network errors without leaking token', async () => {
  const logs: string[] = [];
  const captureLogger = {
    info(message: string) {
      logs.push(message);
    },
    error(message: string) {
      logs.push(message);
    },
  };

  for (const terminalStatus of ['failed', 'canceled'] as const) {
    const app = createApp({
      logger: captureLogger,
      agentFlow: baseConfig,
      agentFlowOptions: {
        pollIntervalMs: 5,
        timeoutMs: 1000,
        fetchImpl: async (_input, init) => {
          if (init?.method === 'POST') return jsonResponse({ runId: `run_${terminalStatus}` }, 202);
          return jsonResponse({ status: terminalStatus });
        },
      },
    });
    const res = await request(app).post('/api/ai/chat').send({ query: '测试失败状态' }).expect(502);
    assert.equal(res.body.code, 50200);
    assert.equal(res.body.data, null);
    assert.ok(!JSON.stringify(res.body).includes(baseConfig.appToken));
  }

  // Timeout scenario
  const timeoutApp = createApp({
    logger: captureLogger,
    agentFlow: baseConfig,
    agentFlowOptions: {
      pollIntervalMs: 15,
      timeoutMs: 40,
      fetchImpl: async (_input, init) => {
        if (init?.method === 'POST') return jsonResponse({ runId: 'run_timeout' }, 202);
        return jsonResponse({ status: 'running' });
      },
    },
  });
  const timeoutRes = await request(timeoutApp)
    .post('/api/ai/chat')
    .send({ query: '测试超时' })
    .expect(504);
  assert.equal(timeoutRes.body.code, 50400);
  assert.equal(timeoutRes.body.message, 'AI 助手响应超时，请稍后重试');

  // Network error scenario
  const networkApp = createApp({
    logger: captureLogger,
    agentFlow: baseConfig,
    agentFlowOptions: {
      fetchImpl: async () => {
        throw new Error(`ECONNREFUSED with ${baseConfig.appToken}`);
      },
    },
  });
  const networkRes = await request(networkApp)
    .post('/api/ai/chat')
    .send({ query: '测试网络异常' })
    .expect(502);
  assert.equal(networkRes.body.code, 50200);
  assert.ok(!JSON.stringify(networkRes.body).includes(baseConfig.appToken));
  assert.ok(!logs.join('\n').includes(baseConfig.appToken));
});

test('POST /api/ai/chat/stream relays upstream SSE deltas with proper headers and [DONE]', async () => {
  const encoder = new TextEncoder();
  const upstreamStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode('data: {"delta":"推荐"}\n\n'));
      controller.enqueue(encoder.encode('data: {"delta":"安吉'));
      controller.enqueue(encoder.encode('余村"}\n\ndata: [DONE]\n\n'));
      controller.close();
    },
  });

  const app = createApp({
    logger: silentLogger,
    agentFlow: baseConfig,
    agentFlowOptions: {
      fetchImpl: async () =>
        new Response(upstreamStream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
        }),
    },
  });

  const res = await request(app)
    .post('/api/ai/chat/stream')
    .send({ query: '推荐生态乡村' })
    .expect(200);

  assert.match(res.headers['content-type'] ?? '', /text\/event-stream/i);
  assert.equal(res.headers['cache-control'], 'no-cache, no-transform');
  assert.equal(res.headers['x-accel-buffering'], 'no');
  assert.equal(
    res.text,
    'data: {"delta":"推荐"}\n\ndata: {"delta":"安吉余村"}\n\ndata: [DONE]\n\n',
  );
});

test('POST /api/ai/chat with stream:true falls back to polling and streams chunks', async () => {
  let polls = 0;
  const app = createApp({
    logger: silentLogger,
    agentFlow: baseConfig,
    agentFlowOptions: {
      pollIntervalMs: 5,
      fallbackChunkDelayMs: 0,
      fetchImpl: async (_input, init) => {
        if (init?.method === 'POST') return jsonResponse({ runId: 'run_stream_fallback' }, 202);
        polls += 1;
        if (polls === 1) return jsonResponse({ status: 'running' });
        return jsonResponse({
          status: 'succeeded',
          result: [{ value: { text: '生态本底与环境质量共同构成评分。' } }],
        });
      },
    },
  });

  const res = await request(app)
    .post('/api/ai/chat')
    .send({ query: '评分怎么算', stream: true })
    .expect(200);

  assert.match(res.headers['content-type'] ?? '', /text\/event-stream/i);
  const events = res.text
    .trim()
    .split('\n\n')
    .map((block) => block.replace(/^data:\s*/, ''));
  assert.equal(events.at(-1), '[DONE]');
  const joined = events
    .slice(0, -1)
    .map((line) => (JSON.parse(line) as { delta: string }).delta)
    .join('');
  assert.equal(joined, '生态本底与环境质量共同构成评分。');
});

test('POST /api/ai/chat/stream emits SSE error event on upstream failure without leaking token', async () => {
  const app = createApp({
    logger: silentLogger,
    agentFlow: baseConfig,
    agentFlowOptions: {
      fetchImpl: async () => {
        throw new Error(`upstream down ${baseConfig.appToken}`);
      },
    },
  });

  const res = await request(app)
    .post('/api/ai/chat/stream')
    .send({ query: '测试流式错误' })
    .expect(200);

  assert.match(res.text, /"error":"AI 助手服务连接失败，请稍后重试"/);
  assert.match(res.text, /data: \[DONE\]\n\n$/);
  assert.ok(!res.text.includes(baseConfig.appToken));
});

test('POST /api/ai/chat/stream retries without stream:true when upstream rejects extra field with 400', async () => {
  const bodies: Array<Record<string, unknown>> = [];
  const app = createApp({
    logger: silentLogger,
    agentFlow: baseConfig,
    agentFlowOptions: {
      pollIntervalMs: 5,
      fallbackChunkDelayMs: 0,
      fetchImpl: async (_input, init) => {
        if (init?.method === 'POST') {
          const parsed = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
          bodies.push(parsed);
          if ('stream' in parsed) {
            return jsonResponse({ message: 'Unknown field: stream' }, 400);
          }
          return jsonResponse({ runId: 'run_retry_ok' }, 202);
        }
        return jsonResponse({
          status: 'succeeded',
          result: [{ value: { text: '缺失指标将按可用维度重新归一化权重。' } }],
        });
      },
    },
  });

  const res = await request(app)
    .post('/api/ai/chat/stream')
    .send({ query: '生态评分数据不完整时怎么处理？' })
    .expect(200);

  assert.equal(bodies.length, 2);
  assert.equal(bodies[0]?.stream, true);
  assert.equal('stream' in (bodies[1] ?? {}), false);
  const events = res.text
    .trim()
    .split('\n\n')
    .map((block) => block.replace(/^data:\s*/, ''));
  assert.equal(events.at(-1), '[DONE]');
  const answer = events
    .slice(0, -1)
    .map((line) => (JSON.parse(line) as { delta: string }).delta)
    .join('');
  assert.equal(answer, '缺失指标将按可用维度重新归一化权重。');
});

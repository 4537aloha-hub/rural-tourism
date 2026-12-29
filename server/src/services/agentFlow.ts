import { HttpError } from '../utils/errors.js';

export interface AgentFlowConfig {
  apiUrl: string;
  appSlug: string;
  appToken: string;
}

export interface AgentFlowChatResult {
  runId: string;
  answer: string;
}

export interface AgentFlowStreamOptions {
  signal?: AbortSignal;
  onDelta: (delta: string) => void;
}

export interface AgentFlowServiceOptions {
  fetchImpl?: typeof fetch;
  pollIntervalMs?: number;
  timeoutMs?: number;
  fallbackChunkDelayMs?: number;
}

const DEFAULT_POLL_INTERVAL_MS = 500;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_FALLBACK_CHUNK_DELAY_MS = 18;
const PRIORITY_TEXT_KEYS = [
  'text',
  'answer',
  'output',
  'content',
  'context',
  'result',
  'value',
] as const;

export function extractAgentFlowAnswer(
  value: unknown,
  seen: WeakSet<object> = new WeakSet(),
): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (value === null || value === undefined || typeof value !== 'object') {
    return null;
  }
  if (seen.has(value)) {
    return null;
  }
  seen.add(value);

  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (const item of value) {
      const extracted = extractAgentFlowAnswer(item, seen);
      if (extracted) parts.push(extracted);
    }
    return parts.length > 0 ? parts.join('\n') : null;
  }

  const record = value as Record<string, unknown>;
  for (const key of PRIORITY_TEXT_KEYS) {
    if (Object.hasOwn(record, key)) {
      const extracted = extractAgentFlowAnswer(record[key], seen);
      if (extracted) return extracted;
    }
  }
  for (const [key, nested] of Object.entries(record)) {
    if ((PRIORITY_TEXT_KEYS as readonly string[]).includes(key)) continue;
    const extracted = extractAgentFlowAnswer(nested, seen);
    if (extracted) return extracted;
  }
  return null;
}

function extractStreamDelta(payload: unknown): {
  delta?: string;
  fullText?: string;
  done?: boolean;
  error?: string;
} {
  if (typeof payload === 'string') {
    return payload ? { delta: payload } : {};
  }
  if (!payload || typeof payload !== 'object') return {};

  const record = payload as Record<string, unknown>;
  if (typeof record.error === 'string' && record.error.trim()) {
    return { error: record.error.trim() };
  }
  if (record.error && typeof record.error === 'object') {
    const errMsg = (record.error as { message?: unknown }).message;
    if (typeof errMsg === 'string' && errMsg.trim()) {
      return { error: errMsg.trim() };
    }
  }

  const status = typeof record.status === 'string' ? record.status : '';
  if (status === 'failed' || status === 'canceled') {
    return {
      error: status === 'canceled' ? 'AI 助手任务已取消，请稍后重试' : 'AI 助手处理失败，请稍后重试',
    };
  }

  // OpenAI / 常见流式增量格式
  const choices = record.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const first = choices[0] as {
      delta?: { content?: unknown; text?: unknown };
      finish_reason?: unknown;
    };
    const content = first?.delta?.content ?? first?.delta?.text;
    if (typeof content === 'string' && content.length > 0) {
      return { delta: content };
    }
    if (first?.finish_reason) {
      return { done: true };
    }
  }

  for (const key of ['delta', 'textDelta', 'contentDelta', 'chunk', 'token'] as const) {
    const value = record[key];
    if (typeof value === 'string' && value.length > 0) {
      return { delta: value };
    }
  }

  const eventType = typeof record.event === 'string' ? record.event : typeof record.type === 'string' ? record.type : '';
  if (eventType === 'done' || eventType === 'completed' || record.done === true) {
    const finalAnswer = extractAgentFlowAnswer(record.result ?? record.answer ?? record.output);
    return finalAnswer ? { fullText: finalAnswer, done: true } : { done: true };
  }

  const fullText = extractAgentFlowAnswer(
    record.result ?? record.answer ?? record.output ?? record.content ?? record.text,
  );
  if (fullText) {
    return { fullText, done: status === 'succeeded' };
  }

  return status === 'succeeded' ? { done: true } : {};
}

function splitFallbackChunks(text: string): string[] {
  const chars = Array.from(text);
  const chunks: string[] = [];
  const step = chars.length > 240 ? 12 : chars.length > 80 ? 8 : 5;
  for (let i = 0; i < chars.length; i += step) {
    chunks.push(chars.slice(i, i + step).join(''));
  }
  return chunks;
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function createAbortError(): Error {
  const err = new Error('Client aborted');
  err.name = 'AbortError';
  return err;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

async function readJsonSafe(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export class AgentFlowService {
  private readonly apiUrl: string;
  private readonly appSlug: string;
  private readonly appToken: string;
  private readonly fetchImpl: typeof fetch;
  private readonly pollIntervalMs: number;
  private readonly timeoutMs: number;
  private readonly fallbackChunkDelayMs: number;

  constructor(config?: Partial<AgentFlowConfig>, options: AgentFlowServiceOptions = {}) {
    this.apiUrl = (config?.apiUrl ?? '').trim().replace(/\/+$/, '');
    this.appSlug = (config?.appSlug ?? '').trim();
    this.appToken = (config?.appToken ?? '').trim();
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fallbackChunkDelayMs = options.fallbackChunkDelayMs ?? DEFAULT_FALLBACK_CHUNK_DELAY_MS;
  }

  isConfigured(): boolean {
    return Boolean(this.apiUrl && this.appSlug && this.appToken);
  }

  async chat(query: string, signal?: AbortSignal): Promise<AgentFlowChatResult> {
    if (!this.isConfigured()) {
      throw new HttpError(503, 'AI 助手服务尚未配置，请联系管理员');
    }

    const deadline = Date.now() + this.timeoutMs;
    const slug = encodeURIComponent(this.appSlug);
    const runsUrl = `${this.apiUrl}/published-apps/${slug}/runs`;

    const startResponse = await this.fetchWithDeadline(
      runsUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.appToken}`,
        },
        body: JSON.stringify({ input: { query } }),
      },
      deadline,
      signal,
    );

    if (!startResponse.ok) {
      throw new HttpError(502, 'AI 助手任务发起失败，请稍后重试');
    }

    const startPayload = (await readJsonSafe(startResponse)) as {
      runId?: unknown;
      result?: unknown;
      answer?: unknown;
    } | null;
    const runId = typeof startPayload?.runId === 'string' ? startPayload.runId.trim() : '';
    if (!runId) {
      throw new HttpError(502, 'AI 助手未返回有效的运行编号，请稍后重试');
    }

    return this.pollRunToCompletion(runsUrl, runId, deadline, signal);
  }

  async chatStream(query: string, options: AgentFlowStreamOptions): Promise<void> {
    if (!this.isConfigured()) {
      throw new HttpError(503, 'AI 助手服务尚未配置，请联系管理员');
    }

    const { signal, onDelta } = options;
    if (signal?.aborted) return;

    const deadline = Date.now() + this.timeoutMs;
    const slug = encodeURIComponent(this.appSlug);
    const runsUrl = `${this.apiUrl}/published-apps/${slug}/runs`;

    let startResponse = await this.fetchWithDeadline(
      runsUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
          Authorization: `Bearer ${this.appToken}`,
        },
        body: JSON.stringify({ input: { query }, stream: true }),
      },
      deadline,
      signal,
    );

    // 部分 AgentFlow 版本对 POST /runs 做严格字段或 Accept 校验，不接受 stream: true；
    // 遇到 400/406/415/422 时无缝回退为标准 { input: { query } } 发起任务。
    if ([400, 406, 415, 422].includes(startResponse.status)) {
      startResponse = await this.fetchWithDeadline(
        runsUrl,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.appToken}`,
          },
          body: JSON.stringify({ input: { query } }),
        },
        deadline,
        signal,
      );
    }

    if (!startResponse.ok) {
      throw new HttpError(502, 'AI 助手任务发起失败，请稍后重试');
    }

    const contentType = (startResponse.headers.get('content-type') ?? '').toLowerCase();
    if (contentType.includes('text/event-stream') && startResponse.body) {
      await this.consumeUpstreamSse(startResponse.body, onDelta, deadline, signal);
      return;
    }

    // 上游返回 JSON（不支持直接 SSE），自动降级为轮询并在拿到文本后分段流式推送
    const startPayload = (await readJsonSafe(startResponse)) as {
      runId?: unknown;
      status?: unknown;
      result?: unknown;
      answer?: unknown;
    } | null;

    const directAnswer =
      startPayload?.status === 'succeeded' || !startPayload?.runId
        ? extractAgentFlowAnswer(startPayload?.result ?? startPayload?.answer)
        : null;
    if (directAnswer) {
      await this.emitFallbackChunks(directAnswer, onDelta, signal);
      return;
    }

    const runId = typeof startPayload?.runId === 'string' ? startPayload.runId.trim() : '';
    if (!runId) {
      throw new HttpError(502, 'AI 助手未返回有效的运行编号，请稍后重试');
    }

    const result = await this.pollRunToCompletion(runsUrl, runId, deadline, signal);
    await this.emitFallbackChunks(result.answer, onDelta, signal);
  }

  private async consumeUpstreamSse(
    body: ReadableStream<Uint8Array>,
    onDelta: (delta: string) => void,
    deadline: number,
    signal?: AbortSignal,
  ): Promise<void> {
    const reader = body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let emittedText = '';
    let receivedAny = false;

    const handleEventBlock = (rawBlock: string): boolean => {
      const lines = rawBlock.split('\n');
      let eventName = '';
      const dataLines: string[] = [];

      for (const line of lines) {
        if (!line || line.startsWith(':')) continue;
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          const val = line.slice(5);
          dataLines.push(val.startsWith(' ') ? val.slice(1) : val);
        }
      }

      if (!dataLines.length) return false;
      const dataStr = dataLines.join('\n').trim();
      if (!dataStr) return false;
      if (dataStr === '[DONE]') return true;

      let parsed: unknown = dataStr;
      try {
        parsed = JSON.parse(dataStr);
      } catch {
        // 非 JSON 载荷直接视作纯文本增量
      }

      if (eventName === 'error') {
        const errInfo = extractStreamDelta(parsed);
        throw new HttpError(502, errInfo.error || 'AI 助手处理失败，请稍后重试');
      }

      const extracted = extractStreamDelta(parsed);
      if (extracted.error) {
        throw new HttpError(502, extracted.error);
      }

      if (extracted.delta) {
        receivedAny = true;
        emittedText += extracted.delta;
        onDelta(extracted.delta);
      } else if (extracted.fullText) {
        const nextText = extracted.fullText;
        let diff = '';
        if (nextText.startsWith(emittedText)) {
          diff = nextText.slice(emittedText.length);
        } else if (!emittedText) {
          diff = nextText;
        }
        if (diff) {
          receivedAny = true;
          emittedText += diff;
          onDelta(diff);
        }
      }

      return Boolean(extracted.done);
    };

    const onAbort = () => {
      void reader.cancel().catch(() => {});
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      while (true) {
        if (signal?.aborted) return;
        if (Date.now() >= deadline) {
          throw new HttpError(504, 'AI 助手响应超时，请稍后重试');
        }

        const { value, done } = await reader.read();
        if (signal?.aborted) return;

        if (done) {
          buffer += decoder.decode().replace(/\r\n?/g, '\n');
          if (buffer.trim()) {
            handleEventBlock(buffer);
          }
          break;
        }

        buffer += decoder.decode(value, { stream: true }).replace(/\r\n?/g, '\n');
        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          if (block.trim()) {
            const finished = handleEventBlock(block);
            if (finished) return;
          }
          boundary = buffer.indexOf('\n\n');
        }
      }

      if (!receivedAny && !signal?.aborted) {
        throw new HttpError(502, 'AI 助手未返回有效回答，请稍后重试');
      }
    } catch (error) {
      if (signal?.aborted || isAbortError(error)) return;
      if (error instanceof HttpError) throw error;
      throw new HttpError(502, 'AI 助手流式响应中断，请稍后重试');
    } finally {
      signal?.removeEventListener('abort', onAbort);
      try {
        reader.releaseLock();
      } catch {
        // ignore
      }
    }
  }

  private async emitFallbackChunks(
    answer: string,
    onDelta: (delta: string) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const chunks = splitFallbackChunks(answer);
    for (let i = 0; i < chunks.length; i += 1) {
      if (signal?.aborted) return;
      onDelta(chunks[i]!);
      if (i < chunks.length - 1 && this.fallbackChunkDelayMs > 0) {
        try {
          await sleep(this.fallbackChunkDelayMs, signal);
        } catch (error) {
          if (isAbortError(error) || signal?.aborted) return;
          throw error;
        }
      }
    }
  }

  private async pollRunToCompletion(
    runsUrl: string,
    runId: string,
    deadline: number,
    signal?: AbortSignal,
  ): Promise<AgentFlowChatResult> {
    const statusUrl = `${runsUrl}/${encodeURIComponent(runId)}`;

    while (true) {
      if (signal?.aborted) {
        throw createAbortError();
      }
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) {
        throw new HttpError(504, 'AI 助手响应超时，请稍后重试');
      }

      const pollResponse = await this.fetchWithDeadline(
        statusUrl,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${this.appToken}`,
          },
        },
        deadline,
        signal,
      );

      if (!pollResponse.ok) {
        throw new HttpError(502, 'AI 助手状态查询失败，请稍后重试');
      }

      const pollPayload = (await readJsonSafe(pollResponse)) as {
        status?: unknown;
        result?: unknown;
      } | null;
      const status = typeof pollPayload?.status === 'string' ? pollPayload.status : '';

      if (status === 'succeeded') {
        const answer = extractAgentFlowAnswer(pollPayload?.result);
        if (!answer) {
          throw new HttpError(502, 'AI 助手未返回有效回答，请稍后重试');
        }
        return { runId, answer };
      }

      if (status === 'failed') {
        throw new HttpError(502, 'AI 助手处理失败，请稍后重试');
      }

      if (status === 'canceled') {
        throw new HttpError(502, 'AI 助手任务已取消，请稍后重试');
      }

      const waitMs = Math.min(this.pollIntervalMs, deadline - Date.now());
      if (waitMs <= 0) {
        throw new HttpError(504, 'AI 助手响应超时，请稍后重试');
      }
      await sleep(waitMs, signal);
    }
  }

  private async fetchWithDeadline(
    url: string,
    init: RequestInit,
    deadline: number,
    externalSignal?: AbortSignal,
  ): Promise<Response> {
    if (externalSignal?.aborted) {
      throw createAbortError();
    }
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new HttpError(504, 'AI 助手响应超时，请稍后重试');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remainingMs);
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      return await this.fetchImpl(url, { ...init, signal: controller.signal });
    } catch (error) {
      if (externalSignal?.aborted) {
        throw createAbortError();
      }
      if (isAbortError(error) || Date.now() >= deadline) {
        throw new HttpError(504, 'AI 助手响应超时，请稍后重试');
      }
      throw new HttpError(502, 'AI 助手服务连接失败，请稍后重试');
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }
}

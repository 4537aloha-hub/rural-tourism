import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { AgentFlowService } from '../services/agentFlow.js';
import { HttpError } from '../utils/errors.js';

const aiChatSchema = z.object({
  query: z.string().trim().min(1).max(1000),
  stream: z.boolean().optional(),
});

function writeSseEvent(res: Response, payload: string): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`data: ${payload}\n\n`);
}

async function handleStreamResponse(
  req: Request,
  res: Response,
  agentFlow: Pick<AgentFlowService, 'chatStream' | 'isConfigured'>,
  query: string,
): Promise<void> {
  if (!agentFlow.isConfigured()) {
    throw new HttpError(503, 'AI 助手服务尚未配置，请联系管理员');
  }

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const abortController = new AbortController();
  const handleClose = () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  };
  // Node 16+ 中 POST 请求体读完即会触发 req 的 close 事件，需监听 res.on('close') 才能准确捕获客户端断连。
  res.on('close', handleClose);

  try {
    await agentFlow.chatStream(query, {
      signal: abortController.signal,
      onDelta: (delta) => {
        if (!delta || abortController.signal.aborted || res.writableEnded || res.destroyed) return;
        writeSseEvent(res, JSON.stringify({ delta }));
      },
    });
    if (!abortController.signal.aborted && !res.writableEnded && !res.destroyed) {
      writeSseEvent(res, '[DONE]');
    }
  } catch (error) {
    if (!abortController.signal.aborted && !res.writableEnded && !res.destroyed) {
      const message =
        error instanceof HttpError ? error.message : 'AI 助手暂时无法回应，请稍后重试';
      writeSseEvent(res, JSON.stringify({ error: message }));
      writeSseEvent(res, '[DONE]');
    }
  } finally {
    res.off('close', handleClose);
    if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
  }
}

export function aiRoutes(agentFlow: Pick<AgentFlowService, 'chat' | 'chatStream' | 'isConfigured'>) {
  const router = Router();

  router.post('/ai/chat/stream', async (req, res) => {
    const { query } = aiChatSchema.parse(req.body ?? {});
    await handleStreamResponse(req, res, agentFlow, query);
  });

  router.post('/ai/chat', async (req, res) => {
    const { query, stream } = aiChatSchema.parse(req.body ?? {});
    const acceptsSse = (req.headers.accept ?? '').toLowerCase().includes('text/event-stream');
    if (stream || acceptsSse) {
      await handleStreamResponse(req, res, agentFlow, query);
      return;
    }

    res.set('Cache-Control', 'no-store');
    const data = await agentFlow.chat(query);
    res.json({ code: 0, message: 'ok', data });
  });

  return router;
}

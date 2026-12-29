import express, { type ErrorRequestHandler } from 'express';
import { resolve } from 'node:path';
import cors from 'cors';
import type { ApiResponse } from './types/http.js';
import type { Pool } from 'mysql2/promise';
import { ZodError } from 'zod';
import { TourismRepository } from './repositories/tourism.js';
import { AuthService } from './services/auth.js';
import { apiRoutes } from './routes/api.js';
import { aiRoutes } from './routes/ai.js';
import {
  AgentFlowService,
  type AgentFlowConfig,
  type AgentFlowServiceOptions,
} from './services/agentFlow.js';
import { HttpError } from './utils/errors.js';
import type { WechatIdentityProvider } from './services/wechat.js';
import { assertRequiredSchema } from './config/schema.js';
import { environmentMetricError } from './validators/evaluation.js';

interface AppOptions {
  corsOrigins?: string[];
  logger?: Pick<Console, 'info' | 'error'>;
  database?: Pool;
  jwtSecret?: string;
  demoAuthEnabled?: boolean;
  demoDataEnabled?: boolean;
  ecoExperienceDemoEnabled?: boolean;
  wechatProvider?: WechatIdentityProvider;
  trustProxyLoopback?: boolean;
  tencentMapKey?: string;
  agentFlow?: Partial<AgentFlowConfig>;
  agentFlowOptions?: AgentFlowServiceOptions;
}

export function createApp({
  corsOrigins = [],
  logger = console,
  database,
  jwtSecret = '',
  demoAuthEnabled = false,
  demoDataEnabled = false,
  ecoExperienceDemoEnabled = false,
  wechatProvider,
  trustProxyLoopback = false,
  tencentMapKey = '',
  agentFlow,
  agentFlowOptions,
}: AppOptions = {}) {
  if (database && jwtSecret.length < 32)
    throw new Error('JWT_SECRET must contain at least 32 characters');
  const app = express();
  app.disable('x-powered-by');
  if (trustProxyLoopback) app.set('trust proxy', 'loopback');
  app.use((req, res, next) => {
    const started = Date.now();
    res.on('finish', () =>
      logger.info(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - started}ms`),
    );
    next();
  });
  app.use(
    cors({
      origin: (origin, callback) => callback(null, !origin || corsOrigins.includes(origin)),
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(
    '/api/uploads/avatars',
    express.static(resolve(process.cwd(), 'uploads/avatars'), {
      maxAge: '7d',
      fallthrough: true,
    }),
  );
  app.use(
    '/api/uploads/villages',
    express.static(resolve(process.cwd(), 'uploads/villages'), {
      maxAge: '30d',
      fallthrough: true,
    }),
  );
  app.get('/api/health', async (_req, res) => {
    let state = 'not-configured';
    if (database) {
      try {
        await database.query('SELECT 1');
        state = 'ready';
      } catch {
        state = 'unavailable';
      }
    }
    const response: ApiResponse<{ status: string; service: string; database: string }> = {
      code: 0,
      message: 'success',
      data: { status: 'ok', service: 'rural-tourism-api', database: state },
    };
    res.json(response);
  });
  app.get('/api/ready', async (_req, res) => {
    if (!database) {
      res.status(503).json({ code: 50300, message: 'Database not configured', data: null });
      return;
    }
    try {
      await assertRequiredSchema(database);
      res.json({ code: 0, message: 'success', data: { database: 'ready' } });
    } catch {
      res
        .status(503)
        .json({ code: 50300, message: 'Database unavailable or migrations missing', data: null });
    }
  });
  const agentFlowService = new AgentFlowService(agentFlow, agentFlowOptions);
  app.use('/api', aiRoutes(agentFlowService));
  if (database) {
    const repository = new TourismRepository(database, demoDataEnabled);
    app.use(
      '/api',
      apiRoutes(
        repository,
        new AuthService(repository, jwtSecret, demoAuthEnabled, wechatProvider),
        { ecoExperienceDemoEnabled, tencentMapKey },
      ),
    );
  }
  app.use((_req, res) => {
    res.status(404).json({ code: 40400, message: 'Not found', data: null });
  });
  const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (error instanceof ZodError) {
      res.status(400).json({
        code: 40000,
        message: environmentMetricError(error) ?? '请求参数无效',
        data: null,
      });
      return;
    }
    if (error instanceof HttpError) {
      res
        .status(error.status)
        .json({ code: error.status * 100, message: error.message, data: null });
      return;
    }
    const databaseCode =
      typeof error === 'object' && error !== null && 'code' in error ? error.code : '';
    if (
      [
        'ECONNREFUSED',
        'ETIMEDOUT',
        'PROTOCOL_CONNECTION_LOST',
        'ER_ACCESS_DENIED_ERROR',
        'ER_BAD_DB_ERROR',
        'ER_NO_SUCH_TABLE',
      ].includes(String(databaseCode))
    ) {
      res.status(503).json({ code: 50300, message: '数据库暂时不可用，请稍后再试', data: null });
      return;
    }
    const status =
      typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined;
    if (status === 400 || status === 413) {
      res.status(status).json({
        code: status === 400 ? 40000 : 41300,
        message: status === 400 ? 'Invalid JSON body' : 'Request body too large',
        data: null,
      });
      return;
    }
    logger.error('Unhandled request error');
    res.status(500).json({ code: 50000, message: 'Internal server error', data: null });
  };
  app.use(errorHandler);
  return app;
}

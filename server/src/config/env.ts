import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGINS: z
    .string()
    .default(
      'http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:5174,http://localhost:5174,http://127.0.0.1:5175,http://localhost:5175',
    ),
  DB_ENABLED: z.enum(['true', 'false']).default('false'),
  DB_HOST: z.string().min(1).default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_NAME: z
    .string()
    .regex(/^[a-zA-Z0-9_]{1,64}$/)
    .default('rural_tourism'),
  DB_USER: z.string().default(''),
  DB_PASSWORD: z.string().default(''),
  JWT_SECRET: z.string().default(''),
  DEMO_AUTH_ENABLED: z.enum(['true', 'false']).default('false'),
  WECHAT_AUTH_ENABLED: z.enum(['true', 'false']).default('false'),
  WECHAT_APP_ID: z.string().default(''),
  WECHAT_APP_SECRET: z.string().default(''),
  // 仅适用于 API 绑定本机、前置 Nginx 覆盖转发头的单机部署。
  TRUST_PROXY_LOOPBACK: z.enum(['true', 'false']).default('false'),
});

export function parseEnv(input: NodeJS.ProcessEnv) {
  const result = schema.safeParse(input);
  if (!result.success) {
    // 仅报告字段名，不输出环境变量值。
    throw new Error(
      `Invalid environment configuration: ${result.error.issues.map((issue) => issue.path.join('.')).join(', ')}`,
    );
  }
  const values = result.data;
  if (values.NODE_ENV === 'production' && values.DEMO_AUTH_ENABLED === 'true')
    throw new Error('Invalid environment configuration: DEMO_AUTH_ENABLED');
  if (values.DB_ENABLED === 'true' && (!values.DB_USER || values.JWT_SECRET.length < 32))
    throw new Error('Invalid environment configuration: DB_USER, JWT_SECRET');
  const corsOrigins = values.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (
    values.WECHAT_AUTH_ENABLED === 'true' &&
    (values.DB_ENABLED !== 'true' ||
      !/^wx[a-fA-F0-9]{16}$/.test(values.WECHAT_APP_ID) ||
      !/^[a-fA-F0-9]{32}$/.test(values.WECHAT_APP_SECRET))
  )
    throw new Error(
      'Invalid environment configuration: DB_ENABLED, WECHAT_APP_ID, WECHAT_APP_SECRET',
    );
  if (values.TRUST_PROXY_LOOPBACK === 'true' && !['127.0.0.1', '::1'].includes(values.HOST))
    throw new Error('Invalid environment configuration: HOST, TRUST_PROXY_LOOPBACK');
  if (values.NODE_ENV === 'production') {
    if (values.DB_ENABLED !== 'true' || values.WECHAT_AUTH_ENABLED !== 'true')
      throw new Error('Invalid environment configuration: DB_ENABLED, WECHAT_AUTH_ENABLED');
    if (
      !values.DB_PASSWORD ||
      new Set(values.JWT_SECRET).size < 12 ||
      /(?:placeholder|change[-_]?me|example|test-only)/i.test(values.JWT_SECRET)
    )
      throw new Error('Invalid environment configuration: DB_PASSWORD, JWT_SECRET');
    if (
      !Object.hasOwn(input, 'CORS_ORIGINS') ||
      !corsOrigins.length ||
      corsOrigins.some((origin) => {
        try {
          const url = new URL(origin);
          return (
            url.protocol !== 'https:' ||
            url.origin !== origin ||
            !!url.username ||
            /^(?:localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname)
          );
        } catch {
          return true;
        }
      })
    )
      throw new Error('Invalid environment configuration: CORS_ORIGINS');
  }
  return {
    mode: result.data.NODE_ENV,
    host: result.data.HOST,
    port: result.data.PORT,
    databaseEnabled: values.DB_ENABLED === 'true',
    database: {
      host: values.DB_HOST,
      port: values.DB_PORT,
      database: values.DB_NAME,
      user: values.DB_USER,
      password: values.DB_PASSWORD,
    },
    jwtSecret: values.JWT_SECRET,
    demoAuthEnabled: values.DEMO_AUTH_ENABLED === 'true',
    wechatAuthEnabled: values.WECHAT_AUTH_ENABLED === 'true',
    wechat: { appId: values.WECHAT_APP_ID, appSecret: values.WECHAT_APP_SECRET },
    trustProxyLoopback: values.TRUST_PROXY_LOOPBACK === 'true',
    corsOrigins,
  };
}
export type Environment = ReturnType<typeof parseEnv>;

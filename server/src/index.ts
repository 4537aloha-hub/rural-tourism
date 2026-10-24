import { createApp } from './app.js';
import { parseEnv } from './config/env.js';
import { createDatabase } from './config/database.js';
import { WechatLoginProvider } from './services/wechat.js';

const env = parseEnv(process.env);
const database = env.databaseEnabled ? createDatabase(env.database) : undefined;
const server = createApp({
  corsOrigins: env.corsOrigins,
  database,
  jwtSecret: env.jwtSecret,
  demoAuthEnabled: env.demoAuthEnabled,
  wechatProvider: env.wechatAuthEnabled
    ? new WechatLoginProvider(env.wechat.appId, env.wechat.appSecret)
    : undefined,
  trustProxyLoopback: env.trustProxyLoopback,
}).listen(env.port, env.host, () => {
  console.info(`API listening on http://${env.host}:${env.port}/api/health`);
});
server.on('error', async () => {
  console.error('API failed to start; check listen address and port');
  await database?.end();
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () =>
    server.close(async () => {
      await database?.end();
      process.exitCode = 0;
    }),
  );
}

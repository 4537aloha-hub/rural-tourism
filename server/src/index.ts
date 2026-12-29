import { networkInterfaces } from 'node:os';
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
  demoDataEnabled: env.demoDataEnabled,
  ecoExperienceDemoEnabled: env.ecoExperienceDemoEnabled,
  wechatProvider: env.wechatAuthEnabled
    ? new WechatLoginProvider(env.wechat.appId, env.wechat.appSecret)
    : undefined,
  trustProxyLoopback: env.trustProxyLoopback,
  tencentMapKey: env.tencentMapKey,
  agentFlow: env.agentFlow,
}).listen(env.port, env.host, () => {
  console.info(`API listening on http://${env.host}:${env.port}/api/health`);
  if (env.host === '0.0.0.0' || env.host === '::') {
    console.info(`  Local:   http://127.0.0.1:${env.port}/api/health`);
    const lanEndpoints: string[] = [];
    for (const [name, entries] of Object.entries(networkInterfaces())) {
      for (const entry of entries ?? []) {
        if (String(entry.family) === 'IPv4' && !entry.internal && entry.address) {
          lanEndpoints.push(`${name}: http://${entry.address}:${env.port}/api/health`);
        }
      }
    }
    if (lanEndpoints.length) {
      for (const endpoint of lanEndpoints) {
        console.info(`  Network: ${endpoint}`);
      }
    }
  }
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

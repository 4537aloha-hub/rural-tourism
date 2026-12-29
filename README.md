# 乡村旅游智能推荐与生态评价系统

微信小程序为主要用户端，Vue3 管理后台负责资源、生态指标、资料来源及审核维护，Express 提供 API，MySQL 保存业务记录。保留 HBuilderX 创建的 uni-app Vue3 工程。

## 当前基线

阶段 7～9、10A、10B、10C 已由用户确认人工验收/完成；当前为 **10D 遗留事项归档，待人工验收**。10D文档完成不代表生产部署或生产就绪。10A 的独立测试库新版迁移、真实业务写入和并发专项仍未完成，详见遗留风险清单，不因阶段接受而补记为已执行。

10A 历史快照包含 10 个演示乡村和 6 个真实浙江乡村（ID 11～16）；这不是当前数据库实时查询。真实乡村缺少可靠坐标、费用、生态指标或图片授权时保留缺失状态；不能把演示评分当作真实生态评价。

## 系统架构

系统采用前后端分离的多端单体服务架构，由 **uni-app 移动端（小程序 / H5）**、**Vue 3 管理后台** 与 **Node.js + Express 后端** 组成，并通过 MySQL 8.0+ 与本地静态资源目录完成数据持久化，同时对接 AgentFlow Studio、腾讯位置服务与微信登录等外部能力。

```mermaid
flowchart TB
  subgraph Client["客户端层"]
    MP["移动端 mini-program<br/>uni-app · Vue 3 · Pinia · TS<br/>微信小程序 / H5<br/>发现 · 推荐 · 地图 · 对比 · 行程 · AI 助手"]
    Admin["管理后台 admin-web<br/>Vue 3 · Vite · Element Plus · Pinia<br/>概览 · 乡村编辑 · 生态评分 · 数据导入 · 审核"]
  end

  subgraph Edge["接入与代理层"]
    Proxy["Nginx / 反向代理<br/>HTTPS 终止 · 静态托管 · CORS<br/>SSE 流式透传（X-Accel-Buffering: no）"]
  end

  subgraph App["应用服务层（server · Node.js + Express 5 + TypeScript + Zod）"]
    Auth["认证与权限<br/>JWT · bcryptjs · 限流<br/>微信登录 / 管理员 RBAC"]
    Tourism["乡村与旅行服务<br/>检索 · 详情 · 对比 · 地图<br/>收藏 · 足迹 · 行程 · 纠错"]
    EcoRec["生态评分与推荐引擎<br/>生态指标标准化 &amp; 评分审计<br/>偏好匹配 · 生态主题推荐"]
    Gov["后台治理与数据导入<br/>批量导入 · 地理补全<br/>数据质量巡检 · 溯源审核"]
    AiProxy["AI 流式代理<br/>/api/ai/chat/stream<br/>SSE 透传 &amp; 轮询分片降级"]
  end

  subgraph External["外部服务与 AI 层"]
    AgentFlow["AgentFlow Studio<br/>已发布 AI 工作流 / RAG 知识库"]
    TencentMap["腾讯位置服务 API<br/>地理编码 / 周边 POI（GCJ-02）"]
    Wechat["微信开放平台<br/>jscode2session 身份换取"]
  end

  subgraph Storage["数据存储层"]
    MySQL[("MySQL 8.0+（mysql2 连接池）<br/>乡村/资源 · 生态评分历史 · 推荐快照<br/>行程/收藏/评价 · 溯源与 CHECK 约束")]
    Uploads[("本地静态资源存储<br/>server/uploads/avatars &amp; villages<br/>/api/uploads/* 静态缓存分发")]
  end

  MP -- "HTTPS REST / JSON" --> Proxy
  MP -. "HTTPS SSE（流式对话）" .-> Proxy
  Admin -- "HTTPS REST / JSON" --> Proxy

  Proxy -- "HTTP 转发（trust proxy）" --> Auth
  Proxy -- "HTTP 转发" --> Tourism
  Proxy -- "HTTP 转发" --> EcoRec
  Proxy -- "HTTP 转发" --> Gov
  Proxy -. "SSE 零缓冲透传" .-> AiProxy

  Auth -- "HTTPS" --> Wechat
  Gov -- "HTTPS GET" --> TencentMap
  AiProxy -. "HTTPS / SSE（x-api-key）" .-> AgentFlow

  Auth --> MySQL
  Tourism --> MySQL
  EcoRec --> MySQL
  Gov --> MySQL
  Tourism -- "图片资源" --> Uploads
  Gov -- "资源维护" --> Uploads

  classDef client fill:#ECFDF5,stroke:#10B981,color:#065F46
  classDef edge fill:#F1F5F9,stroke:#64748B,color:#1E293B
  classDef app fill:#EFF6FF,stroke:#3B82F6,color:#1E3A8A
  classDef external fill:#FFFBEB,stroke:#D97706,color:#92400E
  classDef storage fill:#F8FAFC,stroke:#475569,color:#0F172A

  class MP,Admin client
  class Proxy edge
  class Auth,Tourism,EcoRec,Gov,AiProxy app
  class AgentFlow,TencentMap,Wechat external
  class MySQL,Uploads storage
```

### 核心链路说明

- **生态评分与智能推荐链路**：管理后台维护各乡村的原始生态指标、资料来源与审核状态，后端通过 `algorithms/environmentScore` 与 `services/evaluation` 按规则完成标准化计算并写入评分历史审计表；用户端发起推荐请求时，推荐引擎结合用户旅游偏好、距离/预算约束与生态评分结果（`algorithms/recommendation`、`services/ecoExperienceRecommendation`）生成可解释的推荐列表与推荐快照，并持久化至 MySQL 以支持历史回溯与软删除。
- **AI 助手 SSE 流式对话链路**：移动端（`pages-sub/ai-assistant`）向 `/api/ai/chat/stream` 发起流式请求，后端 `routes/ai.ts` 设置 `text/event-stream` 与 `X-Accel-Buffering: no` 响应头，经反向代理零缓冲透传；`services/agentFlow.ts` 携带服务端密钥调用外部 **AgentFlow Studio** 已发布工作流与 RAG 知识库（优先透传上游 SSE 增量，若上游为异步非流式响应则自动轮询并分片输出），移动端通过兼容微信小程序的 `utils/sse.ts` UTF-8 流式解码器实时渲染 Markdown 回复。

## 环境与目录

- 验证基线：Windows PowerShell、Node.js 24.18.0、pnpm 10.30.3、MySQL 8.0.45；Node 约束 `>=22.12.0 <25`，MySQL 需支持强制执行 CHECK（至少 8.0.16）。
- 小程序：uni-app `3.0.0-5020620260917001`、Vue 3.4.21、Pinia 2.1.7、TypeScript 5.7.3。
- `mini-program/` 原工程根目录直接放页面，非 src 布局；`admin-web/` 独立后台；`server/` 后端；`server/sql/` 增量迁移；`docs/` 文档。
- 密码、Token、微信密钥及数据库备份不能提交或放入前端环境变量。

## 开发准备

以下命令是操作说明；10B 没有重新安装依赖或初始化数据库。

```powershell
Set-Location D:\FrontDemo\rural-tourism
pnpm install --frozen-lockfile
if (!(Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
if (!(Test-Path admin-web/.env.local)) { Copy-Item admin-web/.env.example admin-web/.env.local }
```

手动配置现有数据库账号、JWT 和允许的前端来源；不要覆盖已有 .env。正常启动不需要运行迁移或 seed。新库初始化、迁移和首次管理员配置须单独审批并遵循部署指南，不能拿全量演示 seed 初始化生产系统。

## 三端启动

在项目根目录的不同终端运行：

| 用途               | 命令                                                             | 地址或产物                                      |
| ------------------ | ---------------------------------------------------------------- | ----------------------------------------------- |
| Express            | `pnpm dev:server`                                                | 默认 http://127.0.0.1:3000/api；就绪 /api/ready |
| Vue 管理后台       | `pnpm dev:admin`                                                 | http://127.0.0.1:5175                           |
| 小程序日常开发     | `pnpm dev:mini`                                                  | mini-program/unpackage/dist/dev/mp-weixin       |
| 小程序显式真机模式 | `pnpm --filter @rural-tourism/mini-program dev:mp-weixin:device` | mini-program/unpackage/dist/device/mp-weixin    |
| H5 辅助调试        | `pnpm dev:mini:h5`                                               | http://127.0.0.1:5174                           |

微信开发者工具导入**编译目录**，而非项目根或 server。真机验证构建：

```powershell
pnpm --filter @rural-tourism/mini-program build:mp-weixin:device
```

导入 `D:\FrontDemo\rural-tourism\mini-program\unpackage\dist\device-check\mp-weixin`。手机不能访问电脑的 127.0.0.1。阶段 9D 曾确认开发 LAN 地址 192.168.244.119；此地址可能随网络变化，联调前应重新查看 WLAN IPv4 并只更新本机 device 配置。HTTP LAN 调试成功不等于符合正式微信合法域名规则。

## 检查与构建

```powershell
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

根 test 只运行声明 test 脚本的工作区；后台单独测试见 10A 报告，不能因根 test 成功就宣称后台测试运行。后端 integration 入口涉及独立测试库，不能未经准备直接执行。

| 构建         | 命令                                                        | 产物                                           |
| ------------ | ----------------------------------------------------------- | ---------------------------------------------- |
| 后端         | `pnpm --filter @rural-tourism/server build`                 | server/dist；在 server 工作目录运行 pnpm start |
| 后台         | `pnpm --filter @rural-tourism/admin-web build`              | admin-web/dist                                 |
| 微信发布候选 | `pnpm --filter @rural-tourism/mini-program build:mp-weixin` | mini-program/unpackage/dist/build/mp-weixin    |

构建成功不等于发布配置合格。发布候选需检查真实 HTTPS API、微信登录模式、合法域名、证书、AppID 和调试开关，不能直接上传 device 产物。

## 维护文档

- [系统架构与算法说明](docs/系统架构与算法说明.md)
- [数据库设计](docs/数据库设计.md)
- [API 接口文档](docs/API接口文档.md)
- [权限矩阵](docs/权限矩阵.md)
- [部署与验收指南](docs/部署与验收指南.md)
- [数据库备份与恢复指南](docs/数据库备份与恢复指南.md)
- [微信真机 API 地址配置](docs/微信真机API地址配置.md)
- [迁移目录说明](server/sql/README.md)
- [阶段 10 实施计划](docs/阶段10实施计划.md)
- [10A 验收报告](docs/阶段10A验收报告.md)
- [10B 验收报告](docs/阶段10B验收报告.md)
- [项目最终完成状态报告](docs/项目最终完成状态报告.md)
- [遗留问题与风险清单](docs/遗留问题与风险清单.md)
- [生产发布前检查清单](docs/生产发布前检查清单.md)
- [后续优化路线图](docs/后续优化路线图.md)
- [交付材料索引](docs/交付材料索引.md)
- [演示与人工验收手册](docs/演示与人工验收手册.md)
- [10C 验收报告](docs/阶段10C验收报告.md)
- [10D 验收报告](docs/阶段10D验收报告.md)

历史报告记录当时环境和结果；当前启动配置以本 README 及 10B 更新的指南为入口。

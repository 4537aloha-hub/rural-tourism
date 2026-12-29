<div align="center">

# Rural Tourism

**乡村旅游智能推荐与生态评价系统**

面向乡村文旅发现、生态评价与行程规划的全栈多端应用，基于 **uni-app (Vue 3) + Vue 3 管理后台 + Express 5 + TypeScript + MySQL** 构建。

![Vue 3](https://img.shields.io/badge/Vue-3.4-4FC08D?logo=vuedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![uni-app](https://img.shields.io/badge/uni--app-WeChat%20%2F%20H5-2B9939)
![Express](https://img.shields.io/badge/Express-5.3-000000?logo=express&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-8.0+-4479A1?logo=mysql&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-10.30-F69220?logo=pnpm&logoColor=white)

</div>

---

## 核心特性

- **生态指标评价与溯源审计**：支持在管理后台维护乡村原始生态指标、资料来源与审核状态，后端按规则完成标准化评分并记录评分历史审计；缺少可靠数据时保留缺失状态，拒绝虚假填充。
- **可解释的个性化智能推荐**：结合用户旅游偏好、预算、距离约束与生态评分结果生成可解释的推荐列表、生态主题路线与推荐快照，支持历史回溯、软删除与多乡村横向对比。
- **多端一体化体验（微信小程序 / H5）**：基于 uni-app Vue 3 构建，覆盖首页发现、地图探索、智能推荐、多村对比、行程规划、收藏足迹与信息纠错等完整链路。
- **AI 乡村旅游流式助手**：移动端内置 AI 助手，经服务端 `/api/ai/chat/stream` 对接 **AgentFlow Studio** 已发布工作流与 RAG 知识库，支持 SSE 零缓冲透传、异步轮询分片降级与小程序端实时 Markdown 渲染。
- **后台治理与数据导入**：基于 Vue 3 + Element Plus 提供系统概览、RBAC 权限控制、乡村/资源编辑、批量数据导入、腾讯位置服务地理编码与周边 POI 补全、数据质量巡检及内容审核。

---

## 运行截图

### 移动端（微信小程序 / H5）

覆盖首页发现、智能推荐、地图探索、乡村详情、AI 生态旅游助手与个人中心等核心页面：

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/images/mini-discovery.jpg" alt="移动端首页发现" width="100%" /><br />
      <sub>首页发现</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/images/mini-recommend.jpg" alt="移动端智能推荐" width="100%" /><br />
      <sub>智能推荐</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/images/mini-map.jpg" alt="移动端地图探索" width="100%" /><br />
      <sub>地图探索</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/images/mini-detail.jpg" alt="移动端乡村详情" width="100%" /><br />
      <sub>乡村详情</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/images/mini-ai.png" alt="AI 生态旅游助手" width="100%" /><br />
      <sub>AI 生态旅游助手</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/images/mini-profile.jpg" alt="移动端个人中心" width="100%" /><br />
      <sub>个人中心</sub>
    </td>
  </tr>
</table>

### 管理后台 · 系统概览

集中展示乡村总数、生态与旅游资源综合评分对比、资料完整率以及待审核动态，支持快速进入编辑与数据巡检。

![Admin Overview](docs/images/admin-overview.png)

### 管理后台 · 乡村与资源管理

支持按生态等级、状态与区域检索乡村记录，提供卡片与紧凑表格双视图切换，并可进入单村生态指标、资源与资料溯源维护页。

![Admin Villages](docs/images/admin-villages.png)

---

## 系统架构

采用 **pnpm workspace 单仓库**，运行时由 **uni-app 移动端**、**Vue 3 管理后台** 与 **Express 5 后端服务** 组成，数据层使用 **MySQL 8.0+** 与本地静态图库，并按需接入 AgentFlow Studio、腾讯位置服务与微信开放平台：

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/architecture-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/architecture-light.svg" />
  <img alt="Rural Tourism 系统架构" src="./docs/architecture-light.svg" width="100%" />
</picture>

### 目录结构

```text
rural-tourism/
├── mini-program/               # uni-app Vue 3 移动端（微信小程序 / H5）
│   ├── pages/                  # 主包 Tab 页面（发现、推荐、地图、我的）
│   ├── pages-sub/              # 分包页面（详情、对比、行程、偏好、历史、AI 助手）
│   ├── components/             # 业务组件与设计系统组件
│   ├── api/ & stores/ & utils/ # 接口封装、Pinia 状态管理、SSE 解码与工具库
│   └── tests/                  # 前端单元测试
├── admin-web/                  # Vue 3 + Vite + Element Plus 管理后台
│   ├── src/views/              # 概览、乡村维护、生态规则、数据导入、质量巡检、审核、用户管理
│   └── src/components/         # 生态评分、资料溯源、资源与活动编辑组件
├── server/                     # Node.js + Express 5 + TypeScript 后端服务
│   ├── src/routes/             # REST API 与 AI SSE 流式代理路由
│   ├── src/services/           # 推荐、生态评价、AgentFlow 代理、地图补全等业务服务
│   ├── src/algorithms/         # 生态指标标准化评分、推荐排序与行程规划算法
│   ├── src/domain/             # 生态体验领域规则与重排逻辑
│   ├── src/repositories/       # MySQL 数据访问层
│   ├── sql/                    # 数据库增量迁移脚本（001–014）
│   ├── uploads/                # 本地静态资源目录（乡村实景图库）
│   └── tests/                  # 后端单元测试与集成测试
└── docs/                       # 系统架构图（深色 / 浅色 SVG）与运行截图
```

---

## 快速开始

### 环境要求

- **Node.js**：`>=22.12.0 <25`（推荐 `24.18.x`，参见 [`.node-version`](.node-version)）
- **pnpm**：`10.30.3`
- **MySQL**：`8.0.16+`（需支持 `CHECK` 约束）

### 1. 克隆项目并安装依赖

```bash
git clone https://github.com/4537aloha-hub/rural-tourism.git
cd rural-tourism
pnpm install
```

### 2. 配置环境变量

复制各端环境变量模板并按需填写本地数据库、JWT 密钥及第三方服务配置（请勿将真实密钥提交到 Git）：

```bash
cp server/.env.example server/.env
cp admin-web/.env.example admin-web/.env.local
cp mini-program/.env.example mini-program/.env
```

> 关键配置说明（`server/.env`）：
> - 启用数据库需设置 `DB_ENABLED=true`，配置 `DB_HOST / DB_PORT / DB_NAME / DB_USER / DB_PASSWORD`，并填写至少 32 位随机 `JWT_SECRET`。
> - `TENCENT_MAP_KEY`、`WECHAT_APP_ID / WECHAT_APP_SECRET` 与 `AGENTFLOW_API_URL / AGENTFLOW_APP_SLUG / AGENTFLOW_APP_TOKEN` 为按需启用的外部服务配置。

### 3. 初始化数据库

创建空数据库（默认 `rural_tourism`）后，执行连通性检查与增量迁移：

```bash
pnpm --filter @rural-tourism/server db:check
pnpm --filter @rural-tourism/server db:migrate
```

如需写入本地开发演示数据，可先在 `server/.env` 中配置 `SEED_*` 密码后执行：

```bash
pnpm --filter @rural-tourism/server db:seed
```

### 4. 启动三端开发服务

在不同终端窗口中按需启动各端服务：

```bash
pnpm dev:server   # 后端 API 服务，默认 http://127.0.0.1:3000/api（就绪检查 /api/ready）
pnpm dev:admin    # 管理后台，默认 http://127.0.0.1:5175
pnpm dev:mini:h5  # 移动端 H5 调试，默认 http://127.0.0.1:5174
pnpm dev:mini     # 微信小程序编译监听，产物输出至 mini-program/unpackage/dist/dev/mp-weixin
```

> 使用微信开发者工具调试小程序时，请导入编译产物目录 `mini-program/unpackage/dist/dev/mp-weixin`，而非项目根目录。

---

## 常用工程命令

| 命令               | 说明                                     |
| :----------------- | :--------------------------------------- |
| `pnpm dev:server`  | 启动后端 Express 开发服务（热重载）      |
| `pnpm dev:admin`   | 启动 Vue 3 管理后台开发服务              |
| `pnpm dev:mini`    | 启动微信小程序开发编译监听               |
| `pnpm dev:mini:h5` | 启动移动端 H5 开发服务器                 |
| `pnpm build`       | 构建全部 workspace（后端、后台、小程序） |
| `pnpm typecheck`   | 执行全仓 TypeScript 与 Vue 类型检查      |
| `pnpm lint`        | 运行 ESLint 全仓代码规范检查             |
| `pnpm format:check`| 运行 Prettier 格式校验                   |
| `pnpm test`        | 运行各工作区单元测试                     |

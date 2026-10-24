# 微信真机 API 地址配置

更新：2026-10-16，阶段 10B。9D 局域网问题已解决且用户确认人工验收；本轮只整理配置，不重新启动、构建或操作手机。

## 1. 开发地址相互独立

- Express 电脑地址：http://127.0.0.1:3000/api。
- 当前 WLAN 地址：http://192.168.244.119:3000/api，仅适用于当前可达网络。
- 管理后台：http://127.0.0.1:5175。
- H5 辅助：http://127.0.0.1:5174。
- 正式微信：真实 HTTPS API 域名，不能把 LAN IP 写入生产环境。

server/.env 开发可设置 HOST=0.0.0.0、PORT=3000。模板默认回环，生产单机反向代理仍可回环监听；手机不能访问电脑的 localhost。电脑与手机网络可达不等于满足微信合法域名校验。

## 2. 当前实现的环境选择

mini-program/.env.device.local 从 .env.device.example 创建：

```dotenv
VITE_API_BASE_URL=http://192.168.244.119:3000/api
VITE_DATA_SOURCE=api
VITE_AUTH_MODE=demo
VITE_NETWORK_DEBUG=true
```

此文件仅开发且不提交，不放密码。普通微信 development 构建在文件存在时也采用它；显式 --mode device 最清楚。H5 不自动加载此 device 文件，使用自己的 .env.local；生产使用 .env.production.local。

发布从 .env.production.example 复制，换为真实可达 HTTPS 域名，api/wechat/debug=false。api.example.com 是占位，不可用于验收。VITE\_ 值编译进产物，改 .env 后需重新编译，微信工具清理缓存/重新导入。

## 3. 构建和导入

```powershell
Set-Location D:\FrontDemo\rural-tourism
pnpm --filter @rural-tourism/mini-program build:mp-weixin:device
```

微信开发者工具导入：

D:\FrontDemo\rural-tourism\mini-program\unpackage\dist\device-check\mp-weixin

实时开发另用 dev:mp-weixin:device，目录为 unpackage/dist/device/mp-weixin。
正式候选用 build:mp-weixin，目录为 unpackage/dist/build/mp-weixin；必须另检 HTTPS、登录模式、AppID 和发布配置。不要把 device 包上传生产。

## 4. 人工检查顺序

1. 电脑与手机浏览器分别打开 http://192.168.244.119:3000/api/health 和 /api/ready，确认后者 database=ready；端口失败先排网络/监听，勿动数据库。
2. 核对微信 Network 的真实 Request URL，确认不是 127.0.0.1、旧 IP 或重复 /api/api；记录 request:fail 的原始类别，不记录请求 Token。
3. 使用微信支持的开发/真机调试方式，按工具提示核对当前版本的域名、证书和调试限制。**不假定 HTTP 私网地址可通过校验，不以关闭证书验证作为正式方案。**
4. 重新编译并打开正确目录，检查首页、真实乡村详情、推荐/对比、生态数据不足、分页和失败重试。
5. 调试连接浮窗“已连接”只表明调试通道，不证明 API 可达。截图中的开发日志 socket 报错也不是具体 API 失败证据，需要 Network 请求信息。
6. IP 变化只更新本机 device 配置；后端重启、合法域名变更或证书更新后分别复核。
7. 定位权限、账号切换、断网恢复及微信正式登录需真实设备/平台操作；已有 LAN 人工确认不替代正式 HTTPS 发布验收。

## 5. 请求层与失败处理

项目请求超时采用现有封装（约 10 秒），不是平台默认值。失败后给中文提示和手动重试，不无限自动重试。开发网络诊断仅输出失败类别/常见平台错误，不输出 Token、密钥或业务请求正文。无图片继续占位，数据不足不生成分数。

HTTP 401 表示身份问题；403 表示权限；ready 503 表示数据库/结构未就绪；连接拒绝、超时、域名不合法、证书问题应分开处理。多个 API 同时失败不应先判断为数据丢失。

uni.request 的小程序网络受平台域名配置约束，参见[DCloud 请求文档](https://uniapp.dcloud.net.cn/api/request/request.html)。CORS 是浏览器机制，不能替代微信 request 合法域名配置。

## 6. HTTPS 与微信发布前核实

- 使用具有可信证书及完整证书链的实际 HTTPS API 域名，服务端与客户端地址一致。
- 在对应 AppID 的微信平台配置 request 合法域名；图片若用远程资源，另按实际图片/下载能力核对平台域名要求。不要凭 model 记忆假定端口、域名类别或本地豁免规则。
- 当前源码 manifest 有开发 urlCheck=false；独立发布副本需核对正式配置，不把开发开关当成可绕过平台审查的方案。
- 微信登录开启需服务端有效 AppID/Secret、合法能力配置；Secret 不进入客户端。
- 定位声明、隐私授权与拒绝后的降级流程依据当前平台要求人工核对。

官方核对入口：[微信网络说明](https://developers.weixin.qq.com/miniprogram/dev/framework/ability/network.html)、[微信隐私说明](https://developers.weixin.qq.com/miniprogram/dev/framework/user-privacy/)。
本轮读取微信官方这两页失败，未重复尝试；**不声称已核实其最新细则**。发布负责人须从平台控制台/官方文档完成最终核验。DCloud 请求页已读取，不能代替微信平台验收。

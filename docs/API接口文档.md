# API 接口文档

更新：2026-10-16，阶段 10B。依据 server/src/app.ts、routes/api.ts、admin.ts、travel.ts 及 validators。**只列实际存在的 80 个方法/路径组合**；此文档未新增接口，也不代表本轮执行过 HTTP 请求。

## 通用约定

基址开发为 http://127.0.0.1:3000/api，真机使用可达 LAN 或合规 HTTPS。表中路径统一省略 /api 前缀。JSON 请求用 Content-Type: application/json；需要身份时使用 Authorization: Bearer 加上登录返回的 Token。不要将真实 Token 写入文档、URL 或截图。

成功体为 `{ "code": 0, "message": "success", "data": ... }`；错误体为 `{ "code": 40000, "message": "请求参数无效", "data": null }` 一类，HTTP 状态不能只按 code=0 判断。

| HTTP | 常见原因                                                       |
| ---- | -------------------------------------------------------------- |
| 400  | 参数、日期、数值或 JSON 无效；指标错误可给出字段级中文信息     |
| 401  | 未登录、签名/过期/账号身份无效                                 |
| 403  | 角色、授权范围或当前数据来源不允许操作；部分资源越权隐藏为 404 |
| 404  | 路由或可访问资源不存在；禁用数据库时不挂载业务路由             |
| 409  | 版本冲突、重复审核状态或审核历史保护等业务冲突                 |
| 413  | JSON 请求体超过 100kb                                          |
| 429  | 登录限流：同一限流策略 15 分钟内 20 次，不能无限自动重试       |
| 503  | 数据库或结构未就绪、服务依赖暂不可用                           |
| 500  | 未处理服务端错误，返回脱敏信息                                 |

管理员范围指系统管理员全部、乡村管理员仅已授权乡村；本人指当前 JWT 用户，与角色高低无关。可选身份的推荐/行程预览在提供无效 Token 时返回 401。公开对比路由不消费身份，不应假设携带失效 Token 必然 401。

## 路由清单

响应列为统一包装中 data 的摘要；完整嵌套 DTO 见下文。GET/无参数路由请勿添加未知筛选键。

| 方法   | 路径（加 /api 前缀）                                                 | 身份           | 参数方案                | 成功状态及 data 摘要                                            |
| ------ | -------------------------------------------------------------------- | -------------- | ----------------------- | --------------------------------------------------------------- |
| GET    | `/health`                                                            | 公开           | 无                      | 200：status/service/database                                    |
| GET    | `/ready`                                                             | 公开           | 无                      | 200：database=ready；结构未就绪 503                             |
| POST   | `/auth/login`                                                        | 公开，限流     | Login                   | 200：token/expiresIn/user                                       |
| POST   | `/admin/auth/login`                                                  | 公开，限流     | AdminLogin              | 200：token/expiresIn/user                                       |
| GET    | `/tags`                                                              | 公开           | 无                      | 200：标签数组                                                   |
| GET    | `/villages`                                                          | 公开           | List                    | 200：items/total/page/pageSize                                  |
| GET    | `/villages/:id`                                                      | 公开           | id                      | 200：Village                                                    |
| GET    | `/villages/:id/environment`                                          | 公开           | id                      | 200：EnvironmentScore（无数据为不足状态）                       |
| GET    | `/villages/:id/environment/history`                                  | 公开           | id，EvalPage            | 200：评价历史分页                                               |
| GET    | `/environment/rules`                                                 | 公开           | 无                      | 200：weights/raw/scores/resource                                |
| GET    | `/villages/:id/scenic-spots`                                         | 公开           | id                      | 200：items                                                      |
| GET    | `/villages/:id/homestays`                                            | 公开           | id                      | 200：items                                                      |
| GET    | `/villages/:id/foods`                                                | 公开           | id                      | 200：items                                                      |
| GET    | `/scenic-spots/:id`                                                  | 公开           | 资源 id                 | 200：景点详情                                                   |
| GET    | `/homestays/:id`                                                     | 公开           | 资源 id                 | 200：民宿详情                                                   |
| GET    | `/foods/:id`                                                         | 公开           | 资源 id                 | 200：美食详情                                                   |
| GET    | `/villages/:id/activities`                                           | 公开           | id                      | 200：活动集合                                                   |
| GET    | `/activities/:id`                                                    | 公开           | 活动 id                 | 200：活动详情                                                   |
| GET    | `/villages/:id/reviews`                                              | 公开           | id，TravelPage          | 200：已通过游客评价分页                                         |
| POST   | `/recommendations`                                                   | 可选身份       | Recommendation          | 200：items/villages/meta；认证时保存历史                        |
| GET    | `/recommendations`                                                   | 本人           | RecommendPage           | 200：推荐历史分页                                               |
| GET    | `/recommendations/:id`                                               | 本人           | 历史运行 id             | 200：本人运行快照                                               |
| POST   | `/village-comparisons`                                               | 公开只读       | Comparison              | 200：items/preferences/effectiveWeights/ruleVersion/generatedAt |
| GET    | `/user/profile`                                                      | 本人           | 无                      | 200：User                                                       |
| PUT    | `/user/profile`                                                      | 本人           | nickname                | 200：User                                                       |
| GET    | `/user/preferences`                                                  | 本人           | 无                      | 200：Preferences                                                |
| PUT    | `/user/preferences`                                                  | 本人           | Preferences             | 200：Preferences                                                |
| GET    | `/favorites`                                                         | 本人           | 无                      | 200：items/villageIds                                           |
| POST   | `/favorites`                                                         | 本人           | VillageId               | 200：villageId/favorited                                        |
| DELETE | `/favorites/:id`                                                     | 本人           | 乡村 id                 | 200：villageId/favorited                                        |
| POST   | `/history`                                                           | 本人           | VillageId               | 200：浏览记录操作结果                                           |
| GET    | `/history`                                                           | 本人           | TravelPage              | 200：浏览记录分页                                               |
| DELETE | `/history`                                                           | 本人           | 无                      | 200：清空操作结果（状态删除）                                   |
| GET    | `/villages/:id/reviews/mine`                                         | 本人           | id                      | 200：本人评价状态                                               |
| PUT    | `/villages/:id/reviews/mine`                                         | 本人           | Review                  | 200：保存后的本人评价                                           |
| DELETE | `/villages/:id/reviews/mine`                                         | 本人           | id                      | 200：撤回结果                                                   |
| POST   | `/trips/preview`                                                     | 可选身份，只读 | Trip                    | 200：行程预览或数据不足说明                                     |
| POST   | `/trips`                                                             | 本人           | Trip                    | 201：保存后的行程                                               |
| GET    | `/trips`                                                             | 本人           | TravelPage              | 200：行程分页                                                   |
| GET    | `/trips/:id`                                                         | 本人           | 行程 id                 | 200：行程快照                                                   |
| DELETE | `/trips/:id`                                                         | 本人           | 行程 id                 | 200：deleted（状态删除）                                        |
| GET    | `/admin/villages`                                                    | 管理员范围     | List                    | 200：乡村分页（兼容旧入口）                                     |
| PUT    | `/admin/villages/:id`                                                | 管理员范围     | LegacyVillage           | 200：更新结果（兼容旧入口）                                     |
| PUT    | `/admin/scenic-spots/:id`                                            | 管理员范围     | LegacyResource          | 200：更新结果                                                   |
| PUT    | `/admin/homestays/:id`                                               | 管理员范围     | LegacyResource          | 200：更新结果                                                   |
| PUT    | `/admin/foods/:id`                                                   | 管理员范围     | LegacyResource          | 200：更新结果                                                   |
| PUT    | `/admin/villages/:id/administrators`                                 | 系统管理员     | userId                  | 200：授权结果                                                   |
| DELETE | `/admin/villages/:id/administrators/:userId`                         | 系统管理员     | 两个路径 id             | 200：撤销授权结果                                               |
| PUT    | `/admin/users/:id/status`                                            | 系统管理员     | status                  | 200：账号状态结果                                               |
| POST   | `/admin/villages/:id/environment`                                    | 管理员范围     | EnvironmentInput        | 201：生态记录结果                                               |
| POST   | `/admin/villages/:id/environment/:rawId/recalculate`                 | 管理员范围     | Recalculate             | 201：追加重算结果                                               |
| POST   | `/admin/villages/:id/resource-evaluation`                            | 管理员范围     | ResourceEvaluation      | 201：recordedId/current                                         |
| GET    | `/admin/villages/:id/activities`                                     | 管理员范围     | id                      | 200：活动集合（含管理状态）                                     |
| POST   | `/admin/villages/:id/activities`                                     | 管理员范围     | Activity                | 201：活动保存结果                                               |
| PUT    | `/admin/villages/:id/activities/:activityId`                         | 管理员范围     | Activity                | 200：活动保存结果                                               |
| GET    | `/admin/villages/:id/reviews`                                        | 管理员范围     | TravelPage，可选 status | 200：评价管理分页                                               |
| PUT    | `/admin/villages/:id/reviews/:reviewId`                              | 管理员范围     | ReviewDecision          | 200：审核后的游客评价                                           |
| GET    | `/admin/management/data-quality`                                     | 管理员范围     | QualityQuery            | 200：items/total/page/pageSize/summary/筛选项                   |
| GET    | `/admin/management/statistics`                                       | 管理员范围     | 无                      | 200：授权范围统计                                               |
| GET    | `/admin/management/recommendation-rule`                              | 管理员         | 无                      | 200：version/weights（只读）                                    |
| GET    | `/admin/management/villages`                                         | 管理员范围     | AdminList               | 200：乡村分页                                                   |
| GET    | `/admin/management/villages/:id`                                     | 管理员范围     | id，EvalPage            | 200：乡村、资源、评价和管理员详情                               |
| POST   | `/admin/management/villages`                                         | 系统管理员     | VillageForm             | 201：id                                                         |
| PUT    | `/admin/management/villages/:id`                                     | 管理员范围     | VillageForm             | 200：id                                                         |
| POST   | `/admin/management/villages/:id/scenic-spots`                        | 管理员范围     | ResourceForm            | 201：id                                                         |
| POST   | `/admin/management/villages/:id/homestays`                           | 管理员范围     | ResourceForm            | 201：id                                                         |
| POST   | `/admin/management/villages/:id/foods`                               | 管理员范围     | ResourceForm            | 201：id                                                         |
| PUT    | `/admin/management/villages/:id/scenic-spots/:resourceId`            | 管理员范围     | ResourceForm            | 200：id                                                         |
| PUT    | `/admin/management/villages/:id/homestays/:resourceId`               | 管理员范围     | ResourceForm            | 200：id                                                         |
| PUT    | `/admin/management/villages/:id/foods/:resourceId`                   | 管理员范围     | ResourceForm            | 200：id                                                         |
| PUT    | `/admin/management/villages/:id/provenance`                          | 管理员范围     | SaveProvenance          | 200：版本及来源保存结果                                         |
| PUT    | `/admin/management/villages/:id/scenic-spots/:resourceId/provenance` | 管理员范围     | SaveProvenance          | 200：版本及来源保存结果                                         |
| PUT    | `/admin/management/villages/:id/homestays/:resourceId/provenance`    | 管理员范围     | SaveProvenance          | 200：版本及来源保存结果                                         |
| PUT    | `/admin/management/villages/:id/foods/:resourceId/provenance`        | 管理员范围     | SaveProvenance          | 200：版本及来源保存结果                                         |
| PUT    | `/admin/management/villages/:id/activities/:resourceId/provenance`   | 管理员范围     | SaveProvenance          | 200：版本及来源保存结果                                         |
| GET    | `/admin/management/villages/:id/source-reviews`                      | 管理员范围     | id                      | 200：canReview/villageId/targets                                |
| POST   | `/admin/management/villages/:id/source-reviews/:kind/:targetId`      | 系统管理员     | SourceReview            | 200：id/kind/status/event/replayed                              |
| GET    | `/admin/management/users`                                            | 系统管理员     | AdminList               | 200：用户分页                                                   |
| POST   | `/admin/management/users`                                            | 系统管理员     | Administrator           | 201：id                                                         |
| GET    | `/admin/management/audits`                                           | 系统管理员     | EvalPage                | 200：审计分页                                                   |

## 参数定义

除明确标注可选/default 外，对象所列字段必须提供。Zod 严格对象拒绝未知键；查询数值会按已有规则转换，JSON 业务数值必须为有限 number，不能传数字字符串、NaN 或 Infinity。

### 路径、分页与筛选

- 所有路径 id/rawId/resourceId/targetId/userId 为正整数，最大 2147483647。
- List：page 默认 1，1～10000；pageSize 默认 20，1～100；keyword 默认空，最长 100；tagId 可选正整数。
- AdminList：List 去掉 tagId，增加可选 status=active/disabled。
- EvalPage：page 默认 1，pageSize 默认 10、最大 50；用于生态历史、后台详情/审计。
- RecommendPage：page 默认 1，pageSize 默认 20、最大 50。
- TravelPage：page 默认 1，pageSize 默认 20、最大 100；用于游客评价/浏览记录/行程。后台游客评价另可传 pending/approved/rejected/withdrawn。
- QualityQuery：villageId 可选；kind=real/demo/all 默认 real；problemType=all/coordinates/images/provenance/environment-data/environment-score/resource-source；checkStatus=all/missing/pending-review/incomplete/verified/not-applicable；page 默认 1，pageSize 默认 10、最大 50。summary 真实/演示分组按授权范围计算，不是筛选后 items 条数的硬编码。

### 身份、个人资料和授权

- Login：`{mode:"demo",demoKey:"visitor-a"或"visitor-b"}`，仅开发显式开启；或 `{mode:"wechat",code:"平台临时代码"}`，code 1～256 个字母、数字、下划线或连字符。微信登录可能创建用户。
- AdminLogin：username 3～64 字符，password 1～72 字符。已有账号登录，不提供默认正式管理员明文密码。
- nickname：`{nickname:string}`，去空白后 1～50。
- VillageId：`{villageId:正整数}`；授权 body 为 `{userId:正整数}`；账号状态 body 为 `{status:"active"或"disabled"}`。
- Administrator：username 字母开头，总长 3～64，仅字母/数字/下划线/连字符；nickname 1～50；role= village_admin/system_admin；password 12～72 字符且 UTF-8 不超过 72 字节。必须由已登录系统管理员创建，不能引导未登录初始化首个账号。

### 偏好、推荐与对比

Preferences：
tagIds 最多 30、去重；budgetMin/budgetMax 可空，非空为 0～9999999.99、两位小数且下限不高于上限；budgetMode=strict/soft。
distanceLimitKm 可空，非空为正数至 20000、三位小数且需要 origin；origin 为 NULL 或有效 longitude/latitude。
weightMode=default/custom；focusWeights 的 tourism/environment/transport/accommodation/price 均为 0～5、三位小数，自定义时不能全零。

Recommendation：preferences 必填；sort 默认 recommended，可为 distance/environment/tourism/price；limit 默认 50、1～100。distance 排序需要 origin。匿名调用不保存历史，认证调用可能保存，不能通用缓存/合并此 POST。

Comparison：villageIds 2～3 个互不相同的正整数，preferences 必填；复用推荐结果，不修改权重。响应 items 保持输入选择及可用性信息。

### 乡村和旅游资源

VillageForm：name 1～100，subtitle≤200，address 1～300，introduction≤5000，cover 字符串，gallery 最多 12，longitude/latitude 成对 NULL 或合法坐标（最多七位小数），averageCost 为 NULL 或非负两位小数≤9999999.99，season/openingHours≤100，tagIds 最多 30，status=active/disabled。封面可空字符串，相册可空数组；图片须 HTTPS 或安全 /static/ 路径。表单没有 provenance 键，来源独立保存。

LegacyVillage：仅 name/subtitle/introduction/averageCost（可空）；LegacyResource：仅 name/description/price。兼容入口不能替代全量表单。

ResourceForm：name 1～100，description≤5000，price 非空非负两位小数≤9999999.99，unit 1～100，status=active/disabled。未知价格暂不建资源，不用 0 冒充。

Activity：title 1～100，description≤5000，startDate/endDate 为有效 YYYY-MM-DD 且开始不晚于结束，price 非空非负两位小数，unit 1～100，sourceType=demo/manual，status=active/disabled。

### 生态、原始指标与资源评分

EnvironmentInput：mode=raw 或 scores；共同要求 sourceType=demo/manual、source 1～300、recordDate 为有效且不晚于当前 UTC 日的 YYYY-MM-DD。

raw 模式 metrics 六项全部存在，每项 `{value:number|null,unit:固定单位,evidence?:Evidence}`。
pm25 单位 µg/m³，0～10000；其余 sewageTreatmentRate、soilOrganicMatter、forestCoverageRate、harmlessWasteTreatmentRate、agriculturalFilmRecoveryRate 单位 %，0～100。非空有限数，最多三位小数。NULL 不等于 0；超范围直接报错。

Evidence：publisher 1～100；sourceUrl≤500（无凭据 HTTP(S)）和 materialRef≤300 至少一项；statisticalYear（1900～当前年，可空）与 observationDate（有效过去/当日，可空）至少一项；spatialScope=village/town/county/other/unknown、areaName 1～300、villageId 正整数或 NULL、verificationStatus=pending/verified/rejected、verifiedOn 日期或 NULL。真实非空指标正式评分还要求村级范围和 ID/区域匹配、来源已核实、时间与 recordDate 一致；不能只满足 JSON 形状便宣称可评分。

scores 模式 scores 包含 air/water/soil/ecology/garbage/agriculture 全部六键，值 0～100 三位小数或 NULL。真实乡村非空直接评分不能绕过原始证据；全 NULL 只形成数据不足状态。demo 仅供演示乡村。

Recalculate：`{ruleVersion:"eco-project-raw-v1"}`；追加新评分，不覆盖历史。
ResourceEvaluation：共同 sourceType/source/recordDate + scores 八键 landscape/culture/activities/accommodation/dining/transport/facilities/visitorRating，均 0～100 三位小数、不可空。

### 来源保存与审核

SaveProvenance：`{version:64位小写十六进制,provenance:Provenance}`；version 取现有详情响应，不自行猜测。
Provenance：
kind=demo/real；sources 最多 5，每项 title 1～200、publisher 1～100、url≤500、materialRef≤200、collectedOn 有效不晚于当前 UTC 日。url 或材料编号至少一项，url 必须无凭据、查询参数或片段；含查询参数的官方来源可使用明确材料编号保存，不能伪造删参数后的页面。real 必须有来源。
其他必填键：verifiedOn 日期或 NULL、verificationNote≤1000、coordinateSystem=gcj02/wgs84/unknown、coordinateNote≤500、imageType=ai-illustration/field-photo/licensed/placeholder/unknown、imageCredit≤300、imageLicense≤500、priceNote≤500。实景/授权图片要求署名和许可。verifiedOn 非空须来源及核实说明，不等于审核已通过。

SourceReview：version、requestId（UUID）、decision=approved/rejected、comment 2～1000、evidenceConfirmed 布尔。approved 要确认原始证据且意见至少 10 字；缺少可靠证据不得批准。kind 路径为 village/scenic-spots/homestays/foods/activities；village 目标 ID 即乡村 ID。
返回状态 pending/approved/rejected 和追加历史；同请求幂等、旧版本/冲突/历史超限可 409。不能在保存来源 body 中传审核历史或审核人。

### 游客评价与行程

Review：rating 整数 1～5，content 去空白 5～1000。ReviewDecision：status=approved/rejected、version=现有记录 64 位版本。
Trip：startDate 从当前 UTC 日到未来 365 天，days 1～7，peopleCount 1～20，totalBudget 正数两位小数≤9999999.99、preferences 完整。预览和保存不允许用未知费用冒充免费；保存重新计算，不直接信任客户端 plan。

## 响应 DTO 与缺失语义

- User：公开用户身份/角色/状态，不含密码哈希、openid、session_key 或密钥。
- Village：id/name/address/introduction/cover/gallery、longitude/latitude/averageCost、标签、资源与来源字段等；NULL 坐标/费用原样返回。不存在分开的 province/city/district/town 表单键，行政区划当前保存在 address。
- EnvironmentScore：scores 六维可空、totalScore/level 可空，status=complete/insufficient-data；另有 id/rawDataId/inputMode/details/missingItems/sourceType/source/recordDate/updatedAt/ruleVersion，以及现有 metricEvidence、levelExplanation。缺失记录返回不足状态而非虚构评分。
- 推荐：items 的总分/维度得分/有效权重/贡献/理由与 meta 规则信息由后端决定；推荐分不同于生态总分，不把缺失维度补零。真实村过滤演示评分。
- 对比：items 中 available/village/recommendation/resourceScorePending/notice 等区分局部缺失；不因一项无生态数据判整个响应失败。
- 后台来源详情 targets 含 id/kind/label/version/status/source/content/history；来源审核返回 id/kind/status/event/replayed。
- 列表分页按对应接口返回 items/total/page/pageSize；资源小列表为 items，不能假设所有接口都接受分页。
- 业务路由 Cache-Control: no-store。当前没有图片上传/对象存储接口、在线发布规则接口，也没有通用 logout 服务端路由；前端退出清理本地身份。不要调用假设存在的接口。

## 可离线校验的请求示例

下列是**文档示例，不是已执行请求或真实资料**；不应向业务库发送示例乡村或生态记录。示例中的日期仅表示格式，实际使用须按来源和当天 UTC 校验。示例使用 NULL，不构造真实监测值。

### 示例 Preferences

```json
{
  "tagIds": [],
  "budgetMin": null,
  "budgetMax": null,
  "budgetMode": "soft",
  "distanceLimitKm": null,
  "origin": null,
  "weightMode": "default",
  "focusWeights": {
    "tourism": 1,
    "environment": 1,
    "transport": 1,
    "accommodation": 1,
    "price": 1
  }
}
```

### 示例 Recommendation

```json
{
  "preferences": {
    "tagIds": [],
    "budgetMin": null,
    "budgetMax": null,
    "budgetMode": "soft",
    "distanceLimitKm": null,
    "origin": null,
    "weightMode": "default",
    "focusWeights": {
      "tourism": 1,
      "environment": 1,
      "transport": 1,
      "accommodation": 1,
      "price": 1
    }
  },
  "sort": "recommended",
  "limit": 20
}
```

### 示例 Comparison

```json
{
  "villageIds": [11, 12],
  "preferences": {
    "tagIds": [],
    "budgetMin": null,
    "budgetMax": null,
    "budgetMode": "soft",
    "distanceLimitKm": null,
    "origin": null,
    "weightMode": "default",
    "focusWeights": {
      "tourism": 1,
      "environment": 1,
      "transport": 1,
      "accommodation": 1,
      "price": 1
    }
  }
}
```

### 示例 VillageForm

```json
{
  "name": "待录入资料示例",
  "subtitle": "",
  "address": "经核实的完整行政区划",
  "introduction": "",
  "cover": "",
  "gallery": [],
  "longitude": null,
  "latitude": null,
  "averageCost": null,
  "season": "",
  "openingHours": "",
  "tagIds": [],
  "status": "active"
}
```

### 示例 EnvironmentInput

```json
{
  "mode": "raw",
  "sourceType": "manual",
  "source": "尚无可靠指标，不生成评分",
  "recordDate": "2026-10-16",
  "metrics": {
    "pm25": {
      "value": null,
      "unit": "µg/m³"
    },
    "sewageTreatmentRate": {
      "value": null,
      "unit": "%"
    },
    "soilOrganicMatter": {
      "value": null,
      "unit": "%"
    },
    "forestCoverageRate": {
      "value": null,
      "unit": "%"
    },
    "harmlessWasteTreatmentRate": {
      "value": null,
      "unit": "%"
    },
    "agriculturalFilmRecoveryRate": {
      "value": null,
      "unit": "%"
    }
  }
}
```

## 安全查询示例

```powershell
Invoke-RestMethod -Uri 'http://127.0.0.1:3000/api/ready' -TimeoutSec 10
Invoke-RestMethod -Uri 'http://127.0.0.1:3000/api/villages?page=1&pageSize=10' -TimeoutSec 10
Invoke-RestMethod -Uri 'http://127.0.0.1:3000/api/villages/11/environment' -TimeoutSec 10
```

这些是供人工执行的只读示例，10B 没有执行；带认证写接口、微信登录新用户和认证推荐不得当作无副作用探测。

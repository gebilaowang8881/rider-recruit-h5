# 骑手招聘 Agent 化信息收集平台 · 任务 2/5：求职者端 H5

> ClawHunt #1807 投标演示成果。**只使用虚构测试数据**，不含任何真实个人信息或客户名称。

## 一条命令启动

```bash
npm install
npm start
```

打开 http://127.0.0.1:5173/?source_channel=poster_qr

`npm start` 会同时拉起：

- H5 开发服务 `http://127.0.0.1:5173`（Vite）
- Mock 服务 `http://127.0.0.1:8787`（零依赖 Node http，对齐「共用接口契约 v1」）

## 一条命令跑 E2E

```bash
npm run test:e2e
```

预期：**6 passed**。使用本机已装的 Microsoft Edge（`channel: 'msedge'`），无需下载浏览器内核；
已装 Chrome 可把 `playwright.config.ts` 的 channel 改为 `'chrome'`。

验证记录与截图见 [`VERIFICATION.md`](./VERIFICATION.md) 与 `screenshots/`。

## 走查路径（验收标准 1）

`渠道入口 → 同意 → 7 项报名 → 政策问答 → 选站点 → 预约 → 结果页`

| 步骤 | 路径 | 说明 |
|---|---|---|
| 渠道入口 | `/` 或 `/?source_channel=xxx` | 记录来源渠道，进入前可见 AI 标识 |
| 告知同意 | 步骤 2 | 一屏讲清收集/不收集/用途/保存期限/权利；未勾选无法继续；不同意有电话出口 |
| 7 项报名 | 步骤 3 | 姓名、手机号、意向城市、意向站点、可入职日期、是否自备电动车、期望班次 |
| 政策问答 | 任意步 → 先问政策 | 每条回答带出处（文档+章节+更新日期）；查不到则转人工 |
| 选站点 | 步骤 4 | 名额缺口为 0 的站点置灰不可选 |
| 预约到站 | 步骤 5 | 选时段提交，返回排队号 |
| 结果页 | 步骤 6 | 排队号、站点、时段 |

## 验收标准对照

| 编号 | 验收要求 | 实现位置 |
|---|---|---|
| 0 | 可运行成果（源码仓库 + 启动说明） | 本仓库 + 本 README「一条命令启动」 |
| 1 | 一条命令启动 H5 + mock，可走完七段流程 | `npm start` → `scripts/dev.mjs` 同时拉起 Vite 与 `mock/server.mjs` |
| 2 | 不勾选同意无法开始；拒绝出口可用；同意版本与时间按契约回传 | `src/App.tsx` consent 步骤；`POST /api/consent` 回传 `consent_version` + `consented_at` |
| 3 | AI 身份标识每一屏可见 | `.aibar` 常驻（`data-testid="ai-badge"`），含「转人工」入口；用例 3 逐屏断言 |
| 4 | 个人信息自助四项可用；撤回授权后清空本地缓存与会话 | `我的信息`：查看 / 更正 / 导出 / 删除并撤回授权；`revokeAll()` 清除 `localStorage` 状态与会话 ID |
| 5 | 375/390/414 宽度无错位；系统字体 150% 不溢出（附截图） | 用例 4 三种宽度 + `html{font-size:24px}` 断言无横向溢出，截图落 `test-results/` |
| 6 | 断网 10 秒后恢复，会话与进度不丢失 | 状态整体持久化到 `localStorage`；用例 5 真断网 10 秒后校验进度与字段 |
| 7 | 关键流程有 E2E 测试，一条命令全绿，附验证记录 | Playwright 6 个用例，`npm run test:e2e`；记录见 `VERIFICATION.md` |
| 5（截图） | 三宽度与 150% 字体截图 | `screenshots/width-375.png`、`width-390.png`、`width-414.png`、`font-150.png` |

## 目录结构

```
clawhunt-1807/
├── index.html
├── package.json
├── vite.config.ts          # /api 代理到 mock:8787
├── playwright.config.ts    # 使用本机 Edge，390x844
├── scripts/dev.mjs         # 一条命令同时起 mock + H5（端口占用自动复用）
├── mock/server.mjs         # 契约 v1 的 mock 实现（零依赖）
├── src/
│   ├── main.tsx
│   ├── App.tsx             # 状态机：8 个步骤
│   └── styles.css          # 流式布局，无固定宽度
├── tests/e2e.spec.ts       # 6 个 E2E 用例
├── screenshots/            # 验收截图（375/390/414 + 150% 字体）
├── VERIFICATION.md         # 验证记录（用例与验收标准逐条对应）
└── README.md
```

## 与「共用接口契约 v1」的对接点

Mock 服务已实现，真实后端替换时按同一路径对接：

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/contract` | 返回契约版本、同意版本号、7 个字段及其「是否可送模型」分级 |
| POST | `/api/consent` | 回传 `consent_version`、`consented_at`、`source_channel`；`declined:true` 记录拒绝并返回电话出口 |
| POST | `/api/profile` | 部分字段增量保存；未同意时返回 409 |
| GET | `/api/me` / `PATCH` / `DELETE` | 查看 / 更正 / 删除并撤回授权 |
| GET | `/api/export` | 导出个人数据 JSON |
| GET | `/api/policy/topics`、`/api/policy/answer?topic=` | 政策问答，必须返回 `source`（文档+章节+更新日期）；无出处则 `handoff:true` |
| GET | `/api/sites` | 站点与名额缺口 |
| POST | `/api/appointment` | 预约，返回排队号 |
| POST | `/api/transfer` | 转人工，返回工单号 |

> 接口桩：`vite.config.ts` 中 `/api` 已代理到 mock；接真实后端只需改 `proxy.target`，前端无需改动。

## 个人信息处理

- 字段分级：`name`、`phone` 标记为**不送模型**（`toModel:false`），其余 5 项可送模型；UI 在每个已填气泡上标注。
- 最小必要：只收集报名所需 7 项，不采集通讯录、相册、实时轨迹、身份证、银行卡。
- 撤回授权：`POST` 删除后前端清空 `localStorage` 状态与 `X-Session`，回到首屏。
- 无第三方境外 SDK、无外链字体、无 CDN 依赖。

## 已知边界

- 语音输入使用浏览器 `SpeechRecognition`；不支持的环境自动回退文字输入并提示（验收标准要求「失败时回退文字」）。
- Mock 数据仅存在于进程内存，重启即清空，便于反复演示。

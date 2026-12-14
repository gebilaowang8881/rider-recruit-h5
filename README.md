# 骑手招聘 Agent 化信息收集平台 · 任务 2/5：求职者端 H5

> ClawHunt #1807 投标成果。**只使用虚构测试数据**，不含任何真实个人信息或客户名称。

## 一条命令启动

### 方式 A：Docker（干净机器通用）

```bash
docker compose up
```

打开 http://127.0.0.1:5173/?source_channel=poster_qr

> 说明：`Dockerfile` 与 `docker-compose.yml` 已随仓库提供（mock 服务 + H5 静态构建 + 健康检查 + 依赖顺序）。
> **本机未安装 Docker，该路径未经本地实测**；已实测的是下面的方式 B。若 compose 启动异常，可用方式 B 等价验证。

### 方式 B：Node（已实测）

```bash
npm ci
npm start
```

`npm start` 同时拉起：

- H5 服务 `http://127.0.0.1:5173`（Vite，dev/preview 均带 `/api` 代理）
- Mock 服务 `http://127.0.0.1:8787`（零依赖 Node http，实现「共用接口契约 v1」）

## 测试：两条命令，全部可复跑

```bash
npm run test:contract   # 契约测试 26 项（对齐「共用接口契约 v1」）
npm run test:e2e        # Playwright E2E 6 项
npm test                # 两者依次执行
```

实测结果：**契约 26 passed / 0 failed**，**E2E 6 passed (24.2s)**。
记录见 [`VERIFICATION.md`](./VERIFICATION.md)，截图见 `screenshots/`。

E2E 使用本机已装的 Microsoft Edge（`channel: 'msedge'`），无需下载浏览器内核；已装 Chrome 可改为 `'chrome'`。

## 走查路径（验收标准 1）

`渠道入口 → 同意 → 7 项报名 → 政策问答 → 选站点 → 预约 → 结果页`

| 步骤 | 说明 |
|---|---|
| 渠道入口 | `/?source_channel=xxx` 读取来源渠道；每屏常驻 AI 标识与「转人工」 |
| 告知同意 | 一屏讲清收集/不收集/用途/保存期限/权利；**未勾选无法继续**；不同意有电话出口；版本号+时间+渠道回传 |
| 7 项报名 | 姓名、手机号、意向城市、意向站点、可入职时间、是否自备电动车、期望工作类型；每项标注「可送模型 / 不送模型」 |
| 政策问答 | 回答带出处（文档+章节+更新日期）与免责声明；查不到自动转人工 |
| 选站点 | 站点卡含距离、在招人数、可约时段；满额站点置灰不可约，接口层也返回 409 `quota_full` |
| 预约到站 | 按站点可选时段；提交得到排队号 |
| 结果页 | 排队号、站点、时段、到站须知、站长虚拟号拨打、改约 / 取消预约 |

## 验收标准对照

| 编号 | 验收要求 | 实现与证据 |
|---|---|---|
| 0 | 投标与交付都带可运行成果（源码仓库 + 启动说明） | 本仓库 + 本 README；`npm start` 已实测；`docker compose up` 配置已提供 |
| 1 | 一条命令启动 H5 + mock，可走完七段流程 | `npm start`（`scripts/dev.mjs`，端口占用自动复用）；E2E 用例 1 |
| 2 | 未勾选同意无法开始；拒绝出口可用；同意版本与时间按契约提交 | 用例 2；契约测试「未同意写信息 409」「同意回传版本/渠道/时间」 |
| 3 | AI 身份标识每一屏可见 | `.aibar` 常驻（`data-testid="ai-badge"`）+ 转人工；用例 3 逐屏断言 |
| 4 | 个人信息自助四项可用；撤回授权清空本地缓存与会话 | 查看 / 更正（`PATCH /me`）/ 下载信息副本 / 撤回授权并删除 + 联系人工；用例 6、契约测试 |
| 5 | 375/390/414 无错位；字体 150% 不溢出（附截图） | 用例 4 断言无横向溢出；`screenshots/width-375.png`、`width-390.png`、`width-414.png`、`font-150.png` |
| 6 | 断网 10 秒后恢复，会话与进度不丢失 | localStorage 全量持久化；用例 5 真断网 10 秒后校验进度与字段 |
| 7 | 关键流程 E2E，一条命令全绿，附验证记录 | `npm run test:e2e` 6 passed；`VERIFICATION.md` |
| 附加 | OpenAPI 文档与契约测试（契约硬要求） | `GET /api/v1/openapi.json`；`npm run test:contract` 26 项 |

## 目录结构

```
clawhunt-1807/
├── Dockerfile              # 构建 + vite preview
├── docker-compose.yml      # mock + h5（健康检查、依赖顺序）
├── index.html
├── package.json
├── vite.config.ts          # /api 代理，dev 与 preview 均生效，target 可用 VITE_API_TARGET 覆盖
├── playwright.config.ts    # 本机 Edge，390x844
├── scripts/
│   ├── dev.mjs             # 一条命令同时起 mock + H5（端口占用自动复用）
│   └── contract-test.mjs   # 契约测试（0 依赖，26 项断言）
├── mock/server.mjs         # 契约 v1 mock（零依赖）
├── src/
│   ├── main.tsx
│   ├── App.tsx             # 状态机：8 个步骤
│   └── styles.css          # 流式布局，无固定宽度
├── tests/e2e.spec.ts       # 6 个 E2E 用例
├── screenshots/            # 验收截图
└── VERIFICATION.md         # 验证记录
```

## 与「共用接口契约 v1」的对接

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/openapi.json` | OpenAPI 3.0 文档 |
| GET | `/api/v1/contract` | 契约元数据：版本、同意版本、7 字段及「是否可送模型」 |
| POST | `/api/v1/sessions` | 任务1：创建会话令牌 |
| POST | `/api/v1/consent` | 任务5：提交同意（版本/时间/渠道）或拒绝 |
| POST | `/api/v1/profile` | 增量保存；未同意返回 409 `consent_required` |
| GET/PATCH/DELETE | `/api/v1/me` | 查看 / 更正 / 撤回授权并删除 |
| GET | `/api/v1/export` | 下载信息副本 |
| GET | `/api/v1/policy/topics`、`/api/v1/policy/answer` | 政策问答，强制返回 `source` 与 `disclaimer` |
| GET | `/api/v1/stations` | 站点：距离、在招人数、可约时段 |
| POST | `/api/v1/bookings`、`/api/v1/bookings/cancel` | 预约 / 取消（改约） |
| POST | `/api/v1/transfer` | 联系人工 |

- 字段名对齐契约 `candidate`：`name_token`、`phone_token`、`area_text`、`station_id`、`start_text`、`has_ebike`、`job_type`。
- 错误体统一 `{ code, message }`。
- 求职者端用 `X-Session` 会话令牌，不依赖员工端 JWT。
- 上游接口（任务 1 会话 / 任务 3 预约 / 任务 5 同意与权利）全部以本地 mock 起，符合「按契约自己写 mock，不要等别人」。

## 个人信息处理

- `name_token`、`phone_token` 标记 `toModel: false`，UI 每个已填气泡标注；其余 5 项可送模型。
- 最小必要：只收集报名所需 7 项；不采集通讯录、相册、实时轨迹、身份证、银行卡。
- 撤回授权：`DELETE /api/v1/me` 后前端清空 `localStorage` 状态与 `X-Session`，回到首屏。
- 无第三方境外 SDK、无外链字体、无 CDN 依赖。

## 已知边界与未做项

- **Docker 路径未在本机实测**（环境无 Docker）；`npm start` 路径已实测通过。
- 语音输入使用浏览器 `SpeechRecognition`，不支持时自动回退文字输入并提示。
- **Taro 同源出微信小程序为加分项，本版未实现**，H5 已按要求交付。
- 首屏 4G ≤2 秒：构建产物 gzip 后 JS 约 52 KB、CSS 约 1.5 KB，未做实测网络计时。
- Mock 数据仅存在于进程内存，重启即清空，便于反复演示。

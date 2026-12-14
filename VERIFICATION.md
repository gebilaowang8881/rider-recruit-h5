# 验证记录

环境：Windows / Node v22.23.4 / npm 10.9.9 / Playwright 1.49+ / 本机 Microsoft Edge（`channel: 'msedge'`，无需下载内核）

## 一、契约测试（对齐「共用接口契约 v1」）

命令：`npm run test:contract`（`node scripts/contract-test.mjs`）

结果：**26 passed, 0 failed**

```
  ok    OpenAPI 文档可获取  — status=200
  ok    OpenAPI 覆盖关键路径  — 12 个路径
  ok    契约字段数 = 7  — 实际 7
  ok    契约含同意版本号  — consent-2026-12-01
  ok    姓名与手机号标记为不送模型  — name_token,phone_token
  ok    字段名符合 candidate 契约  — name_token,phone_token,area_text,station_id,start_text,has_ebike,job_type
  ok    未同意写信息返回 409  — status=409
  ok    错误体符合 {code,message}  — {"code":"consent_required","message":"需先提交有效同意"}
  ok    同意缺 consent_version 返回 400  — status=400
  ok    同意接口回传版本  — {"version":"consent-2026-12-01","consented_at":"...","source_channel":"contract_test","declined":false}
  ok    同意接口回传渠道与时间
  ok    同意后写信息成功  — status=200
  ok    进度计数 = 7/7  — 7/7
  ok    政策回答带出处  — {"doc":"骑手薪酬说明 v3","section":"2.1 计价方式","updated":"2026-11-20"}
  ok    政策回答带免责声明
  ok    查不到政策转人工
  ok    导出信息副本  — status=200
  ok    更正个人信息
  ok    撤回授权并删除
  ok    删除后信息已清空
  ok    站点含距离/在招人数/可约时段  — 3 个站点
  ok    满额站点预约返回 409  — status=409 code=quota_full
  ok    可约站点预约成功  — {"queue":"A07"}
  ok    预约返回到站须知
  ok    取消预约
  ok    联系人工返回工单号  — H897339
------------------------------------------------------------------------
26 passed, 0 failed
```

## 二、E2E 测试（Playwright）

命令：`npm run test:e2e`

结果：**6 passed (24.2s)**

```
Running 6 tests using 1 worker

  ok 1 [mobile-edge] › tests\e2e.spec.ts:44:1 › 1. 完整流程：入口 → 同意 → 7 项报名 → 政策问答 → 选站点 → 预约 → 结果 (3.2s)
  ok 2 [mobile-edge] › tests\e2e.spec.ts:70:1 › 2. 未勾选同意无法开始；拒绝同意的出口可用 (795ms)
  ok 3 [mobile-edge] › tests\e2e.spec.ts:85:1 › 3. AI 身份标识在每一屏都可见 (1.4s)
  ok 4 [mobile-edge] › tests\e2e.spec.ts:128:1 › 4. 三种宽度（375/390/414）无错位，150% 字体不溢出 (2.4s)
  ok 5 [mobile-edge] › tests\e2e.spec.ts:152:1 › 5. 断网 10 秒后恢复，会话与进度不丢失 (12.5s)
  ok 6 [mobile-edge] › tests\e2e.spec.ts:180:1 › 6. 个人信息自助：查看、更正、导出、撤回授权后清空本地缓存 (1.5s)

  6 passed (24.2s)
```

### 用例与验收标准对应

| 用例 | 验收标准 | 断言要点 |
|---|---|---|
| 1 | 1 | 七段流程走通；政策回答带「出处」；查不到出现「已转人工」；提交预约产出排队号 |
| 2 | 2 | 未勾选时「同意并继续」disabled；「不同意」出现电话出口且仍 disabled；本地状态记 `"declined":true` |
| 3 | 3 | 同意页/报名页/政策页/我的信息/选站点/预约/结果页逐屏断言 AI 标识 |
| 4 | 5 | 375/390/414 三宽度 `scrollWidth - clientWidth <= 1`；`html{font-size:24px}` 同样不溢出 |
| 5 | 6 | 断网期间仍可填写并本地保存；离线提示出现；10 秒后恢复进度 3/7，数据仍在 localStorage |
| 6 | 4 | 查看→更正→下载副本→撤回授权并删除；撤回后状态不含原值、会话 ID 清除、回到第 1 步 |

## 三、截图（验收标准 5「附截图」）

| 文件 | 说明 |
|---|---|
| `screenshots/width-375.png` | 375px 全页，无横向溢出 |
| `screenshots/width-390.png` | 390px 全页，无横向溢出 |
| `screenshots/width-414.png` | 414px 全页，无横向溢出 |
| `screenshots/font-150.png` | 系统字体 150%（`html{font-size:24px}`）全页，无横向溢出 |

由用例 4 运行时生成（原始输出在 `test-results/`），已归档至 `screenshots/`。

## 四、复跑方式

```bash
npm ci
npm start                 # 终端A：起 mock(:8787) + H5(:5173)
npm run test:contract     # 终端B
npm run test:e2e          # 终端B
```

## 五、未实测项（如实说明）

| 项 | 状态 | 原因 |
|---|---|---|
| `docker compose up` | **未实测** | 本机未安装 Docker；`Dockerfile`/`docker-compose.yml` 已提供，`npm start` 为等价已验证路径 |
| 4G 首屏 ≤2 秒 | 未实测计时 | 仅有构建体积数据（JS gzip ≈52 KB、CSS gzip ≈1.5 KB） |
| Taro 同源小程序 | 未实现 | 属加分项，本版交付 H5 |
| iOS 真机 | 未实测 | 仅在桌面 Chromium 内核（Edge）以移动视口验证 |

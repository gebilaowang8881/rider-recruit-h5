# 验证记录（验收标准 7）

执行环境：Windows / Node v22.23.4 / Playwright 1.49+ / 本机 Microsoft Edge（channel `msedge`，无需下载浏览器内核）

命令：`npm run test:e2e`

结果：**6 passed (23.9s)**

```
Running 6 tests using 1 worker

  ok 1 [mobile-edge] › tests\e2e.spec.ts:44:1 › 1. 完整流程：入口 → 同意 → 7 项报名 → 政策问答 → 选站点 → 预约 → 结果 (3.1s)
  ok 2 [mobile-edge] › tests\e2e.spec.ts:70:1 › 2. 未勾选同意无法开始；拒绝同意的出口可用 (772ms)
  ok 3 [mobile-edge] › tests\e2e.spec.ts:85:1 › 3. AI 身份标识在每一屏都可见 (1.4s)
  ok 4 [mobile-edge] › tests\e2e.spec.ts:128:1 › 4. 三种宽度（375/390/414）无错位，150% 字体不溢出 (2.3s)
  ok 5 [mobile-edge] › tests\e2e.spec.ts:152:1 › 5. 断网 10 秒后恢复，会话与进度不丢失 (12.5s)
  ok 6 [mobile-edge] › tests\e2e.spec.ts:180:1 › 6. 个人信息自助：查看、更正、导出、撤回授权后清空本地缓存 (1.4s)

  6 passed (24.6s)
```

## 用例与验收标准对应

| 用例 | 覆盖验收标准 | 断言要点 |
|---|---|---|
| 1 | 1 | 七段流程全走通；政策回答带「出处」；查不到的政策出现「已转人工」；提交预约产出排队号 |
| 2 | 2 | 未勾选时「同意并继续」为 disabled；点「不同意」出现电话出口且仍 disabled；本地状态记 `"declined":true` |
| 3 | 3 | 同意页/报名页/政策页/我的信息/选站点/预约/结果页逐屏断言 AI 标识文案 |
| 4 | 5 | 375、390、414 三宽度 `scrollWidth - clientWidth <= 1`；`html{font-size:24px}`（150%）同样不溢出 |
| 5 | 6 | 断网期间仍可填写并本地保存；离线提示出现；10 秒后恢复，进度仍为 3/7，姓名/手机号/城市均在 localStorage |
| 6 | 4 | 查看→更正→导出（JSON 含新值）→删除并撤回授权；撤回后状态不含原值、会话 ID 被清除、回到第 1 步 |

## 截图（验收标准 5 要求「附截图」）

| 文件 | 说明 |
|---|---|
| `screenshots/width-375.png` | 375px 宽度全页截图，无横向溢出 |
| `screenshots/width-390.png` | 390px 宽度全页截图，无横向溢出 |
| `screenshots/width-414.png` | 414px 宽度全页截图，无横向溢出 |
| `screenshots/font-150.png` | 系统字体 150%（`html{font-size:24px}`）全页截图，无横向溢出 |

截图为用例 4 实际运行时由 Playwright 生成，路径 `test-results/`，已归档至 `screenshots/`。

## 复现步骤

```bash
npm install
npm run test:e2e
```

> 首次运行若提示找不到浏览器，把 `playwright.config.ts` 的 `channel: 'msedge'` 改为 `'chrome'`（已装 Chrome），
> 或执行 `npx playwright install chromium` 使用自带内核。

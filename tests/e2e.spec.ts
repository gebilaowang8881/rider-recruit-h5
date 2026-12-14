import { test, expect, type Page } from '@playwright/test';

const FIELDS = [
  { key: 'name', value: '张三' },
  { key: 'phone', value: '13800000000' },
  { key: 'city', value: '测试市' },
  { key: 'site', value: '测试站·中心站' },
  { key: 'available_date', value: '2026-12-20' },
  { key: 'has_ebike', value: '是' },
  { key: 'shift', value: '早班' }
];

async function gotoFresh(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/?source_channel=poster_qr');
  await expect(page.getByTestId('ai-badge')).toBeVisible();
}

async function acceptConsent(page: Page) {
  await page.getByTestId('start-btn').click();
  await expect(page.getByTestId('consent-checkbox')).toBeVisible();
  await page.getByTestId('consent-checkbox').check();
  await page.getByTestId('consent-accept').click();
  await expect(page.getByTestId('progress-text')).toBeVisible();
}

async function fillAll(page: Page) {
  for (const f of FIELDS) {
    if (f.key === 'site') {
      const chip = page.getByTestId('chip-site').filter({ hasText: f.value });
      await chip.first().click();
    } else if (f.key === 'city' || f.key === 'has_ebike' || f.key === 'shift') {
      const chip = page.getByTestId('chip-' + f.key).filter({ hasText: f.value });
      await chip.first().click();
    } else {
      await page.getByTestId('chat-input').fill(f.value);
      await page.getByTestId('chat-submit').click();
    }
    await page.waitForTimeout(150);
  }
}

test('1. 完整流程：入口 → 同意 → 7 项报名 → 政策问答 → 选站点 → 预约 → 结果', async ({ page }) => {
  await gotoFresh(page);
  await expect(page.getByTestId('step-title')).toContainText('第 1 步');

  await acceptConsent(page);
  await fillAll(page);
  await expect(page.getByTestId('progress-text')).toContainText('7/7');

  await page.getByTestId('to-policy').click();
  await page.getByTestId('policy-earnings').click();
  await expect(page.getByTestId('policy-answer')).toBeVisible();
  await expect(page.getByTestId('policy-source')).toContainText('出处');

  await page.getByTestId('policy-unknown').click();
  await expect(page.getByTestId('policy-source')).toContainText('已转人工');

  await page.getByText('返回继续填写').click();
  await page.getByTestId('to-site').click();
  await page.getByTestId('site-S-01').click();
  await page.getByTestId('to-appointment').click();
  await page.getByTestId('submit-appointment').click();

  await expect(page.getByTestId('queue-no')).toBeVisible();
  await expect(page.getByTestId('queue-no')).not.toBeEmpty();
});

test('2. 未勾选同意无法开始；拒绝同意的出口可用', async ({ page }) => {
  await gotoFresh(page);
  await page.getByTestId('start-btn').click();

  await expect(page.getByTestId('consent-accept')).toBeDisabled();

  await page.getByTestId('consent-decline').click();
  await expect(page.getByTestId('decline-exit')).toBeVisible();
  await expect(page.getByTestId('decline-exit')).toContainText('未收集任何信息');
  await expect(page.getByTestId('consent-accept')).toBeDisabled();

  const saved = await page.evaluate(() => localStorage.getItem('rr_1807_state_v1'));
  expect(saved).toContain('"declined":true');
});

test('3. AI 身份标识在每一屏都可见', async ({ page }) => {
  await gotoFresh(page);
  await expect(page.getByTestId('ai-badge')).toContainText('本服务由 AI 提供');

  const assertBadge = async () => {
    await expect(page.getByTestId('ai-badge')).toBeVisible();
    await expect(page.getByTestId('ai-badge')).toContainText('本服务由 AI 提供');
  };

  await page.getByTestId('start-btn').click();
  await assertBadge(); // 同意页

  await page.getByTestId('consent-checkbox').check();
  await page.getByTestId('consent-accept').click();
  await assertBadge(); // 报名页

  await page.getByTestId('to-policy').click();
  await assertBadge(); // 政策问答
  await page.getByText('返回继续填写').click();

  await page.getByTestId('to-profile').click();
  await assertBadge(); // 我的信息
  await page.getByText('返回').click();

  // 填够 3 项后解锁「去选站点」
  await page.getByTestId('chat-input').fill('张三');
  await page.getByTestId('chat-submit').click();
  await page.getByTestId('chat-input').fill('13800000000');
  await page.getByTestId('chat-submit').click();
  await page.getByTestId('chip-city').filter({ hasText: '测试市' }).first().click();

  await page.getByTestId('to-site').click();
  await assertBadge(); // 选站点

  await page.getByTestId('site-S-01').click();
  await page.getByTestId('to-appointment').click();
  await assertBadge(); // 预约

  await page.getByTestId('submit-appointment').click();
  await expect(page.getByTestId('queue-no')).toBeVisible();
  await assertBadge(); // 结果页
});

test('4. 三种宽度（375/390/414）无错位，150% 字体不溢出', async ({ page }) => {
  await gotoFresh(page);
  await acceptConsent(page);

  for (const w of [375, 390, 414]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow, `${w}px 出现横向溢出`).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `test-results/width-${w}.png`, fullPage: true });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.addStyleTag({ content: 'html{font-size:24px !important;}' });
  await page.waitForTimeout(250);
  const overflow150 = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow150, '150% 字体出现横向溢出').toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'test-results/font-150.png', fullPage: true });
});

test('5. 断网 10 秒后恢复，会话与进度不丢失', async ({ page, context }) => {
  await gotoFresh(page);
  await acceptConsent(page);

  await page.getByTestId('chat-input').fill('张三');
  await page.getByTestId('chat-submit').click();
  await page.getByTestId('chat-input').fill('13800000000');
  await page.getByTestId('chat-submit').click();
  await expect(page.getByTestId('progress-text')).toContainText('2/7');

  await context.setOffline(true);
  // 断网期间仍然继续填写：状态本地保存，接口请求失败触发离线提示
  await page.getByTestId('chip-city').filter({ hasText: '测试市' }).first().click();
  await expect(page.getByTestId('offline-bar')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('progress-text')).toContainText('3/7');

  await page.waitForTimeout(10_000);

  await context.setOffline(false);
  await page.waitForTimeout(1_500);

  await expect(page.getByTestId('progress-text')).toContainText('3/7');
  const persisted = await page.evaluate(() => localStorage.getItem('rr_1807_state_v1'));
  expect(persisted).toContain('张三');
  expect(persisted).toContain('13800000000');
  expect(persisted).toContain('测试市');
});

test('6. 个人信息自助：查看、更正、导出、撤回授权后清空本地缓存', async ({ page }) => {
  await gotoFresh(page);
  await acceptConsent(page);
  await page.getByTestId('chat-input').fill('李四');
  await page.getByTestId('chat-submit').click();

  await page.getByTestId('to-profile').click();
  await expect(page.getByTestId('view-name')).toContainText('李四');

  await page.getByTestId('correct-name').click();
  await page.getByTestId('edit-name').fill('李四改');
  await page.getByTestId('edit-name').blur();
  await expect(page.getByTestId('view-name')).toContainText('李四改');

  await page.getByTestId('export-btn').click();
  await expect(page.getByTestId('export-preview')).toContainText('李四改');

  await page.getByTestId('revoke-btn').click();
  await expect(page.getByTestId('step-title')).toContainText('第 1 步');

  const after = await page.evaluate(() => ({
    state: localStorage.getItem('rr_1807_state_v1'),
    sid: localStorage.getItem('rr_1807_sid')
  }));
  expect(after.state || '').not.toContain('李四改');
  expect(after.sid).toBeNull();
});

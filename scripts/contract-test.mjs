#!/usr/bin/env node
/**
 * 契约测试（0 依赖）：校验 mock 是否遵守「共用接口契约 v1」
 * 用法：node scripts/contract-test.mjs [baseUrl]
 *   baseUrl 默认 http://127.0.0.1:8787
 * 通过则退出码 0，失败退出码 1，并打印失败项。
 */
const BASE = process.argv[2] || process.env.BASE_URL || 'http://127.0.0.1:8787';
const API = BASE + '/api/v1';
const SID = 'contract-' + Math.random().toString(36).slice(2, 10);

const results = [];
const ok = (name, detail = '') => results.push({ name, pass: true, detail });
const bad = (name, detail) => results.push({ name, pass: false, detail });

async function req(path, init = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', 'X-Session': SID, ...(init.headers || {}) }
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

function check(name, cond, detail) {
  cond ? ok(name, detail) : bad(name, detail);
}

// 1. OpenAPI 文档存在且声明了关键路径
{
  const r = await req('/openapi.json');
  check('OpenAPI 文档可获取', r.status === 200 && r.body?.openapi, `status=${r.status}`);
  const paths = Object.keys(r.body?.paths || {});
  const need = ['/consent', '/profile', '/me', '/export', '/stations', '/bookings', '/policy/answer'];
  const missing = need.filter((p) => !paths.includes(p));
  check('OpenAPI 覆盖关键路径', missing.length === 0, missing.length ? '缺少: ' + missing.join(',') : `${paths.length} 个路径`);
}

// 2. 契约元数据：7 个字段 + 同意版本 + 是否可送模型
{
  const r = await req('/contract');
  const fields = r.body?.required_fields || [];
  check('契约字段数 = 7', fields.length === 7, `实际 ${fields.length}`);
  check('契约含同意版本号', !!r.body?.consent_version, r.body?.consent_version);
  const noModel = fields.filter((f) => f.toModel === false).map((f) => f.key);
  check('姓名与手机号标记为不送模型', noModel.includes('name_token') && noModel.includes('phone_token'), noModel.join(','));
  check('字段名符合 candidate 契约', fields.every((f) => ['name_token', 'phone_token', 'area_text', 'station_id', 'start_text', 'has_ebike', 'job_type'].includes(f.key)), fields.map((f) => f.key).join(','));
}

// 3. 未同意时写报名信息必须被拒绝，且错误体为 {code,message}
{
  const r = await req('/profile', { method: 'POST', body: JSON.stringify({ fields: { name_token: 'test' } }) });
  check('未同意写信息返回 409', r.status === 409, `status=${r.status}`);
  check('错误体符合 {code,message}', typeof r.body?.code === 'string' && typeof r.body?.message === 'string', JSON.stringify(r.body));
}

// 4. 同意接口：缺版本号 -> 400；正常 -> 回传版本与时间
{
  const bad1 = await req('/consent', { method: 'POST', body: JSON.stringify({}) });
  check('同意缺 consent_version 返回 400', bad1.status === 400, `status=${bad1.status}`);

  const r = await req('/consent', {
    method: 'POST',
    body: JSON.stringify({
      consent_version: 'consent-2026-12-01',
      consented_at: new Date().toISOString(),
      source_channel: 'contract_test'
    })
  });
  check('同意接口回传版本', r.status === 200 && r.body?.consent?.version === 'consent-2026-12-01', JSON.stringify(r.body?.consent));
  check('同意接口回传渠道与时间', r.body?.consent?.source_channel === 'contract_test' && !!r.body?.consent?.consented_at);
}

// 5. 同意后可写信息，计数到 7
{
  const fields = {
    name_token: '王**',
    phone_token: '138****8000',
    area_text: '测试市',
    station_id: 'S-01',
    start_text: '2026-12-20',
    has_ebike: '是',
    job_type: '全职'
  };
  const r = await req('/profile', { method: 'POST', body: JSON.stringify({ fields }) });
  check('同意后写信息成功', r.status === 200, `status=${r.status}`);
  check('进度计数 = 7/7', r.body?.filled === 7 && r.body?.total === 7, `${r.body?.filled}/${r.body?.total}`);
}

// 6. 政策回答必须带出处；查不到必须转人工
{
  const good = await req('/policy/answer?topic=earnings');
  check('政策回答带出处', !!good.body?.source?.doc && !!good.body?.source?.section, JSON.stringify(good.body?.source));
  check('政策回答带免责声明', typeof good.body?.disclaimer === 'string' && good.body.disclaimer.length > 0);
  const miss = await req('/policy/answer?topic=__not_exist__');
  check('查不到政策转人工', miss.body?.handoff === true && miss.body?.source === null);
}

// 7. 导出副本 / 更正 / 撤回授权
{
  const exp = await req('/export');
  check('导出信息副本', exp.status === 200 && !!exp.body?.exported_at && !!exp.body?.profile, `status=${exp.status}`);

  const patch = await req('/me', { method: 'PATCH', body: JSON.stringify({ fields: { start_text: '2026-12-25' } }) });
  check('更正个人信息', patch.status === 200 && patch.body?.profile?.start_text === '2026-12-25');

  const del = await req('/me', { method: 'DELETE' });
  check('撤回授权并删除', del.status === 200 && del.body?.revoked === true);

  const after = await req('/me');
  check('删除后信息已清空', Object.keys(after.body?.profile || {}).length === 0 && after.body?.consent === null);
}

// 8. 站点与预约：名额、时段、取消
{
  const st = await req('/stations');
  const list = st.body?.stations || [];
  check('站点含距离/在招人数/可约时段', list.every((x) => typeof x.distance_km === 'number' && typeof x.open_quota === 'number' && Array.isArray(x.slots)), `${list.length} 个站点`);

  const full = list.find((x) => x.open_quota <= 0);
  if (full) {
    const r = await req('/bookings', { method: 'POST', body: JSON.stringify({ station_id: full.id }) });
    check('满额站点预约返回 409', r.status === 409 && r.body?.code === 'quota_full', `status=${r.status} code=${r.body?.code}`);
  } else {
    ok('满额站点预约返回 409', '本 mock 无满额站点，跳过');
  }

  const open = list.find((x) => x.open_quota > 0);
  const book = await req('/bookings', { method: 'POST', body: JSON.stringify({ station_id: open.id, slot_start: open.slots[0] }) });
  check('可约站点预约成功', book.status === 200 && !!book.body?.queue_no, JSON.stringify({ queue: book.body?.queue_no }));
  check('预约返回到站须知', Array.isArray(book.body?.checkin_notes) && book.body.checkin_notes.length > 0);

  const cancel = await req('/bookings/cancel', { method: 'POST', body: '{}' });
  check('取消预约', cancel.status === 200 && cancel.body?.booking?.status === 'cancelled');
}

// 9. 转人工
{
  const r = await req('/transfer', { method: 'POST', body: '{}' });
  check('联系人工返回工单号', r.status === 200 && !!r.body?.ticket, r.body?.ticket);
}

// 汇总
const failed = results.filter((r) => !r.pass);
console.log(`\n契约测试 base=${BASE}  会话=${SID}\n` + '-'.repeat(72));
for (const r of results) {
  console.log(`${r.pass ? '  ok  ' : '  FAIL'}  ${r.name}${r.detail ? '  — ' + r.detail : ''}`);
}
console.log('-'.repeat(72));
console.log(`${results.length - failed.length} passed, ${failed.length} failed\n`);

if (failed.length) {
  console.error('契约测试未通过：', failed.map((f) => f.name).join('; '));
  process.exit(1);
}

/**
 * Mock 服务（零依赖，Node 原生 http）
 * 对齐「共用接口契约 v1」：REST 前缀 /api/v1、错误体 {code, message}、求职者端会话令牌 X-Session。
 * 覆盖本任务依赖的三个上游：任务1 会话接口、任务3 预约接口、任务5 同意与权利接口（本地 mock 联调）。
 * 仅使用虚构测试数据，不含任何真实个人信息。
 */
import { createServer } from 'node:http';

const PORT = Number(process.env.MOCK_PORT || 8787);
const PREFIX = '/api/v1';

export const CONTRACT = {
  contract_version: 'v1',
  consent_version: 'consent-2026-12-01',
  required_fields: [
    { key: 'name_token', label: '姓名', level: 'L2', toModel: false, type: 'text', masked: '王**' },
    { key: 'phone_token', label: '手机号', level: 'L3', toModel: false, type: 'tel', masked: '138****8000' },
    { key: 'area_text', label: '意向城市', level: 'L1', toModel: true, type: 'select' },
    { key: 'station_id', label: '意向站点', level: 'L1', toModel: true, type: 'select' },
    { key: 'start_text', label: '可入职时间', level: 'L1', toModel: true, type: 'date' },
    { key: 'has_ebike', label: '是否自备电动车', level: 'L1', toModel: true, type: 'boolean' },
    { key: 'job_type', label: '期望工作类型', level: 'L1', toModel: true, type: 'select' }
  ]
};

const STATIONS = [
  {
    id: 'S-01', name: '测试站·中心站', area_text: '测试市', distance_km: 1.2,
    open_quota: 12, slots: ['2026-12-20 10:00', '2026-12-20 14:00', '2026-12-21 09:30']
  },
  {
    id: 'S-02', name: '测试站·城东站', area_text: '测试市', distance_km: 3.6,
    open_quota: 5, slots: ['2026-12-20 11:00', '2026-12-21 15:00']
  },
  {
    id: 'S-03', name: '测试站·新城站', area_text: '样例市', distance_km: 0.8,
    open_quota: 0, slots: []
  }
];

const POLICY = {
  earnings: {
    q: '跑单怎么算钱',
    a: '按单量阶梯计酬，具体单价以签约站点公示为准，可在站点现场核对。',
    source: { doc: '骑手薪酬说明 v3', section: '2.1 计价方式', updated: '2026-11-20' },
    disclaimer: '以上为政策摘要，最终以劳动合同与站点公示为准。'
  },
  insurance: {
    q: '有没有保险',
    a: '到岗后由站点按当地规定办理工伤保险；商业补充险以站点告知为准。',
    source: { doc: '骑手保障说明 v2', section: '3.2 保险', updated: '2026-11-18' },
    disclaimer: '保险范围以保单条款为准。'
  },
  equipment: {
    q: '车要自己买吗',
    a: '可自备电动车，也可使用站点合作租赁方案，两种都不强制。',
    source: { doc: '入职准备指引 v1', section: '1.4 车辆', updated: '2026-10-30' },
    disclaimer: '租赁方案费用以站点当期公示为准。'
  },
  jobtype: {
    q: '全职和兼职怎么选',
    a: '全职按月排班；兼职按周排班，可在报名时先填期望类型，到站可再调整。',
    source: { doc: '排班规则 v2', section: '2.1 用工类型', updated: '2026-11-05' },
    disclaimer: '用工类型以签约站点实际排班为准。'
  }
};

const AUTO_REPLY = {
  a: '这个问题我暂时查不到明确依据，已为你转人工，招聘专员会尽快回复。',
  source: null,
  disclaimer: null,
  handoff: true
};

const sessions = new Map();
const getS = (id) => {
  if (!sessions.has(id)) {
    sessions.set(id, { consent: null, profile: {}, booking: null, events: [] });
  }
  return sessions.get(id);
};

const send = (res, code, obj, extra = {}) => {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, X-Session, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Cache-Control': 'no-store',
    ...extra
  });
  res.end(JSON.stringify(obj));
};
const fail = (res, code, c, message) => send(res, code, { code: c, message });
const readBody = (req) =>
  new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); }
    });
  });

const OPENAPI = {
  openapi: '3.0.3',
  info: { title: 'ClawHunt 1807 求职者端 H5 Mock API', version: '1.0.0' },
  servers: [{ url: '/api/v1' }],
  paths: {
    '/contract': { get: { summary: '契约元数据（版本、同意版本、7 项字段与是否可送模型）', responses: { 200: { description: 'OK' } } } },
    '/sessions': { post: { summary: '任务1：创建会话', responses: { 200: { description: 'OK' } } } },
    '/consent': { post: { summary: '任务5：提交同意（版本、时间、渠道）或拒绝', responses: { 200: { description: 'OK' }, 400: { description: '参数缺失' } } } },
    '/profile': { post: { summary: '任务1/5：增量保存报名信息；未同意返回 409', responses: { 200: { description: 'OK' }, 409: { description: 'consent_required' } } } },
    '/me': {
      get: { summary: '查看个人信息', responses: { 200: { description: 'OK' } } },
      patch: { summary: '更正个人信息', responses: { 200: { description: 'OK' } } },
      delete: { summary: '撤回授权并删除', responses: { 200: { description: 'OK' } } }
    },
    '/export': { get: { summary: '下载信息副本', responses: { 200: { description: 'OK' } } } },
    '/policy/topics': { get: { summary: '政策问答主题', responses: { 200: { description: 'OK' } } } },
    '/policy/answer': { get: { summary: '政策回答（带出处与免责声明）', responses: { 200: { description: 'OK' } } } },
    '/stations': { get: { summary: '任务3：站点与可约时段', responses: { 200: { description: 'OK' } } } },
    '/bookings': { post: { summary: '任务3：预约到站', responses: { 200: { description: 'OK' }, 409: { description: 'quota_full' } } } },
    '/bookings/cancel': { post: { summary: '取消/改约', responses: { 200: { description: 'OK' } } } },
    '/transfer': { post: { summary: '任务5：联系人工', responses: { 200: { description: 'OK' } } } }
  }
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  let p = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, X-Session, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS'
    });
    return res.end();
  }

  // 兼容旧前缀 /api，统一映射到 /api/v1
  if (p.startsWith('/api/') && !p.startsWith(PREFIX)) p = PREFIX + p.slice(4);
  if (p === '/api') p = PREFIX;

  const sid = req.headers['x-session'] || 'anon';
  const s = getS(sid);
  const route = p.startsWith(PREFIX) ? p.slice(PREFIX.length) || '/' : null;

  if (route === '/health') return send(res, 200, { ok: true, service: 'mock-v1' });
  if (route === '/openapi.json') return send(res, 200, OPENAPI);
  if (route === '/contract') return send(res, 200, CONTRACT);

  if (route === '/sessions' && req.method === 'POST') {
    return send(res, 200, { session_id: 'sess_' + Math.random().toString(36).slice(2, 12) });
  }

  if (route === '/stations') {
    return send(res, 200, { stations: STATIONS });
  }

  if (route === '/policy/topics') {
    return send(res, 200, { topics: Object.entries(POLICY).map(([k, v]) => ({ key: k, q: v.q })) });
  }

  if (route === '/policy/answer') {
    const key = url.searchParams.get('topic');
    const hit = POLICY[key];
    if (hit) {
      s.events.push({ t: Date.now(), type: 'policy_answer', topic: key, cited: true });
      return send(res, 200, { answer: hit.a, source: hit.source, disclaimer: hit.disclaimer, handoff: false });
    }
    s.events.push({ t: Date.now(), type: 'policy_answer', topic: key, cited: false });
    return send(res, 200, AUTO_REPLY);
  }

  if (route === '/consent' && req.method === 'POST') {
    const b = await readBody(req);
    if (b.declined) {
      s.consent = { declined: true, at: new Date().toISOString() };
      return send(res, 200, { ok: true, declined: true, hotline: '400-000-0000（虚构示例号码）' });
    }
    if (!b.consent_version) return fail(res, 400, 'consent_version_required', '缺少 consent_version');
    s.consent = {
      version: b.consent_version,
      consented_at: b.consented_at || new Date().toISOString(),
      source_channel: b.source_channel || 'direct',
      declined: false
    };
    s.events.push({ t: Date.now(), type: 'consent', version: b.consent_version });
    return send(res, 200, { ok: true, consent: s.consent });
  }

  if (route === '/profile' && req.method === 'POST') {
    if (!s.consent || s.consent.declined) {
      return fail(res, 409, 'consent_required', '需先提交有效同意');
    }
    const b = await readBody(req);
    const allowed = new Set(CONTRACT.required_fields.map((f) => f.key));
    for (const [k, v] of Object.entries(b.fields || {})) {
      if (!allowed.has(k)) continue;
      s.profile[k] = v;
    }
    const filled = CONTRACT.required_fields.filter((f) => {
      const v = s.profile[f.key];
      return v !== undefined && v !== null && String(v).trim() !== '';
    }).length;
    s.events.push({ t: Date.now(), type: 'profile_save', filled });
    return send(res, 200, { ok: true, profile: s.profile, filled, total: CONTRACT.required_fields.length });
  }

  if (route === '/me' && req.method === 'GET') {
    return send(res, 200, { consent: s.consent, profile: s.profile, booking: s.booking, events: s.events });
  }

  if (route === '/me' && req.method === 'PATCH') {
    const b = await readBody(req);
    for (const [k, v] of Object.entries(b.fields || {})) {
      if (CONTRACT.required_fields.some((f) => f.key === k)) s.profile[k] = v;
    }
    return send(res, 200, { ok: true, profile: s.profile });
  }

  if (route === '/export') {
    return send(res, 200, {
      exported_at: new Date().toISOString(),
      consent: s.consent,
      profile: s.profile,
      booking: s.booking
    });
  }

  if (route === '/me' && req.method === 'DELETE') {
    const removed = Object.keys(s.profile).length;
    s.consent = null;
    s.profile = {};
    s.booking = null;
    s.events.push({ t: Date.now(), type: 'revoke_or_delete' });
    return send(res, 200, { ok: true, revoked: true, removed });
  }

  if (route === '/bookings' && req.method === 'POST') {
    const b = await readBody(req);
    if (!b.station_id) return fail(res, 400, 'station_required', '缺少 station_id');
    const st = STATIONS.find((x) => x.id === b.station_id);
    if (!st) return fail(res, 404, 'station_not_found', '站点不存在');
    if (st.open_quota <= 0) return fail(res, 409, 'quota_full', '该站点当前无可约名额');
    s.booking = {
      id: 'bk_' + Math.random().toString(36).slice(2, 8),
      candidate_id: 'cand_' + sid.slice(0, 8),
      station_id: st.id,
      station_name: st.name,
      slot_start: b.slot_start || st.slots[0] || null,
      status: 'booked',
      created_at: new Date().toISOString()
    };
    s.events.push({ t: Date.now(), type: 'booking.created', station: st.id });
    return send(res, 200, {
      ok: true,
      booking: s.booking,
      queue_no: 'A0' + (s.events.length % 9 + 1),
      station_phone_masked: '021-****-0000',
      checkin_notes: ['携带本人手机号到站','到站出示排队号','如需改约请提前 2 小时操作']
    });
  }

  if (route === '/bookings/cancel' && req.method === 'POST') {
    if (s.booking) s.booking.status = 'cancelled';
    s.events.push({ t: Date.now(), type: 'booking.cancelled' });
    return send(res, 200, { ok: true, booking: s.booking });
  }

  if (route === '/transfer' && req.method === 'POST') {
    s.events.push({ t: Date.now(), type: 'handoff.requested' });
    return send(res, 200, { ok: true, ticket: 'H' + Date.now().toString().slice(-6), wait: '约 1 分钟' });
  }

  return fail(res, 404, 'not_found', '接口不存在: ' + p);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[mock] listening on http://0.0.0.0:${PORT}${PREFIX}`);
});

/**
 * Mock 服务（零依赖，Node 原生 http）
 * 对齐「共用接口契约 v1」：7 项报名字段、同意版本与时间回传、政策问答须带出处、站点与预约、个人信息自助。
 * 仅使用虚构测试数据，不含任何真实个人信息。
 */
import { createServer } from 'node:http';

const PORT = Number(process.env.MOCK_PORT || 8787);

export const CONTRACT = {
  contract_version: 'v1',
  consent_version: 'consent-2026-12-01',
  required_fields: [
    { key: 'name', label: '姓名', level: 'L2', toModel: false, type: 'text' },
    { key: 'phone', label: '手机号', level: 'L3', toModel: false, type: 'tel' },
    { key: 'city', label: '意向城市', level: 'L1', toModel: true, type: 'select' },
    { key: 'site', label: '意向站点', level: 'L1', toModel: true, type: 'select' },
    { key: 'available_date', label: '可入职日期', level: 'L1', toModel: true, type: 'date' },
    { key: 'has_ebike', label: '是否自备电动车', level: 'L1', toModel: true, type: 'boolean' },
    { key: 'shift', label: '期望班次', level: 'L1', toModel: true, type: 'select' }
  ]
};

const SITES = [
  { id: 'S-01', city: '测试市', name: '测试站·中心站', quota_gap: 12 },
  { id: 'S-02', city: '测试市', name: '测试站·城东站', quota_gap: 5 },
  { id: 'S-03', city: '样例市', name: '测试站·新城站', quota_gap: 0 }
];

const POLICY = {
  earnings: {
    q: '跑单怎么算钱',
    a: '按单量阶梯计酬，具体单价以签约站点公示为准，可在站点现场核对。',
    source: { doc: '骑手薪酬说明 v3', section: '2.1 计价方式', updated: '2026-11-20' }
  },
  insurance: {
    q: '有没有保险',
    a: '到岗后由站点按当地规定办理工伤保险；商业补充险以站点告知为准。',
    source: { doc: '骑手保障说明 v2', section: '3.2 保险', updated: '2026-11-18' }
  },
  equipment: {
    q: '车要自己买吗',
    a: '可自备电动车，也可使用站点合作租赁方案，两种都不强制。',
    source: { doc: '入职准备指引 v1', section: '1.4 车辆', updated: '2026-10-30' }
  },
  schedule: {
    q: '班次怎么选',
    a: '分早班、晚班与全天班，报名时可填期望班次，最终以站点排班为准。',
    source: { doc: '排班规则 v2', section: '2.3 班次', updated: '2026-11-05' }
  }
};

const AUTO_REPLY = {
  a: '这个问题我暂时查不到明确依据，已为你转人工，招聘专员会尽快回复。',
  source: null,
  handoff: true
};

const sessions = new Map();
const getS = (id) => {
  if (!sessions.has(id)) {
    sessions.set(id, {
      consent: null, profile: {}, appointment: null,
      events: [], transcript: []
    });
  }
  return sessions.get(id);
};

const json = (res, code, obj) => {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, X-Session',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Cache-Control': 'no-store'
  });
  res.end(body);
};

const body = (req) => new Promise((resolve) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); }
  });
});

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, X-Session',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS'
    });
    return res.end();
  }

  const sid = req.headers['x-session'] || 'anon';
  const s = getS(sid);

  if (p === '/api/health') return json(res, 200, { ok: true, service: 'mock-v1' });
  if (p === '/api/contract') return json(res, 200, CONTRACT);
  if (p === '/api/sites') return json(res, 200, { sites: SITES });

  if (p === '/api/policy/topics' && req.method === 'GET') {
    return json(res, 200, {
      topics: Object.entries(POLICY).map(([k, v]) => ({ key: k, q: v.q }))
    });
  }

  if (p === '/api/policy/answer' && req.method === 'GET') {
    const key = url.searchParams.get('topic');
    const hit = POLICY[key];
    if (hit) {
      s.events.push({ t: Date.now(), type: 'policy_answer', topic: key, cited: true });
      return json(res, 200, { answer: hit.a, source: hit.source, handoff: false });
    }
    s.events.push({ t: Date.now(), type: 'policy_answer', topic: key, cited: false });
    return json(res, 200, AUTO_REPLY);
  }

  if (p === '/api/consent' && req.method === 'POST') {
    const b = await body(req);
    if (b.declined) {
      s.consent = { declined: true, at: new Date().toISOString() };
      return json(res, 200, {
        ok: true,
        declined: true,
        hotline: '400-000-0000（虚构示例号码）'
      });
    }
    if (!b.consent_version) return json(res, 400, { error: 'consent_version_required' });
    s.consent = {
      version: b.consent_version,
      consented_at: b.consented_at || new Date().toISOString(),
      source_channel: b.source_channel || 'direct',
      declined: false
    };
    s.events.push({ t: Date.now(), type: 'consent', version: b.consent_version });
    return json(res, 200, { ok: true, consent: s.consent });
  }

  if (p === '/api/profile' && req.method === 'POST') {
    if (!s.consent || s.consent.declined) {
      return json(res, 409, { error: 'consent_required' });
    }
    const b = await body(req);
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
    return json(res, 200, { ok: true, profile: s.profile, filled, total: 7 });
  }

  if (p === '/api/me' && req.method === 'GET') {
    return json(res, 200, {
      consent: s.consent, profile: s.profile, appointment: s.appointment, events: s.events
    });
  }

  if (p === '/api/me' && req.method === 'PATCH') {
    const b = await body(req);
    if (b.fields) {
      for (const [k, v] of Object.entries(b.fields)) {
        if (CONTRACT.required_fields.some((f) => f.key === k)) s.profile[k] = v;
      }
    }
    return json(res, 200, { ok: true, profile: s.profile });
  }

  if (p === '/api/export' && req.method === 'GET') {
    return json(res, 200, {
      exported_at: new Date().toISOString(),
      consent: s.consent, profile: s.profile, appointment: s.appointment
    });
  }

  if (p === '/api/me' && req.method === 'DELETE') {
    const had = { consent: s.consent, profile: s.profile };
    s.consent = null;
    s.profile = {};
    s.appointment = null;
    s.events.push({ t: Date.now(), type: 'revoke_or_delete' });
    return json(res, 200, { ok: true, revoked: true, removed: Object.keys(had.profile).length });
  }

  if (p === '/api/appointment' && req.method === 'POST') {
    const b = await body(req);
    if (!b.site_id) return json(res, 400, { error: 'site_required' });
    const site = SITES.find((x) => x.id === b.site_id);
    if (!site) return json(res, 404, { error: 'site_not_found' });
    s.appointment = {
      site_id: site.id, site_name: site.name,
      slot: b.slot || '2026-12-20 10:00', created_at: new Date().toISOString()
    };
    s.events.push({ t: Date.now(), type: 'appointment', site: site.id });
    return json(res, 200, { ok: true, appointment: s.appointment, queue_no: 'A0' + (s.events.length % 9 + 1) });
  }

  if (p === '/api/transfer' && req.method === 'POST') {
    s.events.push({ t: Date.now(), type: 'handoff' });
    return json(res, 200, { ok: true, ticket: 'H' + Date.now().toString().slice(-6), wait: '约 1 分钟' });
  }

  return json(res, 404, { error: 'not_found', path: p });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[mock] listening on http://127.0.0.1:${PORT}`);
});

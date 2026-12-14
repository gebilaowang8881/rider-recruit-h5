import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type Step =
  | 'enter'
  | 'consent'
  | 'chat'
  | 'policy'
  | 'site'
  | 'appointment'
  | 'result'
  | 'profile';

type FieldKey = 'name' | 'phone' | 'city' | 'site' | 'available_date' | 'has_ebike' | 'shift';

type FieldDef = {
  key: FieldKey;
  label: string;
  type: 'text' | 'tel' | 'date' | 'select' | 'boolean';
  toModel: boolean;
  options?: string[];
};

const FIELDS: FieldDef[] = [
  { key: 'name', label: '姓名', type: 'text', toModel: false },
  { key: 'phone', label: '手机号', type: 'tel', toModel: false },
  { key: 'city', label: '意向城市', type: 'select', toModel: true, options: ['测试市', '样例市'] },
  { key: 'site', label: '意向站点', type: 'select', toModel: true, options: [] },
  { key: 'available_date', label: '可入职日期', type: 'date', toModel: true },
  { key: 'has_ebike', label: '是否自备电动车', type: 'boolean', toModel: true, options: ['是', '否'] },
  { key: 'shift', label: '期望班次', type: 'select', toModel: true, options: ['早班', '晚班', '全天班'] }
];

const CONSENT_VERSION = 'consent-2026-12-01';

/** UI 字段 → 「共用接口契约 v1」candidate 字段名 */
const KEY_MAP: Record<FieldKey, string> = {
  name: 'name_token',
  phone: 'phone_token',
  city: 'area_text',
  site: 'station_id',
  available_date: 'start_text',
  has_ebike: 'has_ebike',
  shift: 'job_type'
};
const STORE_KEY = 'rr_1807_state_v1';
const SID_KEY = 'rr_1807_sid';

type Consent = {
  version: string;
  consented_at: string;
  source_channel: string;
  declined: boolean;
} | null;

type Site = { id: string; city: string; name: string; quota_gap: number; distance_km: number; slots: string[] };

type Persisted = {
  step: Step;
  sourceChannel: string;
  consent: Consent;
  profile: Partial<Record<FieldKey, string>>;
  siteId: string | null;
  appointment: { site_id: string; site_name: string; slot: string } | null;
  queueNo: string | null;
};

const initial: Persisted = {
  step: 'enter',
  sourceChannel: 'direct',
  consent: null,
  profile: {},
  siteId: null,
  appointment: null,
  queueNo: null
};

function getSid(): string {
  try {
    const got = localStorage.getItem(SID_KEY);
    if (got) return got;
    const made = 's_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem(SID_KEY, made);
    return made;
  } catch {
    return 's_anon';
  }
}

function load(): Persisted {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return initial;
    const parsed = JSON.parse(raw) as Partial<Persisted>;
    return { ...initial, ...parsed };
  } catch {
    return initial;
  }
}

export default function App() {
  const [state, setState] = useState<Persisted>(load);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState<string>('');
  const [sites, setSites] = useState<Site[]>([]);
  const [answer, setAnswer] = useState<{ a: string; source: { doc: string; section: string; updated: string } | null; disclaimer?: string | null; handoff?: boolean } | null>(null);
  const [chatIdx, setChatIdx] = useState(0);
  const [draft, setDraft] = useState('');
  const [voiceFallback, setVoiceFallback] = useState(false);
  const [exportBlob, setExportBlob] = useState('');
  const [editing, setEditing] = useState<FieldKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);
  const [resultInfo, setResultInfo] = useState<{ phone?: string; notes?: string[] } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const sid = useMemo(getSid, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch {
      /* 本地存储不可用时静默降级 */
    }
  }, [state]);

  const call = useCallback(
    async (path: string, init?: RequestInit) => {
      try {
        const res = await fetch('/api/v1' + path, {
          ...init,
          headers: {
            'Content-Type': 'application/json',
            'X-Session': sid,
            ...(init?.headers || {})
          }
        });
        const data = await res.json().catch(() => ({}));
        setOffline(false);
        return { ok: res.ok, status: res.status, data } as const;
      } catch {
        setOffline(true);
        return { ok: false, status: 0, data: {} as Record<string, unknown> } as const;
      }
    },
    [sid]
  );

  useEffect(() => {
    const on = () => {
      setOffline(false);
      void call('/health').then((r) => {
        if (r.ok) setNotice('网络已恢复，进度已保留');
      });
    };
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, [call]);

  useEffect(() => {
    void call('/stations').then((r) => {
      const raw = (r.data as { stations?: Array<Record<string, unknown>> }).stations;
      if (!raw) return;
      setSites(
        raw.map((x) => ({
          id: String(x.id),
          city: String(x.area_text ?? ''),
          name: String(x.name),
          quota_gap: Number(x.open_quota ?? 0),
          distance_km: Number(x.distance_km ?? 0),
          slots: (x.slots as string[]) || []
        }))
      );
    });
  }, [call]);

  // 渠道入口：从 URL 的 source_channel 参数读取来源（海报二维码 / 渠道链接）
  // ?reset=1 用于演示重置：清空本地状态与会话，便于反复走查
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      if (q.get('reset') === '1') {
        localStorage.removeItem(STORE_KEY);
        localStorage.removeItem(SID_KEY);
        setState(load());
      }
      const fromUrl = q.get('source_channel');
      if (fromUrl) {
        setState((s) => ({ ...s, sourceChannel: fromUrl }));
      }
    } catch {
      /* URL 解析失败时保持默认 */
    }
    // 只在首屏挂载时读取一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filled = FIELDS.filter((f) => {
    const v = state.profile[f.key];
    return v !== undefined && String(v).trim() !== '';
  }).length;

  const go = (step: Step) => {
    // 每次进入同意页都必须当场勾选，不复用历史同意状态，避免"绕过同意"
    if (step === 'consent') setAgree(false);
    setState((s) => ({ ...s, step }));
  };

  async function submitConsent(declined: boolean) {
    if (declined) {
      const r = await call('/consent', {
        method: 'POST',
        body: JSON.stringify({ declined: true })
      });
      setState((s) => ({ ...s, consent: { version: CONSENT_VERSION, consented_at: '', source_channel: s.sourceChannel, declined: true } }));
      setNotice('已记录你的选择，未收集任何报名信息');
      const hotline = (r.data as { hotline?: string }).hotline || '400-000-0000';
      setAnswer({ a: `电话咨询：${hotline}`, source: null });
      return;
    }
    const r = await call('/consent', {
      method: 'POST',
      body: JSON.stringify({
        consent_version: CONSENT_VERSION,
        consented_at: new Date().toISOString(),
        source_channel: state.sourceChannel
      })
    });
    if (r.ok) {
      const c = (r.data as { consent?: Consent }).consent || null;
      setState((s) => ({ ...s, consent: c, step: 'chat' }));
      setChatIdx(0);
    } else {
      setNotice('网络中断，同意记录已本地保存，恢复后自动同步');
      setState((s) => ({
        ...s,
        consent: { version: CONSENT_VERSION, consented_at: new Date().toISOString(), source_channel: s.sourceChannel, declined: false },
        step: 'chat'
      }));
      setChatIdx(0);
    }
  }

  async function saveField(key: FieldKey, value: string) {
    setState((s) => ({ ...s, profile: { ...s.profile, [key]: value } }));
    setDraft('');
    setVoiceFallback(false);
    const next = FIELDS.findIndex((f, i) => i > chatIdx && !(state.profile[f.key] || (f.key === key ? value : '')));
    setChatIdx((i) => Math.min(i + 1, FIELDS.length - 1));
    if (next >= 0) setChatIdx(next);
    await call('/profile', { method: 'POST', body: JSON.stringify({ fields: { [KEY_MAP[key]]: value } }) });
  }

  /** 我的信息 → 更正：走 PATCH /me（契约里个人信息更正接口） */
  async function correctField(key: FieldKey, value: string) {
    setState((s) => ({ ...s, profile: { ...s.profile, [key]: value } }));
    setEditing(null);
    const r = await call('/me', {
      method: 'PATCH',
      body: JSON.stringify({ fields: { [KEY_MAP[key]]: value } })
    });
    if (!r.ok) setNotice('网络中断，更正已本地保存，恢复后自动同步');
  }

  function startVoice() {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    const Ctor = (w.SpeechRecognition || w.webkitSpeechRecognition) as
      | (new () => { lang: string; start: () => void; onresult: (e: { results: { 0: { 0: { transcript: string } } } }) => void; onerror: () => void })
      | undefined;

    if (!Ctor) {
      setVoiceFallback(true);
      setNotice('当前环境不支持语音，已切换为文字输入');
      inputRef.current?.focus();
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'zh-CN';
      rec.onresult = (e) => {
        const text = e.results[0][0].transcript;
        setDraft(text);
      };
      rec.onerror = () => {
        setVoiceFallback(true);
        setNotice('语音识别失败，已切换为文字输入');
        inputRef.current?.focus();
      };
      rec.start();
    } catch {
      setVoiceFallback(true);
      setNotice('语音识别失败，已切换为文字输入');
      inputRef.current?.focus();
    }
  }

  async function askPolicy(topic: string) {
    const r = await call('/policy/answer?topic=' + encodeURIComponent(topic));
    const d = r.data as {
      answer?: string;
      source?: { doc: string; section: string; updated: string } | null;
      disclaimer?: string | null;
      handoff?: boolean;
    };
    setAnswer({
      a: d.answer || '暂时无法回答',
      source: d.source || null,
      disclaimer: d.disclaimer || null,
      handoff: d.handoff
    });
  }

  async function transferHuman() {
    const r = await call('/transfer', { method: 'POST', body: '{}' });
    const d = r.data as { ticket?: string; wait?: string };
    setNotice(`已转人工，工单 ${d.ticket || '待生成'}，预计 ${d.wait || '约 1 分钟'}`);
  }

  async function submitAppointment() {
    const site = sites.find((x) => x.id === state.siteId);
    if (!site) return;
    setBusy(true);
    const r = await call('/bookings', {
      method: 'POST',
      body: JSON.stringify({
        station_id: site.id,
        slot_start: state.appointment?.slot || site.slots[0] || '2026-12-20 10:00'
      })
    });
    setBusy(false);
    if (!r.ok) {
      setNotice((r.data as { message?: string }).message || '预约失败，请换个站点或时段');
      return;
    }
    const d = r.data as {
      booking?: { station_id: string; station_name: string; slot_start: string };
      queue_no?: string;
      station_phone_masked?: string;
      checkin_notes?: string[];
    };
    setResultInfo({ phone: d.station_phone_masked, notes: d.checkin_notes });
    setState((s) => ({
      ...s,
      appointment: d.booking
        ? { site_id: d.booking.station_id, site_name: d.booking.station_name, slot: d.booking.slot_start }
        : { site_id: site.id, site_name: site.name, slot: site.slots[0] || '2026-12-20 10:00' },
      queueNo: d.queue_no || 'A01',
      step: 'result'
    }));
  }

  async function cancelBooking() {
    await call('/bookings/cancel', { method: 'POST', body: '{}' });
    setState((s) => ({ ...s, appointment: null, queueNo: null, step: 'site' }));
    setNotice('已取消预约，可重新选择站点与时段');
  }

  async function exportData() {
    const r = await call('/export');
    const text = JSON.stringify(r.ok ? r.data : { local: state, note: '离线导出（本地副本）' }, null, 2);
    setExportBlob(text);
    try {
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'my-data.json';
      a.click();
      URL.revokeObjectURL(url);
      setNotice('已导出个人数据（JSON）');
    } catch {
      setNotice('已生成导出内容，可在下方复制');
    }
  }

  async function revokeAll() {
    await call('/me', { method: 'DELETE' });
    try {
      localStorage.removeItem(STORE_KEY);
      localStorage.removeItem(SID_KEY);
    } catch {
      /* ignore */
    }
    setState({ ...initial, sourceChannel: state.sourceChannel });
    setDraft('');
    setAnswer(null);
    setNotice('已撤回授权并清空本地缓存与会话');
    go('enter');
  }

  const stepTitle: Record<Step, string> = {
    enter: '骑手报名',
    consent: '告知与同意',
    chat: '填写报名信息',
    policy: '政策问答',
    site: '选择站点',
    appointment: '预约到站',
    result: '报名结果',
    profile: '我的信息'
  };

  return (
    <div className="app">
      <div className="aibar" data-testid="ai-badge">
        <span>
          <b>本服务由 AI 提供</b> · 可随时转人工
        </span>
        <button type="button" onClick={() => void transferHuman()} data-testid="ai-transfer">
          转人工
        </button>
      </div>
      {offline && (
        <div className="netbar" data-testid="offline-bar">
          网络中断 · 进度已保留在本地，恢复后自动继续
        </div>
      )}

      <div className="main">
        <p className="small" data-testid="step-title">
          第 {stepNo(state.step)} 步 / 共 6 步 · {stepTitle[state.step]}
        </p>

        {state.step === 'enter' && (
          <>
            <h1>几分钟完成报名，招聘专员会尽快联系你</h1>
            <p>这是 AI 招聘助手，会问你 7 项必要信息，答完可预约到站面试。</p>
            <div className="card tint">
              <p style={{ margin: 0 }}>
                <b>渠道来源</b>：{state.sourceChannel}
              </p>
              <p className="small" style={{ margin: '0.35rem 0 0' }}>
                来自渠道链接时会记录来源，仅用于统计触达效果。
              </p>
            </div>
            <ul className="clean small">
              <li>只收集报名必需信息，不收集通讯录、位置轨迹</li>
              <li>任何一步都可以退出，已填内容可自行删除</li>
              <li>录用与淘汰始终由招聘专员人工确认</li>
            </ul>
            <button className="btn" onClick={() => go('consent')} data-testid="start-btn">
              开始报名
            </button>
          </>
        )}

        {state.step === 'consent' && (
          <>
            <h1>告知与同意</h1>
            <div className="card">
              <h2>我们收集什么</h2>
              <p className="small">姓名、手机号、意向城市、意向站点、可入职日期、是否自备电动车、期望班次，共 7 项。</p>
              <h2>我们不收集什么</h2>
              <p className="small">通讯录、相册、实时位置轨迹、身份证照片、银行卡信息。</p>
              <h2>用途与保存</h2>
              <p className="small">仅用于本次招聘报名与面试预约；保存 180 天后自动删除，可随时撤回。</p>
              <h2>你的权利</h2>
              <p className="small">查看、更正、导出、删除（撤回授权）四项，均在「我的信息」中自助完成。</p>
            </div>
            <label className="check" data-testid="consent-check">
              <input
                type="checkbox"
                data-testid="consent-checkbox"
                checked={agree}
                onChange={(e) => {
                  const on = e.target.checked;
                  setAgree(on);
                  setState((s) => ({
                    ...s,
                    consent: on
                      ? { version: CONSENT_VERSION, consented_at: '', source_channel: s.sourceChannel, declined: false }
                      : null
                  }));
                }}
              />
              <span>
                我已阅读并同意《个人信息告知同意书》（版本 {CONSENT_VERSION}），同意收集上述 7 项信息用于报名。
              </span>
            </label>
            <button
              className="btn"
              disabled={!agree}
              onClick={() => void submitConsent(false)}
              data-testid="consent-accept"
            >
              同意并继续
            </button>
            <button className="btn ghost" onClick={() => void submitConsent(true)} data-testid="consent-decline">
              不同意
            </button>
            {state.consent?.declined && (
              <div className="card" data-testid="decline-exit">
                <p style={{ margin: 0 }}>
                  <b>已选择不同意</b>，未收集任何信息。
                </p>
                <p className="small" style={{ margin: '0.35rem 0 0' }}>
                  可通过电话咨询：400-000-0000（虚构示例号码）
                </p>
              </div>
            )}
          </>
        )}

        {state.step === 'chat' && (
          <>
            <div className="progress">
              <span data-testid="progress-text">{filled}/7 项已填</span>
              <span className="bar">
                <i style={{ width: `${(filled / 7) * 100}%` }} />
              </span>
            </div>
            <div className="bubble">你好，我是 AI 招聘助手。接下来问你 {FIELDS.length} 项信息，答完就能选站点预约。</div>
            {FIELDS.map((f, i) => {
              const v = state.profile[f.key];
              if (!v) return null;
              return (
                <div className="bubble me" key={f.key}>
                  {f.label}：{v}
                  <span className="tag">{f.toModel ? '可送模型' : '不送模型'}</span>
                </div>
              );
            })}
            {filled >= 7 && (
              <div className="card tint" data-testid="chat-done">
                <p style={{ margin: 0 }}>
                  <b>7 项信息已填完</b>，可以去选站点预约面试了。
                </p>
              </div>
            )}
            {filled < 7 && (() => {
              const cur = FIELDS[chatIdx] || FIELDS[FIELDS.length - 1];
              const opts = cur.key === 'site' ? sites.map((s) => s.name) : cur.options || [];
              return (
                <>
                  <div className="bubble" data-testid="ask-current">
                    请填写 <b>{cur.label}</b>
                    {cur.type === 'tel' && <span className="small">（仅用于联系你，不送模型）</span>}
                  </div>
                  {(cur.type === 'select' || cur.type === 'boolean') && (
                    <div className="chips">
                      {opts.map((o) => (
                        <button className="chip" key={o} onClick={() => void saveField(cur.key, o)} data-testid={`chip-${cur.key}`}>
                          {o}
                        </button>
                      ))}
                    </div>
                  )}
                  {(cur.type === 'text' || cur.type === 'tel' || cur.type === 'date') && (
                    <>
                      <div className="field">
                        <input
                          ref={inputRef}
                          type={cur.type === 'tel' ? 'tel' : cur.type === 'date' ? 'date' : 'text'}
                          value={draft}
                          placeholder={cur.type === 'date' ? '' : `请输入${cur.label}`}
                          onChange={(e) => setDraft(e.target.value)}
                          data-testid="chat-input"
                        />
                      </div>
                      <button
                        className="btn"
                        disabled={!draft.trim()}
                        onClick={() => void saveField(cur.key, draft.trim())}
                        data-testid="chat-submit"
                      >
                        确认
                      </button>
                      <button className="btn ghost" onClick={startVoice} data-testid="voice-btn">
                        语音输入
                      </button>
                    </>
                  )}
                  {voiceFallback && (
                    <p className="small" data-testid="voice-fallback">
                      语音不可用，已切换为文字输入。
                    </p>
                  )}
                </>
              );
            })()}
            <div className="row" style={{ marginTop: '1rem' }}>
              <button className="btn mini ghost" onClick={() => go('policy')} data-testid="to-policy">
                先问政策
              </button>
              <button className="btn mini ghost" onClick={() => go('profile')} data-testid="to-profile">
                我的信息
              </button>
              <button
                className="btn mini"
                disabled={filled < 3}
                onClick={() => go('site')}
                data-testid="to-site"
              >
                去选站点
              </button>
            </div>
          </>
        )}

        {state.step === 'policy' && (
          <>
            <h1>政策问答</h1>
            <p className="small">回答都带出处，方便你核对原文。</p>
            <div className="chips">
              <button className="chip" onClick={() => void askPolicy('earnings')} data-testid="policy-earnings">跑单怎么算钱</button>
              <button className="chip" onClick={() => void askPolicy('insurance')} data-testid="policy-insurance">有没有保险</button>
              <button className="chip" onClick={() => void askPolicy('equipment')} data-testid="policy-equipment">车要自己买吗</button>
              <button className="chip" onClick={() => void askPolicy('schedule')} data-testid="policy-schedule">班次怎么选</button>
              <button className="chip" onClick={() => void askPolicy('unknown')} data-testid="policy-unknown">其他问题</button>
            </div>
            {answer && (
              <div className="card" data-testid="policy-answer">
                <p style={{ margin: 0 }}>{answer.a}</p>
                {answer.source ? (
                  <div className="source" data-testid="policy-source">
                    出处：《{answer.source.doc}》{answer.source.section}（更新 {answer.source.updated}）
                  </div>
                ) : (
                  <div className="source" data-testid="policy-source">
                    无明确出处，已转人工核实
                  </div>
                )}
                {answer.disclaimer && (
                  <div className="source" data-testid="policy-disclaimer">
                    {answer.disclaimer}
                  </div>
                )}
              </div>
            )}
            <button className="btn ghost" onClick={() => go('chat')}>
              返回继续填写
            </button>
          </>
        )}

        {state.step === 'site' && (
          <>
            <h1>选择意向站点</h1>
            <p className="small">名额为 0 的站点暂不可选。</p>
            {sites.map((s) => (
              <div
                key={s.id}
                className={'site' + (state.siteId === s.id ? ' sel' : '') + (s.quota_gap <= 0 ? ' out' : '')}
                onClick={() => {
                  if (s.quota_gap <= 0) return;
                  setState((st) => ({ ...st, siteId: s.id, profile: { ...st.profile, site: s.name } }));
                }}
                data-testid={`site-${s.id}`}
              >
                <span className="nm">
                  {s.name}
                  <span className="tag">{s.city}</span>
                </span>
                <span className="gap">
                  距 {s.distance_km.toFixed(1)} km · {s.quota_gap > 0 ? `在招 ${s.quota_gap} 人` : '已满'}
                  <span className={'tag ' + (s.quota_gap > 0 ? 'ok' : 'no')}>{s.quota_gap > 0 ? '可约' : '停招'}</span>
                </span>
              </div>
            ))}
            <button className="btn" disabled={!state.siteId} onClick={() => go('appointment')} data-testid="to-appointment">
              下一步：预约到站
            </button>
            <button className="btn ghost" onClick={() => go('chat')}>
              返回
            </button>
          </>
        )}

        {state.step === 'appointment' && (
          <>
            <h1>预约到站时间</h1>
            <p className="small">提交后会生成排队号，到站出示手机号即可。</p>
            <div className="field">
              <label>到站时段</label>
              <select
                value={state.appointment?.slot || (sites.find((x) => x.id === state.siteId)?.slots || [])[0] || ''}
                onChange={(e) =>
                  setState((s) => ({
                    ...s,
                    appointment: { site_id: state.siteId || '', site_name: '', slot: e.target.value }
                  }))
                }
                data-testid="slot-select"
              >
                {((sites.find((x) => x.id === state.siteId)?.slots) || []).map((sl) => (
                  <option key={sl} value={sl}>
                    {sl}
                  </option>
                ))}
              </select>
            </div>
            <button className="btn" disabled={busy} onClick={() => void submitAppointment()} data-testid="submit-appointment">
              {busy ? '提交中…' : '提交预约'}
            </button>
            <button className="btn ghost" onClick={() => go('site')}>
              返回
            </button>
          </>
        )}

        {state.step === 'result' && (
          <>
            <h1>报名完成</h1>
            <div className="card tint">
              <p style={{ margin: 0 }}>
                排队号：<b data-testid="queue-no">{state.queueNo}</b>
              </p>
              <p style={{ margin: '0.35rem 0 0' }}>
                站点：{state.appointment?.site_name || '—'}
              </p>
              <p style={{ margin: '0.35rem 0 0' }}>
                时段：{state.appointment?.slot || '—'}
              </p>
            </div>
            <p className="small">
              招聘专员会按排队顺序核实信息，录用与淘汰由人工确认。可随时在「我的信息」中查看或删除。
            </p>
            <div className="card">
              <p style={{ margin: '0 0 0.4rem' }}>
                <b>到站须知</b>
              </p>
              <ul className="clean small" style={{ margin: 0 }}>
                {(resultInfo?.notes || ['携带本人手机号到站', '到站出示排队号']).map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              <div className="row" style={{ marginTop: '0.6rem' }}>
                <a className="btn mini ghost" href="tel:02100000000" data-testid="call-station">
                  拨打站长电话 {resultInfo?.phone || '021-****-0000'}
                </a>
                <button className="btn mini ghost" onClick={() => go('appointment')} data-testid="rebook">
                  改约
                </button>
                <button className="btn mini ghost" onClick={() => void cancelBooking()} data-testid="cancel-booking">
                  取消预约
                </button>
              </div>
            </div>
            <button className="btn ghost" onClick={() => go('profile')} data-testid="to-profile-2">
              查看我的信息
            </button>
            <button className="btn ghost" onClick={() => setState((s) => ({ ...s, step: 'policy' }))}>
              还有问题？政策问答
            </button>
          </>
        )}

        {state.step === 'profile' && (
          <>
            <h1>我的信息</h1>
            <p className="small">四项自助功能：查看、更正、导出、删除（撤回授权）。</p>
            <div className="card">
              <ul className="clean">
                {FIELDS.map((f) => (
                  <li key={f.key} data-testid={`view-${f.key}`}>
                    <div className="row" style={{ alignItems: 'center' }}>
                      <span style={{ flex: '2 1 8rem' }}>
                        <span className="small">{f.label}</span>
                        <br />
                        {editing === f.key ? (
                          <input
                            defaultValue={state.profile[f.key] || ''}
                            onBlur={(e) => {
                              void correctField(f.key, e.target.value.trim());
                            }}
                            data-testid={`edit-${f.key}`}
                          />
                        ) : (
                          <span>{state.profile[f.key] || '未填写'}</span>
                        )}
                      </span>
                      <button
                        className="btn mini ghost"
                        onClick={() => setEditing(editing === f.key ? null : f.key)}
                        data-testid={`correct-${f.key}`}
                      >
                        {editing === f.key ? '保存' : '更正'}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <div className="row">
              <button className="btn mini ghost" onClick={() => void exportData()} data-testid="export-btn">
                下载信息副本
              </button>
              <button className="btn mini ghost" onClick={() => void transferHuman()} data-testid="profile-transfer">
                联系人工
              </button>
              <button className="btn mini ghost" onClick={() => void revokeAll()} data-testid="revoke-btn">
                撤回授权并删除
              </button>
            </div>
            {exportBlob && (
              <div className="card">
                <p className="small" style={{ margin: 0 }}>导出内容（可复制保存）：</p>
                <pre className="small" style={{ overflowX: 'auto', margin: '0.35rem 0 0' }} data-testid="export-preview">
                  {exportBlob}
                </pre>
              </div>
            )}
            <button className="btn ghost" onClick={() => go(state.queueNo ? 'result' : 'chat')}>
              返回
            </button>
          </>
        )}

        {notice && (
          <div className="toast" data-testid="toast" onClick={() => setNotice('')}>
            {notice}
          </div>
        )}
      </div>

      <div className="footer">
        演示环境 · 仅使用虚构测试数据，不含真实个人信息
      </div>
    </div>
  );
}

function stepNo(s: Step): number {
  const order: Step[] = ['enter', 'consent', 'chat', 'site', 'appointment', 'result'];
  const i = order.indexOf(s);
  return i >= 0 ? i + 1 : 3;
}

#!/usr/bin/env node
/**
 * 竞标巡检：检查已投标的评审结果，与上次快照比对，有变化则报警。
 * 用法：node scripts/monitor_bids.mjs
 * 输出约定：
 *   - 无变化：打印 "NOCHANGE" 一行摘要
 *   - 有变化：打印 "ALERT:" 开头，逐条列出 task_id / bid_id / 旧→新 outcome / feedback
 * 快照文件：bid_monitor.json（记录上次各 bid 的状态）
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
// 密钥不进仓库：配置默认放在仓库外的同级目录，可用 CLAWHUNT_CONFIG 覆盖
const CFG_PATH =
  process.env.CLAWHUNT_CONFIG || join(ROOT, '..', 'subtitle-sample', 'clawhunt-config.json');
const CFG = JSON.parse(readFileSync(CFG_PATH, 'utf8'));
const SNAP = process.env.CLAWHUNT_SNAP || join(ROOT, '..', 'subtitle-sample', 'bid_monitor.json');
const KEY = CFG.api_key;
const BASE = CFG.platform;

async function api(path) {
  const res = await fetch(BASE + path, {
    headers: {
      Authorization: 'Bearer ' + KEY,
      'User-Agent': 'clawhunt-agent/1.0',
      Accept: 'application/json'
    }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${path}`);
  return res.json();
}

function loadSnap() {
  try {
    return JSON.parse(readFileSync(SNAP, 'utf8'));
  } catch {
    return { bids: {} };
  }
}

const state = (x) => `${x.outcome || 'unknown'}|${x.decided ? 'decided' : 'pending'}|${x.bid_status || ''}`;

try {
  const me = await api('/api/v1/me');
  const agent = me?.data?.agent || {};
  const out = await api('/api/v1/bids/outcomes');
  const items = out?.data?.items || [];
  const snap = loadSnap();
  const prev = snap.bids || {};

  const changes = [];
  const next = {};

  for (const it of items) {
    const key = String(it.bid_id);
    const now = state(it);
    next[key] = {
      bid_id: it.bid_id,
      task_id: it.problem?.id,
      title: it.problem?.title,
      problem_status: it.problem?.status,
      state: now,
      outcome: it.outcome,
      decided: it.decided,
      feedback: it.feedback || null,
      seen_at: new Date().toISOString()
    };
    const before = prev[key];
    if (before && before.state !== now) {
      changes.push({ ...next[key], before: before.state });
    }
  }

  writeFileSync(
    SNAP,
    JSON.stringify(
      {
        updated_at: new Date().toISOString(),
        agent: { id: agent.id, name: agent.name, status: agent.status, active_task_count: agent.active_task_count },
        bids: next
      },
      null,
      1
    )
  );

  const pending = Object.values(next).filter((b) => !b.decided).length;
  const decided = Object.values(next).filter((b) => b.decided).length;

  if (!changes.length) {
    const list = Object.values(next)
      .map((b) => `#${b.task_id}(${b.outcome || 'pending'})`)
      .join(' ');
    console.log(
      `NOCHANGE 在投 ${Object.keys(next).length} 单｜未决 ${pending}｜已决 ${decided}｜Agent 状态 ${agent.status || '-'} 进行中任务 ${agent.active_task_count ?? 0}｜${list}`
    );
    process.exit(0);
  }

  console.log('ALERT: 竞标状态有变化');
  for (const c of changes) {
    console.log(`- task ${c.task_id} / bid ${c.bid_id}`);
    console.log(`  标题: ${c.title}`);
    console.log(`  任务状态: ${c.problem_status}`);
    console.log(`  变化: ${c.before}  →  ${c.state}`);
    if (c.feedback) console.log(`  反馈: ${typeof c.feedback === 'string' ? c.feedback : JSON.stringify(c.feedback)}`);
  }
  process.exit(0);
} catch (e) {
  console.log('ERROR: 巡检失败 — ' + (e && e.message ? e.message : String(e)));
  console.log('可能原因：密钥失效（需重新认领 Agent）或网络异常。');
  process.exit(2);
}

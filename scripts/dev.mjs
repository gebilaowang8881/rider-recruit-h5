/**
 * 一条命令启动：mock 服务（8787）+ H5 开发服务（5173）
 * 用法：npm start
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const isWin = process.platform === 'win32';
const npx = isWin ? 'npx.cmd' : 'npx';

const children = [];

function run(name, cmd, args) {
  const child = spawn(cmd, args, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: isWin,
    env: { ...process.env }
  });
  child.on('exit', (code) => {
    console.log(`[dev] ${name} exited (${code})`);
    shutdown();
  });
  children.push(child);
  return child;
}

let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  for (const c of children) {
    try {
      c.kill();
    } catch {
      /* ignore */
    }
  }
  setTimeout(() => process.exit(0), 200);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

console.log('[dev] 启动 mock 服务 :8787 与 H5 服务 :5173');
run('mock', process.execPath, [join(ROOT, 'mock', 'server.mjs')]);
setTimeout(() => {
  run('vite', npx, ['vite', '--host', '127.0.0.1', '--port', '5173', '--strictPort']);
}, 500);

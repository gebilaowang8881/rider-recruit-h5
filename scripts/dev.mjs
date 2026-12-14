/**
 * 一条命令启动：mock 服务（8787）+ H5 开发服务（5173）
 * 用法：npm start
 * 端口已被占用时复用已有服务，不再重复拉起，避免 EADDRINUSE 把整个启动拖崩。
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import net from 'node:net';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const isWin = process.platform === 'win32';
const npx = isWin ? 'npx.cmd' : 'npx';

const MOCK_PORT = Number(process.env.MOCK_PORT || 8787);
const H5_PORT = Number(process.env.H5_PORT || 5173);

const children = [];

function isListening(port) {
  return new Promise((resolve) => {
    const sock = net.connect({ host: '127.0.0.1', port }, () => {
      sock.destroy();
      resolve(true);
    });
    sock.on('error', () => resolve(false));
    sock.setTimeout(800, () => {
      sock.destroy();
      resolve(false);
    });
  });
}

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

console.log('[dev] 启动 mock 服务 :' + MOCK_PORT + ' 与 H5 服务 :' + H5_PORT);

if (await isListening(MOCK_PORT)) {
  console.log('[dev] mock:' + MOCK_PORT + ' 已在监听，复用');
} else {
  run('mock', process.execPath, [join(ROOT, 'mock', 'server.mjs')]);
}

if (await isListening(H5_PORT)) {
  console.log('[dev] H5:' + H5_PORT + ' 已在监听，复用');
} else {
  run('vite', npx, ['vite', '--host', '127.0.0.1', '--port', String(H5_PORT), '--strictPort']);
}

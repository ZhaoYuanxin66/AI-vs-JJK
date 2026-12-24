import fs from 'fs';
import path from 'path';
import net from 'net';
import https from 'https';
import { spawn, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const TOOLS_DIR = path.join(ROOT_DIR, 'tools');
const CLOUDFLARED_PATH = path.join(TOOLS_DIR, 'cloudflared.exe');
const TUNNEL_FILE = path.join(TOOLS_DIR, 'tunnel-url.txt');

function checkPortFree(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(false));
    tester.once('listening', () => tester.close(() => resolve(true)));
    tester.listen(port, '0.0.0.0');
  });
}

async function findFreePort(startPort = 3000) {
  for (let p = startPort; p <= startPort + 10; p++) {
    if (await checkPortFree(p)) return p;
  }
  return startPort;
}

function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 25000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        downloadFile(res.headers.location, dest).then(resolve).catch(reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const file = fs.createWriteStream(dest);
      res.pipe(file);
      file.on('finish', () => file.close(() => resolve()));
      file.on('error', reject);
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('timeout'));
    });
  });
}

function openBrowser(url) {
  try {
    spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
  } catch {
    // ignore
  }
}

function saveTunnelUrl(url, provider) {
  try {
    fs.writeFileSync(TUNNEL_FILE, url, 'utf-8');
  } catch {
    // ignore
  }
  console.log('\n======================================================');
  console.log(`  >>> 公网分享链接已就绪 (${provider}):`);
  console.log(`  >>> ${url}`);
  console.log('======================================================\n');
}

function startLocalhostRunTunnel(port) {
  return new Promise((resolve) => {
    console.log('[公网穿透] 正在切换备用隧道 localhost.run (SSH)...');
    const proc = spawn(
      'ssh.exe',
      [
        '-o', 'StrictHostKeyChecking=no',
        '-o', 'ServerAliveInterval=30',
        '-R', `80:localhost:${port}`,
        'nokey@localhost.run',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );

    let gotUrl = false;
    const onData = (chunk) => {
      const text = chunk.toString();
      const match = text.match(/https:\/\/[a-zA-Z0-9.-]+\.lhr\.life/);
      if (match && !gotUrl) {
        gotUrl = true;
        saveTunnelUrl(match[0], 'localhost.run');
      }
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);

    proc.on('error', () => {
      console.log('[提示] 系统未找到 ssh.exe，请先使用局域网 IP 联机。');
    });
    proc.on('exit', () => {
      if (!gotUrl) {
        console.log('[提示] 备用隧道未能建立，请检查网络或使用局域网 IP 联机。');
      }
    });

    resolve(proc);
  });
}

function tryCloudflareTunnel(port) {
  return new Promise((resolve) => {
    if (!fs.existsSync(CLOUDFLARED_PATH)) {
      resolve({ ok: false, proc: null });
      return;
    }

    console.log('[2/3] 正在尝试 Cloudflare 临时公网隧道...');
    const proc = spawn(
      CLOUDFLARED_PATH,
      ['tunnel', '--url', `http://localhost:${port}`, '--no-autoupdate', '--protocol', 'http2'],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    );

    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!ok) {
        try { proc.kill(); } catch { /* ignore */ }
      }
      resolve({ ok, proc: ok ? proc : null });
    };

    const timer = setTimeout(() => {
      console.log('[提示] Cloudflare 隧道超时（10s），准备自动切换备用隧道...');
      finish(false);
    }, 10000);

    proc.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      const match = text.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/);
      if (match) {
        saveTunnelUrl(match[0], 'Cloudflare');
        finish(true);
        return;
      }
      if (text.includes('status 429')) {
        console.log('[提示] Cloudflare 返回 429 限流，将自动切换备用公网隧道...');
        finish(false);
      }
    });

    proc.on('exit', () => {
      if (!settled) {
        console.log('[提示] Cloudflare 隧道提前退出，将自动切换备用公网隧道...');
        finish(false);
      }
    });
  });
}

async function startPublicTunnel(port) {
  fs.mkdirSync(TOOLS_DIR, { recursive: true });
  try {
    if (fs.existsSync(TUNNEL_FILE)) fs.unlinkSync(TUNNEL_FILE);
  } catch {
    // ignore
  }

  if (!fs.existsSync(CLOUDFLARED_PATH)) {
    console.log('[2/3] 正在异步下载 cloudflared（不阻塞本地服务）...');
    const dlUrl = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe';
    try {
      await downloadFile(dlUrl, CLOUDFLARED_PATH);
    } catch {
      console.log('[提示] cloudflared 下载失败，直接使用备用隧道...');
    }
  }

  const cf = await tryCloudflareTunnel(port);
  if (cf.ok) return cf.proc;
  return await startLocalhostRunTunnel(port);
}

async function main() {
  process.title = 'AI vs Sukuna PvP Server';
  if (!fs.existsSync(path.join(ROOT_DIR, 'node_modules', 'ws'))) {
    console.log('[1/3] 正在安装依赖 ws ...');
    const res = spawnSync('npm.cmd', ['install', 'ws'], { cwd: ROOT_DIR, stdio: 'inherit', shell: true });
    if (res.status !== 0) {
      console.error('[错误] 依赖安装失败，请检查 Node.js 和网络连接。');
      process.exit(1);
    }
  }

  const port = await findFreePort(Number(process.env.PORT || 3000));
  if (port !== 3000) {
    console.log(`[提示] 端口 3000 已被占用，已自动切换至可用端口 ${port}！`);
  }

  console.log(`[3/3] 正在启动游戏联机服务器 (端口 ${port})...`);
  const serverProc = spawn(process.execPath, [path.join(__dirname, 'index.js')], {
    cwd: ROOT_DIR,
    env: { ...process.env, PORT: String(port) },
    stdio: 'inherit',
  });

  let tunnelProc = null;
  startPublicTunnel(port)
    .then((p) => { tunnelProc = p; })
    .catch(() => {});

  setTimeout(() => openBrowser(`http://localhost:${port}`), 1000);

  const cleanup = () => {
    try { serverProc.kill(); } catch { /* ignore */ }
    try { tunnelProc?.kill(); } catch { /* ignore */ }
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  serverProc.on('exit', (code) => {
    try { tunnelProc?.kill(); } catch { /* ignore */ }
    process.exit(code || 0);
  });
}

main();

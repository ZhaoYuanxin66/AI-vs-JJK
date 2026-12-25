import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { CHARACTERS } from './characters.js';
import { GameEngine } from './gameEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const REFS_DIR = path.join(ROOT_DIR, '参考图');
const RIG_CONFIGS_FILE = path.join(PUBLIC_DIR, 'js', 'rigConfigs.js');
const RIG_REQUIRED_IDS = ['deepseek', 'gemini', 'chatgpt', 'gojo', 'sukuna', 'yuji'];
const PORT = Number(process.env.PORT || 3000);
const TUNNEL_FILE = path.join(ROOT_DIR, 'tools', 'tunnel-url.txt');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

function getLanIps() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

function getTunnelUrl() {
  if (process.env.TUNNEL_URL) return process.env.TUNNEL_URL.trim();
  try {
    if (fs.existsSync(TUNNEL_FILE)) {
      const txt = fs.readFileSync(TUNNEL_FILE, 'utf-8').trim();
      const match = txt.match(/https:\/\/[^\s]+/);
      if (match) return match[0];
    }
  } catch {
    // ignore
  }
  return null;
}

function randomRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

// 静态资源 + API 服务器
const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  if (url.pathname === '/api/server-info') {
    const lanIps = getLanIps();
    const body = JSON.stringify({
      port: PORT,
      localUrl: `http://localhost:${PORT}`,
      lanUrls: lanIps.map((ip) => `http://${ip}:${PORT}`),
      tunnelUrl: getTunnelUrl(),
      roomsCount: rooms.size,
    });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(body);
    return;
  }

  if (url.pathname === '/api/characters') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(CHARACTERS));
    return;
  }

  // 骨骼调试台：读取当前 rigConfigs.js（动态 import 防缓存）
  if (url.pathname === '/api/rig-configs' && req.method === 'GET') {
    const fileUrl = `file://${RIG_CONFIGS_FILE.replace(/\\/g, '/')}?t=${Date.now()}`;
    import(fileUrl)
      .then((mod) => {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ configs: mod.RIG_CONFIGS, meta: mod.RIG_META }));
      })
      .catch((err) => {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      });
    return;
  }

  // 骨骼调试台：保存配置回 public/js/rigConfigs.js（限制请求体 <= 256KB）
  if (url.pathname === '/api/rig-configs' && req.method === 'POST') {
    const chunks = [];
    let totalBytes = 0;
    let aborted = false;
    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > 256 * 1024) {
        aborted = true;
        res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (aborted) return;
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
        const nextConfigs = body && body.configs;
        if (!nextConfigs || typeof nextConfigs !== 'object') {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: 'Missing configs object' }));
          return;
        }
        for (const id of RIG_REQUIRED_IDS) {
          if (!nextConfigs[id] || typeof nextConfigs[id] !== 'object') {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: `Missing character config: ${id}` }));
            return;
          }
        }
        const currentSrc = fs.readFileSync(RIG_CONFIGS_FILE, 'utf-8');
        const marker = 'export const RIG_CONFIGS = ';
        const idx = currentSrc.indexOf(marker);
        if (idx === -1) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: 'Cannot locate RIG_CONFIGS marker' }));
          return;
        }
        const header = currentSrc.slice(0, idx);
        const formatted = JSON.stringify(nextConfigs, null, 2);
        const updatedSrc = `${header}${marker}${formatted};\n`;
        fs.writeFileSync(RIG_CONFIGS_FILE, updatedSrc, 'utf-8');
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  // 只读映射 参考图/ 目录供 Rig Lab 特写模式原图对照（防目录穿越）
  if (url.pathname.startsWith('/refs/')) {
    const rel = decodeURIComponent(url.pathname.slice('/refs/'.length));
    const fullRefPath = path.resolve(REFS_DIR, rel);
    if (!fullRefPath.startsWith(REFS_DIR + path.sep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    fs.readFile(fullRefPath, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullRefPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      res.end(data);
    });
    return;
  }

  let filePath = url.pathname === '/' ? '/index.html' : url.pathname;
  filePath = decodeURIComponent(filePath);
  const fullPath = path.resolve(PUBLIC_DIR, `.${filePath}`);
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(fullPath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

// WebSocket 权威房间系统
const wss = new WebSocketServer({ server });
const rooms = new Map();

function send(ws, msg) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastRoomState(room) {
  const payload = {
    type: 'room_state',
    code: room.code,
    mode: room.mode,
    status: room.status, // 'lobby' | 'select' | 'playing'
    aiDifficulty: room.aiDifficulty,
    players: room.players.map((p, idx) =>
      p
        ? {
            idx,
            name: p.name,
            charId: p.charId,
            ready: p.ready,
            isAI: !!p.isAI,
            connected: p.isAI ? true : p.ws?.readyState === 1,
          }
        : null
    ),
  };
  for (const p of room.players) {
    if (p && !p.isAI) send(p.ws, payload);
  }
}

function createRoom(hostWs, mode = 'pvp', hostName = '玩家 1', aiDifficulty = 'normal') {
  let code = randomRoomCode();
  while (rooms.has(code)) code = randomRoomCode();

  const room = {
    code,
    mode, // 'pvp' | 'ai' | 'boss'
    status: mode === 'pvp' ? 'lobby' : 'select',
    aiDifficulty,
    players: [
      { ws: hostWs, name: hostName || '玩家 1', charId: 'deepseek', ready: false, isAI: false },
      mode === 'pvp'
        ? null
        : {
            ws: null,
            name: mode === 'boss' ? '宿傩·伏黑惠（十影）' : 'AI 对手',
            charId: mode === 'boss' ? 'sukuna' : 'gojo',
            ready: true,
            isAI: true,
          },
    ],
    engine: null,
    tickCounter: 0,
    lastTick: Date.now(),
  };

  rooms.set(code, room);
  hostWs.roomCode = code;
  hostWs.playerIdx = 0;
  send(hostWs, { type: 'joined', code, playerIdx: 0, mode });
  broadcastRoomState(room);
  return room;
}

function startMatch(room) {
  const p1 = room.players[0];
  const p2 = room.players[1];
  if (!p1 || !p2) return;

  room.status = 'playing';
  room.engine = new GameEngine({
    mode: room.mode,
    aiDifficulty: room.aiDifficulty,
    p1CharId: p1.charId,
    p2CharId: room.mode === 'boss' ? 'sukuna' : p2.charId,
  });
  room.tickCounter = 0;
  broadcastRoomState(room);
  for (const p of room.players) {
    if (p && !p.isAI) {
      send(p.ws, {
        type: 'match_started',
        state: room.engine.getSnapshot(),
      });
    }
  }
}

function cleanupPlayer(ws) {
  const code = ws.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  if (!room) return;

  const idx = ws.playerIdx;
  if (idx === 0 || idx === 1) {
    if (room.players[idx] && room.players[idx].ws === ws) {
      room.players[idx] = null;
    }
  }
  ws.roomCode = null;
  ws.playerIdx = -1;

  const activeHumans = room.players.filter((p) => p && !p.isAI);
  if (activeHumans.length === 0) {
    rooms.delete(code);
    return;
  }

  // 对手掉线时回到大厅提示
  room.engine = null;
  room.status = 'lobby';
  for (const p of activeHumans) {
    p.ready = false;
    send(p.ws, { type: 'opponent_left', message: '对手已离开房间' });
  }
  broadcastRoomState(room);
}

wss.on('connection', (ws) => {
  ws.roomCode = null;
  ws.playerIdx = -1;
  send(ws, { type: 'welcome', serverTime: Date.now() });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'create_room') {
      cleanupPlayer(ws);
      createRoom(ws, msg.mode || 'pvp', (msg.name || '玩家 1').slice(0, 14), msg.aiDifficulty || 'normal');
      return;
    }

    if (msg.type === 'join_room') {
      const code = String(msg.code || '').toUpperCase().trim();
      const room = rooms.get(code);
      if (!room) {
        send(ws, { type: 'error', message: `未找到房间 ${code}` });
        return;
      }
      if (room.mode !== 'pvp') {
        send(ws, { type: 'error', message: '该房间为单人模式，无法加入' });
        return;
      }
      const emptyIdx = room.players[0] ? (room.players[1] ? -1 : 1) : 0;
      if (emptyIdx === -1) {
        send(ws, { type: 'error', message: '房间已满（2/2）' });
        return;
      }
      cleanupPlayer(ws);
      room.players[emptyIdx] = {
        ws,
        name: (msg.name || `玩家 ${emptyIdx + 1}`).slice(0, 14),
        charId: emptyIdx === 1 ? 'sukuna' : 'deepseek',
        ready: false,
        isAI: false,
      };
      ws.roomCode = code;
      ws.playerIdx = emptyIdx;
      room.status = 'select';
      send(ws, { type: 'joined', code, playerIdx: emptyIdx, mode: room.mode });
      broadcastRoomState(room);
      return;
    }

    const room = ws.roomCode ? rooms.get(ws.roomCode) : null;
    if (!room) return;
    const player = room.players[ws.playerIdx];
    if (!player) return;

    if (msg.type === 'select_char') {
      if (CHARACTERS.some((c) => c.id === msg.charId)) {
        player.charId = msg.charId;
      }
      if (room.mode === 'ai' && msg.aiCharId && CHARACTERS.some((c) => c.id === msg.aiCharId)) {
        room.players[1].charId = msg.aiCharId;
      }
      if (msg.aiDifficulty) {
        room.aiDifficulty = msg.aiDifficulty === 'hard' ? 'hard' : 'normal';
      }
      broadcastRoomState(room);
      return;
    }

    if (msg.type === 'set_ready') {
      player.ready = !!msg.ready;
      broadcastRoomState(room);
      if (room.players[0]?.ready && room.players[1]?.ready) {
        startMatch(room);
      }
      return;
    }

    if (msg.type === 'input' && room.engine) {
      room.engine.setInput(ws.playerIdx, msg.input || {});
      return;
    }

    if (msg.type === 'rematch') {
      if (room.players[0] && room.players[1]) {
        startMatch(room);
      }
      return;
    }

    if (msg.type === 'back_to_select') {
      room.engine = null;
      room.status = 'select';
      if (room.players[0]) room.players[0].ready = false;
      if (room.players[1] && !room.players[1].isAI) room.players[1].ready = false;
      broadcastRoomState(room);
      return;
    }

    if (msg.type === 'leave_room') {
      cleanupPlayer(ws);
    }
  });

  ws.on('close', () => cleanupPlayer(ws));
});

// 60Hz 权威物理模拟 + 30Hz 状态广播
const TICK_MS = 1000 / 60;
setInterval(() => {
  for (const room of rooms.values()) {
    if (room.status !== 'playing' || !room.engine) continue;
    room.engine.step(TICK_MS / 1000);
    room.tickCounter += 1;
    if (room.tickCounter % 2 === 0) {
      const snap = room.engine.getSnapshot();
      const msg = JSON.stringify({ type: 'game_state', state: snap });
      for (const p of room.players) {
        if (p && !p.isAI && p.ws?.readyState === 1) {
          p.ws.send(msg);
        }
      }
    }
  }
}, TICK_MS);

server.listen(PORT, '0.0.0.0', () => {
  const lanIps = getLanIps();
  const tunnel = getTunnelUrl();
  console.log('\n======================================================');
  console.log('  《我打宿傩？真的假的？》联机服务已启动！');
  console.log('======================================================');
  console.log(`  本机访问 : http://localhost:${PORT}`);
  for (const ip of lanIps) {
    console.log(`  局域网   : http://${ip}:${PORT}`);
  }
  if (tunnel) {
    console.log(`  公网分享 : ${tunnel}`);
  }
  console.log('======================================================\n');
});

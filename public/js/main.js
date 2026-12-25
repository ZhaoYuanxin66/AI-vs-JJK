import { NetworkClient } from './network.js';
import { InputManager, KEY_LABELS, DEFAULT_KEYBINDS, formatKeyCode } from './input.js';
import { soundEngine } from './audio.js';
import { GameRenderer } from './renderer.js';

const net = new NetworkClient();
const input = new InputManager();
const canvas = document.getElementById('game-canvas');
const renderer = new GameRenderer(canvas);

let characters = [];
let charMap = {};
let roomState = null;
let myIdx = 0;
let myRoomCode = '';
let latestGameState = null;
let lastRenderedEventId = 0;
let lastMyDomainReady = false;
let aiPickTarget = 'p1'; // 'p1' | 'p2'
let listeningAction = null;

// ========== 工具 ==========
const $ = (id) => document.getElementById(id);

function showScreen(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  $(id).classList.add('active');
}

function showToast(msg, duration = 2200) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), duration);
}

async function pollTunnelUrl(triesLeft = 10) {
  if (triesLeft <= 0) return;
  setTimeout(async () => {
    try {
      const info = await (await fetch('/api/server-info')).json();
      renderServerInfo(info);
      if (!info.tunnelUrl) pollTunnelUrl(triesLeft - 1);
    } catch {
      // ignore
    }
  }, 3000);
}

async function loadInitialData() {
  try {
    const [charsRes, infoRes] = await Promise.all([
      fetch('/api/characters'),
      fetch('/api/server-info'),
    ]);
    characters = await charsRes.json();
    charMap = Object.fromEntries(characters.map((c) => [c.id, c]));
    renderRosterGrid();
    const info = await infoRes.json();
    renderServerInfo(info);
    if (!info.tunnelUrl) pollTunnelUrl(10);
  } catch (e) {
    showToast('连接服务器失败，请确认服务已启动');
  }

  // 若 URL 自带 ?room=XXXX，自动填充房间码
  const params = new URLSearchParams(location.search);
  const code = params.get('room');
  if (code) {
    $('join-code').value = code.toUpperCase();
    showToast(`已填入房间码 ${code.toUpperCase()}，点击「加入房间」即可开战！`, 3500);
  }
}

function renderServerInfo(info) {
  const box = $('server-urls');
  const rows = [];
  if (info.tunnelUrl) {
    rows.push({ label: '公网链接（异地朋友）', url: info.tunnelUrl });
  }
  for (const u of info.lanUrls || []) {
    rows.push({ label: '局域网链接（同一Wi-Fi）', url: u });
  }
  rows.push({ label: '本机地址', url: info.localUrl });

  box.innerHTML = rows
    .map(
      (r) => `
      <div class="share-url-row">
        <span>${r.label}：<code>${r.url}</code></span>
        <button class="btn-small" data-copy="${r.url}">复制</button>
      </div>`
    )
    .join('');

  box.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigator.clipboard?.writeText(btn.dataset.copy);
      showToast('已复制地址：' + btn.dataset.copy);
    });
  });
}

// ========== 大厅交互 ==========
async function ensureConnected() {
  try {
    await net.connect();
    soundEngine.ensureCtx();
    return true;
  } catch {
    showToast('WebSocket 连接失败，请刷新重试');
    return false;
  }
}

$('btn-create-pvp').addEventListener('click', async () => {
  if (!(await ensureConnected())) return;
  net.send({ type: 'create_room', mode: 'pvp', name: $('player-name').value.trim() || '玩家1' });
});

$('btn-create-boss').addEventListener('click', async () => {
  if (!(await ensureConnected())) return;
  net.send({ type: 'create_room', mode: 'boss', name: $('player-name').value.trim() || '玩家1', aiDifficulty: 'hard' });
});

$('btn-create-ai').addEventListener('click', async () => {
  if (!(await ensureConnected())) return;
  net.send({ type: 'create_room', mode: 'ai', name: $('player-name').value.trim() || '玩家1', aiDifficulty: 'normal' });
});

$('btn-join-room').addEventListener('click', async () => {
  const code = $('join-code').value.trim().toUpperCase();
  if (code.length < 4) {
    showToast('请输入完整的 4 位房间码');
    return;
  }
  if (!(await ensureConnected())) return;
  net.send({ type: 'join_room', code, name: $('player-name').value.trim() || '玩家2' });
});

$('btn-copy-invite').addEventListener('click', () => {
  const url = `${location.origin}/?room=${myRoomCode}`;
  navigator.clipboard?.writeText(url);
  showToast('已复制房间邀请链接：' + url);
});

$('btn-leave-room').addEventListener('click', () => {
  net.send({ type: 'leave_room' });
  roomState = null;
  latestGameState = null;
  showScreen('screen-lobby');
});

// ========== 选人界面 ==========
function renderRosterGrid() {
  const grid = $('roster-grid');
  grid.innerHTML = characters
    .map(
      (c) => `
      <div class="char-card" data-char-id="${c.id}">
        <img src="${c.portrait}" alt="${c.name}" />
        <div class="char-card-info">
          <span class="char-card-name">${c.name}</span>
          <span class="char-card-faction ${c.faction}">${c.factionLabel}</span>
        </div>
      </div>`
    )
    .join('');

  grid.querySelectorAll('.char-card').forEach((card) => {
    card.addEventListener('click', () => {
      if (!roomState) return;
      const charId = card.dataset.charId;
      if (roomState.mode === 'ai' && aiPickTarget === 'p2') {
        net.send({ type: 'select_char', aiCharId: charId });
      } else {
        net.send({ type: 'select_char', charId });
      }
    });
  });
}

function renderSkillList(ch) {
  return ['J', 'U', 'I', 'O', 'L']
    .map((k) => {
      const sk = ch.skills[k];
      const costText = sk.cost > 0 ? `${sk.cost}E` : 'FREE';
      return `<div class="skill-mini-item">
        <div class="skill-mini-top">
          <span><span class="skill-mini-key">${k}</span> ${sk.name}</span>
          <span class="skill-mini-cost">${costText}</span>
        </div>
        <div class="skill-mini-desc">${sk.desc}</div>
      </div>`;
    })
    .join('');
}

function updateSelectUI() {
  if (!roomState) return;
  $('display-room-code').textContent = roomState.code;
  const p1 = roomState.players[0];
  const p2 = roomState.players[1];

  if (roomState.mode === 'pvp') {
    $('ai-options-bar').classList.add('hidden');
    $('room-status-text').textContent = p1 && p2 ? '双方已就位，请选角并准备！' : '等待朋友通过邀请链接或房间码加入...';
  } else if (roomState.mode === 'boss') {
    $('ai-options-bar').classList.add('hidden');
    $('room-status-text').textContent = '我打宿傩？挑战 6000 HP 宿傩·伏黑惠（十影）！';
  } else {
    $('ai-options-bar').classList.remove('hidden');
    $('room-status-text').textContent = '单人人机 BO3，自由挑选你的与对手角色';
  }

  $('btn-diff-normal').classList.toggle('active', roomState.aiDifficulty === 'normal');
  $('btn-diff-hard').classList.toggle('active', roomState.aiDifficulty === 'hard');
  $('btn-pick-target-p1').classList.toggle('active', aiPickTarget === 'p1');
  $('btn-pick-target-p2').classList.toggle('active', aiPickTarget === 'p2');

  // 更新 P1 预览
  if (p1) {
    const ch1 = charMap[p1.charId] || characters[0];
    $('p1-player-name').textContent = p1.name;
    $('p1-preview-img').src = ch1.portrait;
    $('p1-preview-name').textContent = ch1.fullName;
    $('p1-preview-quote').textContent = `「${ch1.quotes.intro}」`;
    $('p1-skills-list').innerHTML = renderSkillList(ch1);
    $('p1-ready-badge').textContent = p1.ready ? '已准备 ✓' : '未准备';
    $('p1-ready-badge').classList.toggle('is-ready', p1.ready);
  }

  // 更新 P2 预览
  if (p2) {
    const ch2 = charMap[p2.charId] || characters[4];
    $('p2-player-name').textContent = p2.name;
    $('p2-preview-img').src = ch2.portrait;
    $('p2-preview-name').textContent = roomState.mode === 'boss' ? '宿傩·伏黑惠（6000 HP）' : ch2.fullName;
    $('p2-preview-quote').textContent = `「${ch2.quotes.intro}」`;
    $('p2-skills-list').innerHTML = renderSkillList(ch2);
    $('p2-ready-badge').textContent = p2.ready ? '已准备 ✓' : '未准备';
    $('p2-ready-badge').classList.toggle('is-ready', p2.ready);
  } else {
    $('p2-player-name').textContent = '等待加入...';
    $('p2-ready-badge').textContent = '等待加入';
    $('p2-ready-badge').classList.remove('is-ready');
  }

  // 卡片高亮
  document.querySelectorAll('.char-card').forEach((card) => {
    const id = card.dataset.charId;
    card.classList.toggle('selected-p1', p1?.charId === id);
    card.classList.toggle('selected-p2', p2?.charId === id);
    card.querySelectorAll('.card-badge').forEach((el) => el.remove());
    if (p1?.charId === id) {
      card.insertAdjacentHTML('beforeend', '<span class="card-badge badge-p1">P1</span>');
    }
    if (p2?.charId === id) {
      card.insertAdjacentHTML('beforeend', '<span class="card-badge badge-p2">P2</span>');
    }
  });

  const me = roomState.players[myIdx];
  $('btn-ready').textContent = me?.ready ? '取消准备' : '准备开战！';
  $('btn-ready').classList.toggle('is-ready', !!me?.ready);
}

$('btn-diff-normal').addEventListener('click', () => net.send({ type: 'select_char', aiDifficulty: 'normal' }));
$('btn-diff-hard').addEventListener('click', () => net.send({ type: 'select_char', aiDifficulty: 'hard' }));
$('btn-pick-target-p1').addEventListener('click', () => { aiPickTarget = 'p1'; updateSelectUI(); });
$('btn-pick-target-p2').addEventListener('click', () => { aiPickTarget = 'p2'; updateSelectUI(); });
$('btn-ready').addEventListener('click', () => {
  const me = roomState?.players[myIdx];
  if (!me) return;
  net.send({ type: 'set_ready', ready: !me.ready });
});

// ========== 战斗 HUD 更新 ==========
function updateBattleHUD(state) {
  const p1 = state.fighters[0];
  const p2 = state.fighters[1];
  const ch1 = charMap[p1.charId];
  const ch2 = charMap[p2.charId];

  $('hud-p1-img').src = ch1?.portrait || '';
  $('hud-p2-img').src = ch2?.portrait || '';
  $('hud-p1-name').textContent = p1.name;
  $('hud-p2-name').textContent = p2.name;
  $('hud-p1-hp-text').textContent = `${p1.hp} / ${p1.maxHp}`;
  $('hud-p2-hp-text').textContent = `${p2.hp} / ${p2.maxHp}`;
  $('hud-p1-hp-bar').style.width = `${Math.max(0, (p1.hp / p1.maxHp) * 100)}%`;
  $('hud-p2-hp-bar').style.width = `${Math.max(0, (p2.hp / p2.maxHp) * 100)}%`;

  $('hud-p1-energy').innerHTML = Array.from({ length: 10 }, (_, i) => `<div class="energy-cell ${p1.energy >= i + 1 ? 'filled' : ''}"></div>`).join('');
  $('hud-p2-energy').innerHTML = Array.from({ length: 10 }, (_, i) => `<div class="energy-cell ${p2.energy >= i + 1 ? 'filled' : ''}"></div>`).join('');

  $('hud-p1-rounds').innerHTML = [0, 1].map((i) => `<span class="round-dot ${state.scores[0] > i ? 'won' : ''}"></span>`).join('');
  $('hud-p2-rounds').innerHTML = [0, 1].map((i) => `<span class="round-dot ${state.scores[1] > i ? 'won' : ''}"></span>`).join('');

  $('hud-p1-domain-pill').classList.toggle('hidden', !p1.domainReady);
  $('hud-p2-domain-pill').classList.toggle('hidden', !p2.domainReady);

  $('hud-round-label').textContent = state.mode === 'boss' ? 'BOSS 战' : `ROUND ${state.round}`;
  $('hud-timer').textContent = String(state.roundTimer);

  // 底部自己角色技能冷却条
  const me = state.fighters[myIdx];
  if (me.domainReady && !lastMyDomainReady) {
    soundEngine.playEvent({ type: 'domain_ready' });
  }
  lastMyDomainReady = !!me.domainReady;
  const myCh = charMap[me.charId];
  if (myCh) {
    const keys = [
      { bind: 'attack', key: 'J', name: myCh.skills.J.name, cost: 0, cd: 0, isDomain: false },
      { bind: 'dash', key: 'K', name: '闪避', cost: 0, cd: 0, isDomain: false },
      { bind: 'skillU', key: 'U', name: myCh.skills.U.name, cost: myCh.skills.U.cost, cd: me.cds.U, isDomain: false },
      { bind: 'skillI', key: 'I', name: myCh.skills.I.name, cost: myCh.skills.I.cost, cd: me.cds.I, isDomain: false },
      { bind: 'skillO', key: 'O', name: myCh.skills.O.name, cost: myCh.skills.O.cost, cd: me.cds.O, isDomain: false },
      { bind: 'domain', key: 'L', name: myCh.skills.L.name, cost: myCh.skills.L.cost, cd: me.cds.L, isDomain: true },
    ];
    $('skill-dock').innerHTML = keys
      .map((s) => {
        const ready = s.cd <= 0 && me.energy >= s.cost;
        const domainClass = s.isDomain && ready ? 'domain-ready' : '';
        return `<div class="dock-skill ${ready ? 'ready' : 'on-cd'} ${domainClass}">
          <span class="dock-key">${formatKeyCode(input.keybinds[s.bind])}</span>
          <span class="dock-name">${s.name}</span>
          <span class="dock-cost">${s.cd > 0 ? s.cd.toFixed(1) + 's' : s.isDomain && ready ? '就绪!' : s.cost > 0 ? s.cost + 'E' : 'FREE'}</span>
        </div>`;
      })
      .join('');
  }

  // 结算浮层
  const overlay = $('match-end-overlay');
  if (state.phase === 'match_end') {
    const winIdx = state.winnerIdx >= 0 ? state.winnerIdx : 0;
    const winner = state.fighters[winIdx];
    const winCh = charMap[winner.charId];
    const myCh = charMap[me.charId];
    const isWin = winIdx === myIdx;
    const tagEl = $('result-tag');
    tagEl.textContent = isWin ? 'VICTORY · 胜利！' : 'DEFEAT · 惜败';
    tagEl.classList.toggle('is-win', isWin);
    tagEl.classList.toggle('is-lose', !isWin);
    $('result-portrait').src = (isWin ? winCh : myCh)?.portrait || '';
    $('result-title').textContent = isWin ? `${me.name} 获胜！` : `惜败于 ${winner.name}`;
    $('result-quote').textContent = isWin ? `「${winCh?.quotes.win}」` : `「${myCh?.quotes.lose}」`;
    overlay.classList.remove('hidden');
  } else {
    overlay.classList.add('hidden');
  }
}

$('btn-rematch').addEventListener('click', () => {
  $('match-end-overlay').classList.add('hidden');
  net.send({ type: 'rematch' });
});
$('btn-back-select').addEventListener('click', () => {
  $('match-end-overlay').classList.add('hidden');
  net.send({ type: 'back_to_select' });
});
$('btn-back-lobby').addEventListener('click', () => {
  $('match-end-overlay').classList.add('hidden');
  net.send({ type: 'leave_room' });
  latestGameState = null;
  showScreen('screen-lobby');
});
$('btn-exit-battle').addEventListener('click', () => {
  net.send({ type: 'back_to_select' });
});

// ========== 音乐开关 & 键位设置 ==========
function syncBgmLabels() {
  const on = soundEngine.enabled;
  $('btn-toggle-bgm-lobby').textContent = `🔊 氛围音效：${on ? '开' : '关'}`;
  $('btn-toggle-bgm-battle').textContent = on ? '🔊' : '🔇';
}
$('btn-toggle-bgm-lobby').addEventListener('click', () => { soundEngine.toggle(); syncBgmLabels(); });
$('btn-toggle-bgm-battle').addEventListener('click', () => { soundEngine.toggle(); syncBgmLabels(); });

function openKeysModal() {
  input.listening = false;
  renderKeybindList();
  $('keys-modal').classList.remove('hidden');
}
function closeKeysModal() {
  listeningAction = null;
  input.listening = true;
  $('keys-modal').classList.add('hidden');
}
function renderKeybindList() {
  $('keybind-list').innerHTML = Object.keys(DEFAULT_KEYBINDS)
    .map(
      (action) => `
      <div class="keybind-item">
        <span>${KEY_LABELS[action]}</span>
        <button class="keybind-btn ${listeningAction === action ? 'listening' : ''}" data-action="${action}">
          ${listeningAction === action ? '按键...' : formatKeyCode(input.keybinds[action])}
        </button>
      </div>`
    )
    .join('');

  $('keybind-list').querySelectorAll('.keybind-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      listeningAction = btn.dataset.action;
      renderKeybindList();
    });
  });
}
window.addEventListener('keydown', (e) => {
  if (!listeningAction) return;
  e.preventDefault();
  input.saveKeybinds({ ...input.keybinds, [listeningAction]: e.code });
  listeningAction = null;
  renderKeybindList();
});

$('btn-open-keys-lobby').addEventListener('click', openKeysModal);
$('btn-open-keys-select').addEventListener('click', openKeysModal);
$('btn-close-keys').addEventListener('click', closeKeysModal);
$('btn-reset-keys').addEventListener('click', () => { input.resetKeybinds(); renderKeybindList(); });

// ========== 网络消息绑定 ==========
net.on('joined', (msg) => {
  myRoomCode = msg.code;
  myIdx = msg.playerIdx;
  showScreen('screen-select');
});

net.on('room_state', (msg) => {
  roomState = msg;
  if (msg.status === 'lobby' || msg.status === 'select') {
    latestGameState = null;
    showScreen('screen-select');
    updateSelectUI();
  }
});

net.on('match_started', (msg) => {
  latestGameState = msg.state;
  lastRenderedEventId = 0;
  showScreen('screen-battle');
  soundEngine.startBgm();
  updateBattleHUD(msg.state);
});

net.on('game_state', (msg) => {
  latestGameState = msg.state;
  if (msg.state.events) {
    for (const ev of msg.state.events) {
      if (ev.id > lastRenderedEventId) {
        soundEngine.playEvent(ev);
        lastRenderedEventId = ev.id;
      }
    }
  }
  updateBattleHUD(msg.state);
});

net.on('opponent_left', (msg) => showToast(msg.message));
net.on('error', (msg) => showToast(msg.message));

// 输入实时同步给服务端（变更即时发送 + 30Hz 心跳同步防止丢包与卡键）
input.onChange = (inpState) => {
  if (latestGameState && $('screen-battle').classList.contains('active')) {
    net.send({ type: 'input', input: inpState });
  }
};
setInterval(() => {
  if (latestGameState && $('screen-battle').classList.contains('active')) {
    net.send({ type: 'input', input: input.getState() });
  }
}, 33);

// 60fps 渲染循环
let startTs = performance.now();
function loop(now) {
  const t = (now - startTs) / 1000;
  if ($('screen-battle').classList.contains('active')) {
    renderer.render(latestGameState, t);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

loadInitialData();

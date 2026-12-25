import {
  RIG_CHAR_IDS,
  RIG_PART_NAMES,
  RIG_META,
  RIG_CONFIGS,
  createRigCache,
  isRigReady,
  drawRiggedCharacter,
} from './rigSystem.js';

const HITBOX_W = 56;
const HITBOX_H = 92;

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const rigs = createRigCache();

const state = {
  viewMode: 'lineup', // 'lineup' | 'grid' | 'closeup'
  closeupCharId: 'deepseek',
  editCharId: 'deepseek',
  action: 'bind',
  playing: true,
  speed: 1,
  simTime: 0,
  scrubPhase: 0,
  facing: 1,
  bgMode: 'checker', // 'checker' | 'stage' | 'light'
  showRuler: true,
  showHitbox: false,
  showPivots: false,
  showBounds: false,
  partVisibility: {
    tail: true, backHair: true, farArm: true, farLeg: true,
    nearLeg: true, body: true, headFront: true, nearArm: true,
  },
  // 相机平移与缩放
  panX: 0,
  panY: 0,
  zoom: 1,
  // 运行时可编辑副本 + 服务端已保存基准
  configs: structuredClone(RIG_CONFIGS),
  savedConfigs: structuredClone(RIG_CONFIGS),
  hitRects: [],
};

function showToast(msg, isErr = false) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast show' + (isErr ? ' err' : '');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { el.className = 'toast'; }, 2400);
}

// 从服务端拉取最新磁盘上的 rigConfigs（确保刷新不丢刚保存的值）
async function syncLatestConfigs() {
  try {
    const res = await fetch(`/api/rig-configs?t=${Date.now()}`);
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.configs) {
      state.configs = structuredClone(data.configs);
      state.savedConfigs = structuredClone(data.configs);
      buildDrawerControls();
    }
  } catch {
    // 离线降级用静态 import
  }
}

function populateCharSelects() {
  const s1 = document.getElementById('closeup-char-select');
  const s2 = document.getElementById('edit-char-select');
  for (const id of RIG_CHAR_IDS) {
    const m = RIG_META[id];
    const opt1 = document.createElement('option');
    opt1.value = id; opt1.textContent = `${m.name} (${id})`;
    s1.appendChild(opt1);
    const opt2 = opt1.cloneNode(true);
    s2.appendChild(opt2);
  }
  s1.value = state.closeupCharId;
  s2.value = state.editCharId;
  s1.addEventListener('change', () => {
    state.closeupCharId = s1.value;
    state.editCharId = s1.value;
    s2.value = s1.value;
    updateRefPanel();
    buildDrawerControls();
  });
  s2.addEventListener('change', () => {
    state.editCharId = s2.value;
    if (state.viewMode === 'closeup') {
      state.closeupCharId = s2.value;
      s1.value = s2.value;
      updateRefPanel();
    }
    buildDrawerControls();
  });
}

function updateRefPanel() {
  const panel = document.getElementById('ref-panel');
  const open = state.viewMode === 'closeup';
  panel.classList.toggle('open', open);
  document.getElementById('char-select-group').style.display = open ? 'flex' : 'none';
  if (!open) return;

  const id = state.closeupCharId;
  const meta = RIG_META[id];
  document.getElementById('ref-char-label').textContent = meta.fullName;
  document.getElementById('ref-portrait').src = meta.portrait;
  document.getElementById('ref-sheet').src = meta.refSheet;

  const grid = document.getElementById('ref-parts-grid');
  grid.innerHTML = '';
  for (const part of RIG_PART_NAMES) {
    const tile = document.createElement('div');
    tile.className = 'part-tile';
    const img = document.createElement('img');
    img.src = `/assets/rigs/${id}/${part}.png?v=${Date.now()}`;
    const label = document.createElement('span');
    label.textContent = part;
    tile.append(img, label);
    grid.appendChild(tile);
  }
}

// 计算当前角色的实际最高像素（近似头部顶端到脚底地面线）
function estimateCharHeight(charId) {
  const cfg = state.configs[charId];
  const rig = rigs[charId];
  if (!cfg || !rig || !isRigReady(rigs, charId)) return 0;
  const headTop = cfg.body.y + cfg.head.y - cfg.head.h * cfg.head.ay;
  return Math.round(Math.abs(headTop));
}

function buildFighterState(charId, idx) {
  let actionOverride = state.action;
  let animPhase;
  if (state.action === 'combo') {
    const cycleDur = 1.1;
    const t = state.playing ? state.simTime % cycleDur : state.scrubPhase * cycleDur;
    if (t < 0.32) { actionOverride = 'atk1'; animPhase = t / 0.32; }
    else if (t < 0.64) { actionOverride = 'atk2'; animPhase = (t - 0.32) / 0.32; }
    else { actionOverride = 'atk3'; animPhase = (t - 0.64) / 0.46; }
  } else if (state.action === 'atk1' || state.action === 'atk2' || state.action === 'atk3') {
    const dur = state.action === 'atk3' ? 0.42 : 0.28;
    animPhase = state.playing ? (state.simTime % (dur + 0.14)) / (dur + 0.14) : state.scrubPhase;
    animPhase = Math.min(1, animPhase);
  }
  return {
    idx,
    charId,
    facing: state.facing,
    grounded: actionOverride !== 'jump_up' && actionOverride !== 'jump_fall',
    actionOverride,
    animPhase,
  };
}

function drawBackground(w, h) {
  if (state.bgMode === 'light') {
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#cbd5e1';
    const sz = 20;
    for (let y = 0; y < h; y += sz) {
      for (let x = (Math.floor(y / sz) % 2) * sz; x < w; x += sz * 2) {
        ctx.fillRect(x, y, sz, sz);
      }
    }
    return;
  }
  if (state.bgMode === 'stage') {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0f0a22');
    g.addColorStop(0.65, '#1d143d');
    g.addColorStop(1, '#120c28');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    return;
  }
  // 默认：中灰棋盘格（黑衣白发都能清晰辨识！）
  ctx.fillStyle = '#333944';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#292e37';
  const sz = 22;
  for (let y = 0; y < h; y += sz) {
    for (let x = (Math.floor(y / sz) % 2) * sz; x < w; x += sz * 2) {
      ctx.fillRect(x, y, sz, sz);
    }
  }
}

function drawHitbox(x, y, scale) {
  ctx.save();
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
  ctx.fillStyle = 'rgba(250, 204, 21, 0.10)';
  ctx.lineWidth = Math.max(1, 1.5 / scale);
  ctx.setLineDash([4, 3]);
  ctx.fillRect(x - HITBOX_W / 2, y - HITBOX_H, HITBOX_W, HITBOX_H);
  ctx.strokeRect(x - HITBOX_W / 2, y - HITBOX_H, HITBOX_W, HITBOX_H);
  ctx.restore();
}

function drawRulerLines(x0, x1, groundY, scale, compact = false) {
  const isLight = state.bgMode === 'light';
  const marks = compact ? [0, 50, 92, 110] : [0, 50, 92, 100, 110, 120];
  ctx.save();
  for (const m of marks) {
    const y = groundY - m;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    if (m === 0) {
      ctx.strokeStyle = isLight ? '#0284c7' : '#38bdf8';
      ctx.lineWidth = Math.max(1.5, 2 / scale);
      ctx.setLineDash([]);
    } else if (m === 92) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
      ctx.lineWidth = Math.max(1, 1.2 / scale);
      ctx.setLineDash([6, 4]);
    } else {
      ctx.strokeStyle = isLight ? 'rgba(15,23,42,0.18)' : 'rgba(255,255,255,0.14)';
      ctx.lineWidth = Math.max(0.8, 1 / scale);
      ctx.setLineDash([3, 4]);
    }
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.font = `bold ${Math.max(7, (compact ? 8 : 10) / Math.min(scale, 1.5))}px Consolas, monospace`;
    ctx.fillStyle = m === 0 ? (isLight ? '#0369a1' : '#7dd3fc') : (m === 92 ? '#facc15' : (isLight ? '#475569' : '#94a3b8'));
    ctx.textAlign = 'left';
    const label = m === 92 ? (compact ? '92' : '92px (碰撞盒顶)') : `${m}${compact ? '' : 'px'}`;
    ctx.fillText(label, x0 + 4, y - 3);
  }
  ctx.restore();
}

function drawCharacterLabel(x, y, charId, isSelected) {
  const isLight = state.bgMode === 'light';
  const meta = RIG_META[charId];
  const h = estimateCharHeight(charId);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
  ctx.fillStyle = isSelected ? '#fde047' : (isLight ? '#0f172a' : '#f1f5f9');
  ctx.fillText(meta.name, x, y + 18);
  ctx.font = '10px Consolas, monospace';
  ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
  ctx.fillText(`${charId} · ${h}px`, x, y + 32);
  ctx.restore();
}

function drawGroundShadow(x, y) {
  ctx.save();
  ctx.fillStyle = state.bgMode === 'light' ? 'rgba(15,23,42,0.18)' : 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.ellipse(x, y + 2, 28, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function renderFrame() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const cw = Math.max(100, Math.floor(rect.width));
  const ch = Math.max(100, Math.floor(rect.height));
  if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  drawBackground(cw, ch);
  state.hitRects = [];

  const t = state.playing ? state.simTime : state.scrubPhase * 1.2;
  const drawOpts = {
    partVisibility: state.partVisibility,
    showPivots: state.showPivots,
    showBounds: state.showBounds,
  };

  if (state.viewMode === 'lineup') {
    const baseScale = Math.min(2.15, Math.max(1.25, (cw - 80) / 880));
    const scale = baseScale * state.zoom;
    const spacing = 128;
    const worldW = spacing * 5 + 180;
    const groundY = ch * 0.68 + state.panY;
    const centerX = cw * 0.5 + state.panX;

    ctx.save();
    ctx.translate(centerX, groundY);
    ctx.scale(scale, scale);

    if (state.showRuler) {
      drawRulerLines(-worldW * 0.5, worldW * 0.5, 0, scale);
    }

    RIG_CHAR_IDS.forEach((charId, idx) => {
      const cx = (idx - 2.5) * spacing;
      drawGroundShadow(cx, 0);
      if (state.showHitbox) drawHitbox(cx, 0, scale);

      if (isRigReady(rigs, charId)) {
        ctx.save();
        ctx.translate(cx, 0);
        ctx.scale(state.facing, 1);
        drawRiggedCharacter(ctx, rigs, charId, buildFighterState(charId, idx), t, {
          ...drawOpts,
          configOverride: state.configs[charId],
        });
        ctx.restore();
      }
      drawCharacterLabel(cx, 4, charId, state.editCharId === charId);

      // 记录屏幕空间点击区域（点击进入特写）
      const sx = centerX + cx * scale;
      const sy = groundY - 60 * scale;
      state.hitRects.push({ charId, x: sx - 55 * scale, y: sy - 75 * scale, w: 110 * scale, h: 165 * scale });
    });

    ctx.restore();
  } else if (state.viewMode === 'grid') {
    const cols = 3;
    const rows = 2;
    const cellW = cw / cols;
    const cellH = ch / rows;
    const scale = Math.min(2.3, Math.max(1.25, Math.min(cellW / 160, cellH / 165))) * state.zoom;

    RIG_CHAR_IDS.forEach((charId, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x0 = col * cellW;
      const y0 = row * cellH;
      const cx = x0 + cellW * 0.5 + state.panX * 0.35;
      const gy = y0 + cellH * 0.78 + state.panY * 0.35;

      // 格子边框
      ctx.save();
      ctx.strokeStyle = state.editCharId === charId ? '#38bdf8' : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = state.editCharId === charId ? 2 : 1;
      ctx.strokeRect(x0 + 4, y0 + 4, cellW - 8, cellH - 8);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(x0 + 4, y0 + 4, cellW - 8, cellH - 8);
      ctx.clip();

      ctx.translate(cx, gy);
      ctx.scale(scale, scale);

      if (state.showRuler) drawRulerLines(-72, 72, 0, scale, true);
      drawGroundShadow(0, 0);
      if (state.showHitbox) drawHitbox(0, 0, scale);

      if (isRigReady(rigs, charId)) {
        ctx.save();
        ctx.scale(state.facing, 1);
        drawRiggedCharacter(ctx, rigs, charId, buildFighterState(charId, idx), t, {
          ...drawOpts,
          configOverride: state.configs[charId],
        });
        ctx.restore();
      }
      ctx.restore();

      // 左上角角色名 + 像素高
      ctx.save();
      ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = state.bgMode === 'light' ? '#0f172a' : '#f1f5f9';
      ctx.fillText(`${RIG_META[charId].name} (${charId})`, x0 + 14, y0 + 24);
      ctx.font = '11px Consolas, monospace';
      ctx.fillStyle = state.bgMode === 'light' ? '#475569' : '#94a3b8';
      ctx.fillText(`${estimateCharHeight(charId)}px`, x0 + cellW - 50, y0 + 24);
      ctx.restore();

      state.hitRects.push({ charId, x: x0 + 4, y: y0 + 4, w: cellW - 8, h: cellH - 8 });
    });
  } else {
    // 3x 特写精检：同屏并排展示 朝右 → 与 ← 朝左 镜像对比
    const charId = state.closeupCharId;
    const scale = Math.min(3.8, Math.max(1.8, ch / 170)) * state.zoom;
    const gy = ch * 0.74 + state.panY;
    const leftX = cw * 0.31 + state.panX;
    const rightX = cw * 0.69 + state.panX;

    ctx.save();
    ctx.translate(0, gy);
    if (state.showRuler) {
      ctx.save();
      ctx.scale(1, scale);
      // 手动按屏幕坐标画标尺避免字太大
      ctx.restore();
      const marks = [0, 50, 92, 100, 110, 120];
      for (const m of marks) {
        const py = -m * scale;
        ctx.beginPath();
        ctx.moveTo(20, py);
        ctx.lineTo(cw - 20, py);
        ctx.strokeStyle = m === 0 ? '#38bdf8' : m === 92 ? 'rgba(250,204,21,0.55)' : 'rgba(255,255,255,0.12)';
        ctx.lineWidth = m === 0 ? 2 : 1;
        ctx.setLineDash(m === 0 ? [] : [4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = '11px Consolas, monospace';
        ctx.fillStyle = m === 0 ? '#7dd3fc' : m === 92 ? '#facc15' : '#94a3b8';
        ctx.fillText(`${m}px`, 24, py - 4);
      }
    }
    ctx.restore();

    const sides = [
      { x: leftX, facing: 1, tag: '朝右 (+X)' },
      { x: rightX, facing: -1, tag: '朝左 (-X 镜像)' },
    ];
    for (const s of sides) {
      ctx.save();
      ctx.translate(s.x, gy);
      ctx.scale(scale, scale);
      drawGroundShadow(0, 0);
      if (state.showHitbox) drawHitbox(0, 0, scale);
      if (isRigReady(rigs, charId)) {
        ctx.save();
        ctx.scale(s.facing, 1);
        drawRiggedCharacter(ctx, rigs, charId, buildFighterState(charId, 0), t, {
          ...drawOpts,
          configOverride: state.configs[charId],
        });
        ctx.restore();
      }
      ctx.restore();

      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = state.bgMode === 'light' ? '#0f172a' : '#e2e8f0';
      ctx.fillText(`${RIG_META[charId].name} · ${s.tag}`, s.x, gy + 28);
      ctx.restore();
    }
  }
}

let lastTs = performance.now();
function loop(ts) {
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
  lastTs = ts;
  if (state.playing) {
    state.simTime += dt * state.speed;
    const p = (state.simTime % 1.2) / 1.2;
    state.scrubPhase = p;
    document.getElementById('scrubber').value = p.toFixed(3);
    document.getElementById('time-readout').textContent = state.simTime.toFixed(2);
  }
  renderFrame();
  requestAnimationFrame(loop);
}

// ==================== 交互与参数微调抽屉 ====================
function buildDrawerControls() {
  const body = document.getElementById('drawer-body');
  const cfg = state.configs[state.editCharId];
  body.innerHTML = '';

  const partLabels = {
    body: '躯干 body (父节点)',
    head: '头部 head',
    nearArm: '近侧手臂 nearArm (-X前层)',
    farArm: '远侧手臂 farArm (+X后层)',
    nearLeg: '近侧腿 nearLeg (-X)',
    farLeg: '远侧腿 farLeg (+X)',
    tail: '尾/光环 tail',
  };
  const paramSpecs = {
    x: { min: -40, max: 40, step: 0.5 },
    y: { min: -90, max: 40, step: 0.5 },
    h: { min: 10, max: 110, step: 0.5 },
    ax: { min: 0, max: 1, step: 0.01 },
    ay: { min: 0, max: 1, step: 0.01 },
    baseRot: { min: -1.6, max: 1.6, step: 0.02 },
    aspect: { min: 0.7, max: 1.4, step: 0.01 },
    chinClipY: { min: 0.35, max: 0.95, step: 0.01 },
    sideClipY: { min: 0.45, max: 1.0, step: 0.01 },
    chinArchW: { min: 0.15, max: 0.85, step: 0.01 },
  };

  for (const partKey of ['body', 'head', 'nearArm', 'farArm', 'nearLeg', 'farLeg', 'tail']) {
    const p = cfg[partKey];
    const det = document.createElement('details');
    det.className = 'part-section';
    det.open = partKey === 'body' || partKey === 'head' || partKey === 'nearArm';
    const sum = document.createElement('summary');
    sum.innerHTML = `<span>${partLabels[partKey]}</span><span>▾</span>`;
    det.appendChild(sum);

    const keys = ['x', 'y', 'h', 'ax', 'ay', 'baseRot', 'aspect'];
    if (partKey === 'head' && p.hasBackHair) {
      keys.push('chinClipY', 'sideClipY', 'chinArchW');
    }
    for (const k of keys) {
      const spec = paramSpecs[k];
      const val = p[k] ?? (k === 'aspect' ? 1 : 0);
      const row = document.createElement('div');
      row.className = 'param-row';
      const lbl = document.createElement('label');
      lbl.textContent = k;
      const rng = document.createElement('input');
      rng.type = 'range'; rng.min = spec.min; rng.max = spec.max; rng.step = spec.step; rng.value = val;
      const num = document.createElement('input');
      num.type = 'number'; num.step = spec.step; num.value = val;

      const apply = (v) => {
        const parsed = Number(v);
        if (!Number.isFinite(parsed)) return;
        p[k] = Math.round(parsed * 1000) / 1000;
        rng.value = p[k];
        num.value = p[k];
      };
      rng.addEventListener('input', () => apply(rng.value));
      num.addEventListener('input', () => apply(num.value));
      row.append(lbl, rng, num);
      det.appendChild(row);
    }

    if (partKey === 'nearArm' || partKey === 'farArm' || partKey === 'tail') {
      const chk = document.createElement('label');
      chk.className = 'param-check';
      const inp = document.createElement('input');
      inp.type = 'checkbox';
      inp.checked = Boolean(p.flipX);
      inp.addEventListener('change', () => { p.flipX = inp.checked; });
      chk.append(inp, document.createTextNode('水平镜像 flipX'));
      det.appendChild(chk);
    }
    body.appendChild(det);
  }
}

// 顶栏事件绑定
document.querySelectorAll('#view-group button').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.viewMode = btn.dataset.view;
    state.panX = 0; state.panY = 0; state.zoom = 1;
    document.querySelectorAll('#view-group button').forEach((b) => b.classList.toggle('active', b === btn));
    updateRefPanel();
  });
});

document.querySelectorAll('#bg-group button').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.bgMode = btn.dataset.bg;
    document.querySelectorAll('#bg-group button').forEach((b) => b.classList.toggle('active', b === btn));
  });
});

document.querySelectorAll('#action-group button').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.action = btn.dataset.action;
    document.querySelectorAll('#action-group button').forEach((b) => b.classList.toggle('active', b === btn));
  });
});

document.getElementById('btn-flip').addEventListener('click', (e) => {
  state.facing = -state.facing;
  e.target.textContent = state.facing > 0 ? '朝右 →' : '← 朝左';
});

document.getElementById('btn-reset-view').addEventListener('click', () => {
  state.panX = 0; state.panY = 0; state.zoom = 1;
});

document.getElementById('btn-play').addEventListener('click', (e) => {
  state.playing = !state.playing;
  e.target.textContent = state.playing ? '⏸ 暂停' : '▶ 播放';
  e.target.classList.toggle('active', state.playing);
});

document.getElementById('speed-select').addEventListener('change', (e) => {
  state.speed = Number(e.target.value) || 1;
});

document.getElementById('scrubber').addEventListener('input', (e) => {
  state.playing = false;
  const playBtn = document.getElementById('btn-play');
  playBtn.textContent = '▶ 播放';
  playBtn.classList.remove('active');
  state.scrubPhase = Number(e.target.value);
  state.simTime = state.scrubPhase * 1.2;
  document.getElementById('time-readout').textContent = state.simTime.toFixed(2);
});

function bindToggle(id, key) {
  document.getElementById(id).addEventListener('click', (e) => {
    state[key] = !state[key];
    e.target.classList.toggle('active', state[key]);
  });
}
bindToggle('tog-ruler', 'showRuler');
bindToggle('tog-hitbox', 'showHitbox');
bindToggle('tog-pivots', 'showPivots');
bindToggle('tog-bounds', 'showBounds');

document.querySelectorAll('.layer-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const layer = btn.dataset.layer;
    state.partVisibility[layer] = !state.partVisibility[layer];
    btn.classList.toggle('off', !state.partVisibility[layer]);
  });
});

document.getElementById('btn-toggle-drawer').addEventListener('click', (e) => {
  const dr = document.getElementById('drawer');
  const open = !dr.classList.contains('open');
  dr.classList.toggle('open', open);
  e.target.classList.toggle('active', open);
  e.target.textContent = open ? '✕ 收起参数微调' : '⚙ 展开参数微调';
});

document.getElementById('btn-save').addEventListener('click', async () => {
  try {
    const res = await fetch('/api/rig-configs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ configs: state.configs }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
    state.savedConfigs = structuredClone(state.configs);
    showToast('已保存到 public/js/rigConfigs.js！刷新游戏局内即刻生效');
  } catch (err) {
    showToast('保存失败: ' + err.message, true);
  }
});

document.getElementById('btn-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(JSON.stringify(state.configs[state.editCharId], null, 2));
    showToast(`已复制 ${state.editCharId} 的 JSON 配置`);
  } catch {
    showToast('复制失败，请检查剪贴板权限', true);
  }
});

document.getElementById('btn-revert').addEventListener('click', () => {
  state.configs[state.editCharId] = structuredClone(state.savedConfigs[state.editCharId]);
  buildDrawerControls();
  showToast(`已还原 ${state.editCharId} 到已保存版本`);
});

// 画布拖拽平移 / 滚轮缩放 / 点击角色进入 3x 特写
let dragging = false;
let dragMoved = false;
let downX = 0, downY = 0, startPanX = 0, startPanY = 0;

canvas.addEventListener('mousedown', (e) => {
  dragging = true;
  dragMoved = false;
  downX = e.clientX; downY = e.clientY;
  startPanX = state.panX; startPanY = state.panY;
});

window.addEventListener('mousemove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - downX;
  const dy = e.clientY - downY;
  if (Math.hypot(dx, dy) > 4) dragMoved = true;
  state.panX = startPanX + dx;
  state.panY = startPanY + dy;
});

window.addEventListener('mouseup', (e) => {
  if (!dragging) return;
  dragging = false;
  if (!dragMoved && state.viewMode !== 'closeup') {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const hit = state.hitRects.find((r) => mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h);
    if (hit) {
      state.closeupCharId = hit.charId;
      state.editCharId = hit.charId;
      document.getElementById('closeup-char-select').value = hit.charId;
      document.getElementById('edit-char-select').value = hit.charId;
      state.viewMode = 'closeup';
      state.panX = 0; state.panY = 0; state.zoom = 1;
      document.querySelectorAll('#view-group button').forEach((b) => b.classList.toggle('active', b.dataset.view === 'closeup'));
      updateRefPanel();
      buildDrawerControls();
    }
  }
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.12 : 0.89;
  state.zoom = Math.max(0.45, Math.min(4.5, state.zoom * factor));
}, { passive: false });

populateCharSelects();
buildDrawerControls();
updateRefPanel();
syncLatestConfigs();
requestAnimationFrame(loop);

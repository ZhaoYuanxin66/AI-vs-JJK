// 60fps Canvas 2D 渲染引擎 v2
// 贴近大肥鱼三视图的 2 头身二次元 Q 版骨骼小人 + 4 种动态表情 + 赛璐璐描边 + 反压制特效
import { createRigCache, isRigReady as checkRigReady, drawRiggedCharacter } from './rigSystem.js';

const ARENA_W = 2000;
const ARENA_H = 720;
const VIEW_W = 1280;
const VIEW_H = 720;
const GROUND_Y = 605;

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.portraits = {};
    this.rigs = {};
    this.camX = ARENA_W / 2;
    this.camY = 390;
    this.zoom = 0.85;
    this.skyline = this.buildSkyline();
    this.particles = [];
    this.afterimages = [];
    this.seenEffectIds = new Set();
    this.lastRenderTime = 0;
    this.vsIntroStart = -1;
    this.vsIntroActive = false;
    this.preloadPortraits();
    this.preloadRigs();
  }

  preloadRigs() {
    this.rigs = createRigCache();
  }

  isRigReady(charId) {
    return checkRigReady(this.rigs, charId);
  }

  preloadPortraits() {
    const map = {
      deepseek: '/assets/portraits/deepseek.png',
      gemini: '/assets/portraits/gemini.jpeg',
      chatgpt: '/assets/portraits/chatgpt.png',
      gojo: '/assets/portraits/gojo.jpeg',
      sukuna: '/assets/portraits/sukuna.png',
      yuji: '/assets/portraits/yuji.jpeg',
    };
    for (const [id, src] of Object.entries(map)) {
      const img = new Image();
      img.src = src;
      this.portraits[id] = img;
    }
  }

  buildSkyline() {
    const buildings = [];
    let x = 0;
    let seed = 42;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    while (x < ARENA_W + 60) {
      const w = 52 + rand() * 78;
      const h = 150 + rand() * 240;
      const windows = [];
      for (let wy = GROUND_Y - h + 20; wy < GROUND_Y - 30; wy += 24) {
        for (let wx = x + 10; wx < x + w - 12; wx += 18) {
          if (rand() > 0.56) {
            windows.push({ x: wx, y: wy, lit: rand() > 0.35 ? '#fde68a' : '#38bdf8' });
          }
        }
      }
      buildings.push({ x, w, h, color: rand() > 0.5 ? '#1c1536' : '#241b44', windows });
      x += w - 6;
    }
    return buildings;
  }

  render(state, localTime) {
    // 高分屏 DPR 自适应（如 2x 物理分辨率 2560x1440），彻底消除缩放模糊
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(VIEW_W * dpr);
    const targetH = Math.round(VIEW_H * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.save();

    // 更新双人动态缩放跟随镜头
    if (state && state.fighters && state.fighters.length >= 2) {
      const p1 = state.fighters[0];
      const p2 = state.fighters[1];
      const dist = Math.abs(p1.x - p2.x);
      const targetZoom = Math.max(0.64, Math.min(1.06, VIEW_W / (dist + 460)));
      const halfViewW = VIEW_W / (2 * targetZoom);
      const rawCenterX = (p1.x + p2.x) * 0.5;
      const targetCamX = Math.max(halfViewW, Math.min(ARENA_W - halfViewW, rawCenterX));
      const targetCamY = Math.min(410, Math.max(300, ((p1.y + p2.y) * 0.5) - 180));

      this.zoom += (targetZoom - this.zoom) * 0.1;
      this.camX += (targetCamX - this.camX) * 0.12;
      this.camY += (targetCamY - this.camY) * 0.1;
    }

    // 震屏
    let sx = 0;
    let sy = 0;
    if (state && state.screenShake > 0.2) {
      sx = (Math.random() - 0.5) * state.screenShake * 1.4;
      sy = (Math.random() - 0.5) * state.screenShake * 1.4;
    }

    // 屏幕空间天空底色 + 活跃领域全屏背景
    const skyGrad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    skyGrad.addColorStop(0, '#0c081c');
    skyGrad.addColorStop(0.6, '#1d143d');
    skyGrad.addColorStop(1, '#090614');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // 世界坐标层（应用动态缩放镜头）
    ctx.save();
    ctx.translate(VIEW_W / 2 + sx, VIEW_H / 2 + sy);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    this.drawBackground(ctx, state, localTime);
    this.drawGround(ctx, state);

    // 霓虹版边光柱（提示左右边界）
    ctx.save();
    ctx.fillStyle = 'rgba(236, 72, 153, 0.28)';
    ctx.fillRect(10, 0, 14, GROUND_Y);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.fillRect(ARENA_W - 24, 0, 14, GROUND_Y);
    ctx.restore();

    if (state) {
      const dt = this.lastRenderTime > 0 ? Math.min(0.05, Math.max(0.004, localTime - this.lastRenderTime)) : 1 / 60;
      this.lastRenderTime = localTime;
      this.syncVfxFromState(state, localTime);
      this.drawAfterimages(ctx, dt);
      for (const f of state.fighters) this.drawFighter(ctx, f, localTime);
      for (const p of state.projectiles) this.drawProjectile(ctx, p, localTime);
      for (const e of state.effects) this.drawEffect(ctx, e);
      this.drawParticles(ctx, dt);

      for (const t of state.floatingTexts) {
        ctx.save();
        ctx.globalAlpha = t.alpha;
        ctx.font = `900 ${t.size}px "Microsoft YaHei", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText(t.text, t.x, t.y);
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, t.x, t.y);
        ctx.restore();
      }
    }
    ctx.restore();

    // 屏幕空间叠层：领域背景特效、领域对撞、大招横幅、开局对角冲撞 VS 动画
    if (state && state.phase === 'intro' && state.round === 1 && state.fighters?.length >= 2) {
      if (!this.vsIntroActive) {
        this.vsIntroActive = true;
        this.vsIntroStart = localTime;
      }
      this.drawVsIntro(ctx, state, Math.max(0, localTime - this.vsIntroStart));
    } else {
      this.vsIntroActive = false;
      if (state && state.domain) this.drawDomainBackground(ctx, state.domain, localTime);
      if (state && state.clash) this.drawDomainClash(ctx, state.clash, localTime);
      if (state && state.banner) this.drawBanner(ctx, state.banner);
    }

    ctx.restore();
  }

  // ==================== 开局双对角高速冲撞 VS 登场动画 ====================
  drawVsIntro(ctx, state, elapsed) {
    const f1 = state.fighters[0];
    const f2 = state.fighters[1];
    const charColors = {
      deepseek: { main: '#38bdf8', bg1: '#051933', bg2: '#0b2c5c', tag: 'AI 娘 · 大肥鱼' },
      gemini: { main: '#c084fc', bg1: '#190b38', bg2: '#31125e', tag: 'AI 娘 · 哈基米' },
      chatgpt: { main: '#10b981', bg1: '#041f18', bg2: '#083a2c', tag: 'AI 娘 · 白龙前辈' },
      gojo: { main: '#60a5fa', bg1: '#081833', bg2: '#132854', tag: '现代最强' },
      sukuna: { main: '#ef4444', bg1: '#2a060b', bg2: '#4b0812', tag: f2.isBoss ? '6000 HP · 十影 BOSS' : '诅咒之王' },
      yuji: { main: '#f43f5e', bg1: '#2a0714', bg2: '#4f0c24', tag: '受黑闪眷顾的少年' },
    };
    const c1 = charColors[f1.charId] || charColors.deepseek;
    const c2 = charColors[f2.charId] || charColors.sukuna;
    const p1Img = this.portraits[f1.charId];
    const p2Img = this.portraits[f2.charId];

    const collideT = 0.30;
    const endT = 1.48;
    const isHit = elapsed >= collideT;
    const after = Math.max(0, elapsed - collideT);
    const fadeOut = elapsed > 1.24 ? Math.max(0, 1 - (elapsed - 1.24) / (endT - 1.24)) : 1;

    // 碰撞瞬间震屏
    let sx = 0;
    let sy = 0;
    if (isHit && after < 0.32) {
      const mag = 22 * Math.pow(1 - after / 0.32, 1.8);
      sx = mag * Math.sin(elapsed * 95);
      sy = mag * Math.cos(elapsed * 110);
    }

    const easeOutExpo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * Math.max(0, x)));
    const entryU = isHit ? 1 : Math.pow(Math.max(0, elapsed / collideT), 1.65);
    const lx = -(1 - entryU) * VIEW_W * 0.86;
    const ly = -(1 - entryU) * VIEW_H * 0.65;
    const rx = (1 - entryU) * VIEW_W * 0.86;
    const ry = (1 - entryU) * VIEW_H * 0.65;

    const topX = VIEW_W * 0.56;
    const botX = VIEW_W * 0.44;

    const drawCover = (img, x, y, w, h) => {
      if (!img || !img.complete || img.naturalWidth === 0) return;
      const ir = img.naturalWidth / img.naturalHeight;
      const tr = w / h;
      let dw, dh;
      if (ir > tr) { dh = h * 1.04; dw = dh * ir; }
      else { dw = w * 1.04; dh = dw / ir; }
      ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) * 0.2, dw, dh);
    };

    ctx.save();
    ctx.globalAlpha = fadeOut;
    ctx.fillStyle = '#06030d';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.translate(sx, sy);

    // 左侧对角切块（P1）
    ctx.save();
    ctx.translate(lx, ly);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(topX, 0); ctx.lineTo(botX, VIEW_H); ctx.lineTo(0, VIEW_H); ctx.closePath();
    ctx.clip();
    const lg = ctx.createLinearGradient(0, 0, VIEW_W * 0.6, VIEW_H);
    lg.addColorStop(0, c1.bg1); lg.addColorStop(1, c1.bg2);
    ctx.fillStyle = lg; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    drawCover(p1Img, 16, -10, VIEW_W * 0.54, VIEW_H + 20);
    const lStrip = ctx.createLinearGradient(0, VIEW_H * 0.62, 0, VIEW_H);
    lStrip.addColorStop(0, 'transparent'); lStrip.addColorStop(1, 'rgba(6,3,15,0.86)');
    ctx.fillStyle = lStrip; ctx.fillRect(0, VIEW_H * 0.58, VIEW_W * 0.62, VIEW_H * 0.42);
    ctx.strokeStyle = c1.main; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(topX, 0); ctx.lineTo(botX, VIEW_H); ctx.stroke();
    ctx.restore();

    // 右侧对角切块（P2）
    ctx.save();
    ctx.translate(rx, ry);
    ctx.beginPath();
    ctx.moveTo(topX, 0); ctx.lineTo(VIEW_W, 0); ctx.lineTo(VIEW_W, VIEW_H); ctx.lineTo(botX, VIEW_H); ctx.closePath();
    ctx.clip();
    const rg = ctx.createLinearGradient(VIEW_W * 0.4, 0, VIEW_W, VIEW_H);
    rg.addColorStop(0, c2.bg1); rg.addColorStop(1, c2.bg2);
    ctx.fillStyle = rg; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    drawCover(p2Img, VIEW_W * 0.42, -10, VIEW_W * 0.58, VIEW_H + 20);
    const rStrip = ctx.createLinearGradient(0, VIEW_H * 0.62, 0, VIEW_H);
    rStrip.addColorStop(0, 'transparent'); rStrip.addColorStop(1, 'rgba(6,3,15,0.86)');
    ctx.fillStyle = rStrip; ctx.fillRect(VIEW_W * 0.38, VIEW_H * 0.58, VIEW_W * 0.62, VIEW_H * 0.42);
    ctx.strokeStyle = c2.main; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(topX, 0); ctx.lineTo(botX, VIEW_H); ctx.stroke();
    ctx.restore();

    if (isHit) {
      // 中心金色电弧裂纹
      this.drawLightningBolt(ctx, topX, -10, botX, VIEW_H + 10, 9, '#fde047', '#ffffff');

      // 姓名动态滑入
      const tu = easeOutExpo(after / 0.22);
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.translate(44 - (1 - tu) * 240, VIEW_H - 52);
      ctx.font = '900 22px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = c1.main;
      ctx.fillText(c1.tag, 0, -64);
      ctx.font = '900 58px "Microsoft YaHei", sans-serif';
      ctx.lineWidth = 9; ctx.strokeStyle = '#06030d';
      ctx.strokeText(f1.name, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(f1.name, 0, 0);
      ctx.restore();

      ctx.save();
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.translate(VIEW_W - 44 + (1 - tu) * 240, VIEW_H - 52);
      ctx.font = '900 22px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = c2.main;
      ctx.fillText(f2.isBoss ? '6000 HP · 十影 BOSS' : c2.tag, 0, -64);
      ctx.font = '900 58px "Microsoft YaHei", sans-serif';
      ctx.lineWidth = 9; ctx.strokeStyle = '#06030d';
      ctx.strokeText(f2.name, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(f2.name, 0, 0);
      ctx.restore();

      // 中央 VS 徽章砸屏
      const vsScale = 2.8 - 1.8 * easeOutExpo(after / 0.16);
      ctx.save();
      ctx.translate(VIEW_W / 2, VIEW_H / 2);
      ctx.scale(vsScale, vsScale);
      ctx.transform(1, 0, -0.15, 1, 0, 0);
      ctx.fillStyle = '#fde047';
      ctx.shadowBlur = 34; ctx.shadowColor = '#f97316';
      ctx.beginPath(); ctx.roundRect(-84, -48, 168, 96, 14); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.font = '900 72px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0b0618';
      ctx.fillText('VS', 0, 3);
      ctx.restore();

      // 撞击白闪
      if (after < 0.11) {
        ctx.fillStyle = `rgba(255,255,255,${(1 - after / 0.11) * 0.88})`;
        ctx.fillRect(-30, -30, VIEW_W + 60, VIEW_H + 60);
      }
    }
    ctx.restore();
  }

  drawBackground(ctx, state, t) {
    const grad = ctx.createLinearGradient(0, 0, 0, ARENA_H);
    grad.addColorStop(0, '#0c081c');
    grad.addColorStop(0.55, '#1d143d');
    grad.addColorStop(1, '#2b1e4d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);

    const g1 = ctx.createRadialGradient(260, 220, 20, 260, 220, 280);
    g1.addColorStop(0, 'rgba(139, 92, 246, 0.25)');
    g1.addColorStop(1, 'transparent');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);

    const g2 = ctx.createRadialGradient(1020, 260, 20, 1020, 260, 260);
    g2.addColorStop(0, 'rgba(239, 68, 68, 0.16)');
    g2.addColorStop(1, 'transparent');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);

    for (const b of this.skyline) {
      ctx.fillStyle = b.color;
      ctx.fillRect(b.x, GROUND_Y - b.h, b.w, b.h);
      for (const win of b.windows) {
        ctx.fillStyle = win.lit;
        ctx.globalAlpha = 0.5;
        ctx.fillRect(win.x, win.y, 7, 10);
      }
    }
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.shadowBlur = 18;
    ctx.shadowColor = '#ec4899';
    ctx.fillStyle = 'rgba(236, 72, 153, 0.22)';
    ctx.strokeStyle = '#f472b6';
    ctx.lineWidth = 2;
    ctx.fillRect(42, 340, 24, 110);
    ctx.strokeRect(42, 340, 24, 110);

    ctx.shadowColor = '#38bdf8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
    ctx.strokeStyle = '#7dd3fc';
    ctx.fillRect(ARENA_W - 66, 330, 24, 120);
    ctx.strokeRect(ARENA_W - 66, 330, 24, 120);
    ctx.restore();

    ctx.strokeStyle = 'rgba(203, 213, 225, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 34; i++) {
      const rx = ((i * 73 + t * 40) % (ARENA_W + 40)) - 20;
      const ry = (i * 127 + t * 480) % ARENA_H;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 5, ry + 18);
      ctx.stroke();
    }
  }

  drawGround(ctx, state) {
    const gGrad = ctx.createLinearGradient(0, GROUND_Y, 0, ARENA_H);
    gGrad.addColorStop(0, '#2a204d');
    gGrad.addColorStop(0.25, '#191233');
    gGrad.addColorStop(1, '#090614');
    ctx.fillStyle = gGrad;
    ctx.fillRect(0, GROUND_Y, ARENA_W, ARENA_H - GROUND_Y);

    ctx.strokeStyle = state?.domain ? state.domain.color : '#8b5cf6';
    ctx.lineWidth = 3;
    ctx.shadowBlur = 14;
    ctx.shadowColor = ctx.strokeStyle;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(ARENA_W, GROUND_Y);
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = 'rgba(167, 139, 250, 0.12)';
    ctx.lineWidth = 2;
    for (let x = 0; x < ARENA_W; x += 96) {
      ctx.beginPath();
      ctx.moveTo(x, GROUND_Y);
      ctx.lineTo(x + (x - ARENA_W / 2) * 0.2, ARENA_H);
      ctx.stroke();
    }
  }

  drawDomainBackground(ctx, d, t) {
    ctx.save();
    if (d.charId === 'gojo') {
      ctx.fillStyle = 'rgba(6, 4, 18, 0.5)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      const cx = VIEW_W / 2;
      const cy = 285;
      const bgGlow = ctx.createRadialGradient(cx, cy, 35, cx, cy, 520);
      bgGlow.addColorStop(0, 'rgba(96, 165, 250, 0.35)');
      bgGlow.addColorStop(0.5, 'rgba(192, 132, 252, 0.16)');
      bgGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = bgGlow;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      for (let i = 0; i < 84; i++) {
        const ang = (i / 84) * Math.PI * 2 + t * 0.25;
        const r1 = 62 + (i % 6) * 8;
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(244, 114, 182, 0.65)' : i % 2 === 0 ? 'rgba(191, 219, 254, 0.62)' : 'rgba(167, 139, 250, 0.45)';
        ctx.lineWidth = i % 4 === 0 ? 2.6 : 1.6;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx.lineTo(cx + Math.cos(ang) * 900, cy + Math.sin(ang) * 900);
        ctx.stroke();
      }
      ctx.fillStyle = '#020208';
      ctx.beginPath();
      ctx.arc(cx, cy, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 28;
      ctx.shadowColor = '#60a5fa';
      ctx.strokeStyle = '#93c5fd';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.shadowColor = '#e879f9';
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 70 + Math.sin(t * 6) * 4, 0, Math.PI * 2);
      ctx.stroke();
    } else if (d.charId === 'deepseek') {
      ctx.fillStyle = 'rgba(4, 22, 48, 0.46)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      const glow = ctx.createRadialGradient(VIEW_W / 2, 310, 40, VIEW_W / 2, 310, 560);
      glow.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      // 飘浮状态码弹幕
      const tokens = ['429', 'BUSY', '深度思考中...', 'R1', 'RETRY', 'TIMEOUT', '503'];
      ctx.font = '800 18px Consolas, "Microsoft YaHei", monospace';
      for (let i = 0; i < 16; i++) {
        const tx = ((i * 197 + t * (90 + (i % 4) * 35)) % (VIEW_W + 180)) - 90;
        const ty = 90 + ((i * 83) % (GROUND_Y - 120));
        ctx.fillStyle = i % 2 === 0 ? 'rgba(125, 211, 252, 0.28)' : 'rgba(186, 230, 253, 0.2)';
        ctx.fillText(tokens[i % tokens.length], tx, ty);
      }
      ctx.save();
      ctx.translate(VIEW_W / 2, 310);
      ctx.shadowBlur = 24;
      ctx.shadowColor = '#38bdf8';
      ctx.save();
      ctx.rotate(t * 2.8);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.arc(0, 0, 122, 0, Math.PI * 1.45);
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.rotate(-t * 1.9);
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.65)';
      ctx.lineWidth = 4;
      ctx.setLineDash([24, 14]);
      ctx.beginPath();
      ctx.arc(0, 0, 168, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      ctx.rotate(t * 1.2);
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.45)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 215, Math.PI * 0.1, Math.PI * 1.1);
      ctx.stroke();
      ctx.restore();
    } else if (d.charId === 'gemini') {
      ctx.fillStyle = 'rgba(28, 10, 58, 0.46)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      const gg = ctx.createRadialGradient(VIEW_W / 2, 290, 40, VIEW_W / 2, 290, 620);
      gg.addColorStop(0, 'rgba(167, 139, 250, 0.28)');
      gg.addColorStop(0.5, 'rgba(244, 114, 182, 0.16)');
      gg.addColorStop(1, 'transparent');
      ctx.fillStyle = gg;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      const colors = ['#4285f4', '#ea4335', '#fbbc05', '#34a853'];
      for (let i = 0; i < 42; i++) {
        const sx = (i * 97 + t * (45 + (i % 3) * 28)) % VIEW_W;
        const sy = (i * 63 + t * (65 + (i % 4) * 32)) % (GROUND_Y - 20);
        const r = 7 + (i % 5) * 4.5 + Math.sin(t * 8 + i) * 2.5;
        ctx.shadowBlur = 14;
        ctx.shadowColor = colors[i % 4];
        this.drawFourPointStar(ctx, sx, sy, r, colors[i % 4]);
      }
      ctx.shadowBlur = 0;
    } else if (d.charId === 'chatgpt') {
      ctx.fillStyle = 'rgba(4, 22, 18, 0.46)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.28)';
      ctx.lineWidth = 1.6;
      for (let x = 0; x < VIEW_W; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, VIEW_H);
        ctx.stroke();
      }
      for (let y = 0; y < VIEW_H; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(VIEW_W, y);
        ctx.stroke();
      }
      ctx.font = '700 16px Consolas, monospace';
      for (let i = 0; i < 20; i++) {
        const cx = (i * 66) + 18;
        const cy = ((t * (140 + (i % 5) * 35) + i * 71) % (GROUND_Y + 40)) - 20;
        ctx.fillStyle = 'rgba(52, 211, 153, 0.45)';
        ctx.fillText(i % 2 === 0 ? '01' : 'AI', cx, cy);
        ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
        ctx.fillText('10', cx, cy - 22);
      }
    } else if (d.charId === 'sukuna') {
      ctx.fillStyle = 'rgba(56, 4, 14, 0.48)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      const sg = ctx.createRadialGradient(VIEW_W / 2, GROUND_Y - 120, 40, VIEW_W / 2, GROUND_Y - 120, 560);
      sg.addColorStop(0, 'rgba(239, 68, 68, 0.36)');
      sg.addColorStop(1, 'transparent');
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      // 神社剪影背景
      ctx.fillStyle = 'rgba(28, 4, 10, 0.55)';
      ctx.fillRect(VIEW_W / 2 - 140, GROUND_Y - 160, 280, 160);
      ctx.beginPath();
      ctx.moveTo(VIEW_W / 2 - 220, GROUND_Y - 160);
      ctx.lineTo(VIEW_W / 2, GROUND_Y - 270);
      ctx.lineTo(VIEW_W / 2 + 220, GROUND_Y - 160);
      ctx.closePath();
      ctx.fill();
      // 高速斜切血色斩击雨
      ctx.shadowBlur = 12;
      ctx.shadowColor = '#ef4444';
      for (let i = 0; i < 26; i++) {
        const sx = (i * 95 + t * 340) % (VIEW_W + 200);
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(255, 255, 255, 0.55)' : 'rgba(239, 68, 68, 0.58)';
        ctx.lineWidth = i % 4 === 0 ? 3.5 : 1.8;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx - 180, VIEW_H);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
    } else if (d.charId === 'yuji') {
      ctx.fillStyle = 'rgba(34, 4, 14, 0.48)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 8; i++) {
        const lx = (i * 180 + Math.sin(t * 9 + i) * 60) % VIEW_W;
        this.drawLightningBolt(ctx, lx, 0, lx + (Math.sin(t * 17 + i) * 140), GROUND_Y, 5, '#ef4444', '#090205');
      }
    }
    ctx.restore();
  }

  // ==================== 客户端动态粒子与残影系统 ====================
  syncVfxFromState(state, t) {
    // 1. 冲刺 / 攻击 / 施法残影
    for (const f of state.fighters) {
      if ((f.state === 'dash' || f.state === 'attack' || f.state === 'cast') && Math.random() < 0.6) {
        const col = f.charId === 'deepseek' ? '#38bdf8'
          : f.charId === 'gemini' ? '#c084fc'
          : f.charId === 'chatgpt' ? '#10b981'
          : f.charId === 'gojo' ? '#60a5fa'
          : f.charId === 'sukuna' ? '#ef4444'
          : '#f43f5e';
        this.afterimages.push({
          x: f.x,
          y: f.y,
          facing: f.facing,
          color: col,
          life: 0.22,
          maxLife: 0.22,
        });
        if (this.afterimages.length > 26) this.afterimages.shift();
      }
    }

    // 2. 从服务端新增特效自动触发火花、冲击波与尘爆
    for (const e of state.effects) {
      if (!e.id || this.seenEffectIds.has(e.id)) continue;
      this.seenEffectIds.add(e.id);
      if (this.seenEffectIds.size > 200) {
        const first = this.seenEffectIds.values().next().value;
        this.seenEffectIds.delete(first);
      }

      if (e.type === 'explosion' || e.type === 'black_flash' || e.type === 'shockwave' || e.type === 'ring') {
        const count = e.type === 'explosion' || e.type === 'black_flash' ? 24 : 14;
        for (let i = 0; i < count; i++) {
          const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
          const spd = 220 + Math.random() * 480;
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 60,
            size: 3 + Math.random() * 5,
            color: i % 3 === 0 ? '#ffffff' : (e.type === 'black_flash' ? '#ef4444' : e.color),
            life: 0.28 + Math.random() * 0.32,
            maxLife: 0.6,
            gravity: e.type === 'black_flash' ? 400 : 720,
            streak: true,
          });
        }
      } else if (e.type === 'slash') {
        for (let i = 0; i < 10; i++) {
          const ang = (Math.random() - 0.5) * 1.4;
          const spd = 260 + Math.random() * 420;
          this.particles.push({
            x: e.x + e.facing * 20,
            y: e.y,
            vx: Math.cos(ang) * spd * e.facing,
            vy: Math.sin(ang) * spd,
            size: 2.5 + Math.random() * 3.5,
            color: i % 2 === 0 ? '#ffffff' : e.color,
            life: 0.22 + Math.random() * 0.2,
            maxLife: 0.42,
            gravity: 320,
            streak: true,
          });
        }
      } else if (e.type === 'beam' || e.type === 'purple_beam') {
        for (let i = 0; i < 22; i++) {
          const px = e.x + (Math.random() - 0.5) * e.w;
          const py = e.y + (Math.random() - 0.5) * e.h * 0.9;
          this.particles.push({
            x: px,
            y: py,
            vx: (Math.random() - 0.5) * 260,
            vy: (Math.random() - 0.5) * 260,
            size: 3 + Math.random() * 4.5,
            color: i % 2 === 0 ? '#ffffff' : e.color,
            life: 0.25 + Math.random() * 0.28,
            maxLife: 0.53,
            gravity: 0,
            streak: true,
          });
        }
      }
    }

    // 3. 限制池大小防止内存增长
    if (this.particles.length > 220) {
      this.particles.splice(0, this.particles.length - 220);
    }
    void t;
  }

  drawAfterimages(ctx, dt) {
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const a = this.afterimages[i];
      a.life -= dt;
      if (a.life <= 0) {
        this.afterimages.splice(i, 1);
        continue;
      }
      const alpha = (a.life / a.maxLife) * 0.42;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(a.x, a.y);
      ctx.scale(a.facing, 1);
      ctx.fillStyle = a.color;
      ctx.shadowBlur = 16;
      ctx.shadowColor = a.color;
      ctx.beginPath();
      ctx.ellipse(0, -54, 24, 42, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawParticles(ctx, dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = p.color;
      ctx.fillStyle = p.color;
      ctx.shadowBlur = 12;
      ctx.shadowColor = p.color;
      if (p.streak) {
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawLightningBolt(ctx, x1, y1, x2, y2, segs, outerColor, innerColor = '#ffffff') {
    const pts = [{ x: x1, y: y1 }];
    for (let i = 1; i < segs; i++) {
      const u = i / segs;
      pts.push({
        x: x1 + (x2 - x1) * u + (Math.random() - 0.5) * 34,
        y: y1 + (y2 - y1) * u + (Math.random() - 0.5) * 34,
      });
    }
    pts.push({ x: x2, y: y2 });
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = outerColor;
    ctx.lineWidth = 9;
    ctx.shadowBlur = 18;
    ctx.shadowColor = outerColor;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.strokeStyle = innerColor;
    ctx.lineWidth = 3;
    ctx.shadowBlur = 0;
    ctx.stroke();
    ctx.restore();
  }

  drawFourPointStar(ctx, x, y, r, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.quadraticCurveTo(0, 0, 0, r);
    ctx.quadraticCurveTo(0, 0, -r, 0);
    ctx.quadraticCurveTo(0, 0, 0, -r);
    ctx.fill();
    ctx.restore();
  }

  // ==================== 2 头身二次元 Q 版骨骼小人 ====================
  drawFighter(ctx, f, t) {
    ctx.save();

    // 地面阴影
    const shadowScale = Math.max(0.35, 1 - (GROUND_Y - f.y) / 360);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(f.x, GROUND_Y + 5, 36 * shadowScale, 9 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // 领域就绪周身强视觉光环（战场上一眼看清）
    if (f.domainReady) {
      ctx.save();
      ctx.translate(f.x, GROUND_Y + 2);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.ellipse(0, 0, 56 + Math.sin(t * 7) * 5, 14, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 44, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
      // 向上飘浮的咒力粒子
      for (let i = 0; i < 4; i++) {
        const py = -((t * 85 + i * 32) % 115);
        const px = Math.sin(t * 4 + i * 1.6) * 32;
        ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#c084fc';
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 起身无敌 / 冲刺无敌闪烁
    if (f.invuln && Math.floor(t * 20) % 2 === 0) {
      ctx.globalAlpha = 0.58;
    }

    const useRig = this.isRigReady(f.charId);
    if (useRig) {
      // 骨骼角色由 rigSystem 统一驱动根部起伏、倾角与倒地旋转，避免双重叠加
      ctx.translate(f.x, f.y);
    } else {
      const bob = f.state === 'run' ? Math.abs(Math.sin(t * 14)) * -9 : Math.sin(t * 4.5 + f.idx) * 2.8;
      const tilt = f.knockdown
        ? -f.facing * 1.42
        : f.state === 'run'
        ? f.facing * 0.09
        : f.state === 'hit'
        ? -f.facing * 0.25
        : f.state === 'dash'
        ? f.facing * 0.28
        : 0;

      ctx.translate(f.x, f.y + (f.knockdown ? -14 : bob));
      ctx.rotate(tilt);
    }

    // buff/护盾光环
    if (f.shielded || f.buffed) {
      ctx.strokeStyle = f.buffed ? '#f472b6' : '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -56, 58 + Math.sin(t * 10) * 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.scale(f.facing, 1);

    const expr = f.expression || 'idle';
    const swing = f.state === 'run' ? Math.sin(t * 14) * 7 : 0;

    if (useRig) {
      drawRiggedCharacter(ctx, this.rigs, f.charId, f, t);
    } else if (f.charId === 'deepseek') this.drawChibiDeepSeek(ctx, t, expr, swing, f);
    else if (f.charId === 'gemini') this.drawChibiGemini(ctx, t, expr, swing, f);
    else if (f.charId === 'chatgpt') this.drawChibiChatGPT(ctx, t, expr, swing, f);
    else if (f.charId === 'gojo') this.drawChibiGojo(ctx, t, expr, swing, f);
    else if (f.charId === 'sukuna') this.drawChibiSukuna(ctx, t, expr, swing, f);
    else this.drawChibiYuji(ctx, t, expr, swing, f);

    // 受击闪白
    if (f.hitFlash) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.beginPath();
      ctx.arc(0, -58, 42, 0, Math.PI * 2);
      ctx.fill();
    }

    // 格挡蓝光盾
    if (f.blocking) {
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 5;
      ctx.shadowBlur = 16;
      ctx.shadowColor = '#38bdf8';
      ctx.beginPath();
      ctx.arc(20, -54, 44, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    ctx.restore();

    // 头顶状态提示
    if (f.knockdown) {
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 13px "Microsoft YaHei"';
      ctx.textAlign = 'center';
      ctx.fillText('倒地', f.x, f.y - 52);
    } else if (f.slowed) {
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 14px "Microsoft YaHei"';
      ctx.textAlign = 'center';
      ctx.fillText('卡顿减速...', f.x, f.y - 122);
    } else if (f.stunned) {
      ctx.fillStyle = '#93c5fd';
      ctx.font = 'bold 13px "Microsoft YaHei"';
      ctx.textAlign = 'center';
      ctx.fillText(f.energy >= 2 ? '硬直 (按K脱身!)' : '停滞', f.x, f.y - 122);
    }
  }

  // 通用 2 头身可爱小脚与小手
  drawChibiLimbs(ctx, shoeColor, sleeveColor, swing, isAttack) {
    ctx.strokeStyle = '#1e1b4b';
    ctx.lineWidth = 2.8;
    // 左脚/右脚
    ctx.fillStyle = shoeColor;
    ctx.beginPath();
    ctx.ellipse(-9 - swing * 0.5, -7, 8, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(9 + swing * 0.5, -7, 8, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 挥动的小手
    ctx.fillStyle = sleeveColor;
    ctx.beginPath();
    ctx.ellipse(isAttack ? 28 : 20, isAttack ? -40 : -34, isAttack ? 11 : 7, 7, isAttack ? -0.3 : 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 通用 2 头身大圆萌脸 + 4 种动态表情
  drawChibiFace(ctx, expr, eyeColor, leftEyeColor = null, blush = true) {
    // 萌系大圆脸
    ctx.fillStyle = '#fff0e5';
    ctx.strokeStyle = '#3b2033';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, -78, 29, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (blush) {
      ctx.fillStyle = 'rgba(251, 113, 133, 0.36)';
      ctx.beginPath();
      ctx.ellipse(-15, -69, 6, 3.2, 0, 0, Math.PI * 2);
      ctx.ellipse(17, -69, 6, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (expr === 'hit') {
      // 痛呼 > < 眼
      ctx.strokeStyle = '#3b2033';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-14, -82); ctx.lineTo(-7, -77); ctx.lineTo(-14, -72);
      ctx.moveTo(16, -82); ctx.lineTo(9, -77); ctx.lineTo(16, -72);
      ctx.stroke();
      ctx.fillStyle = '#be123c';
      ctx.beginPath();
      ctx.ellipse(2, -65, 5, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    const rEye = (x, col) => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(x, -76, 6.8, 7.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(x + 0.5, -75.5, 5.4, 6.4, 0, 0, Math.PI * 2);
      ctx.fill();
      if (expr === 'domain') {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x + 0.5, -75.5, 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#1e1b4b';
        ctx.beginPath();
        ctx.ellipse(x + 0.5, -75.5, 2.6, 3.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x - 1.5, -79, 2.2, 0, Math.PI * 2);
      ctx.fill();
    };
    rEye(-8, eyeColor);
    rEye(12, leftEyeColor || eyeColor);

    // 嘴巴
    if (expr === 'attack' || expr === 'domain') {
      ctx.fillStyle = '#e11d48';
      ctx.beginPath();
      ctx.ellipse(3, -64, 5.2, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#6b2142';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(2, -66, 4.5, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }
  }

  drawHairHighlight(ctx, y = -94, col = 'rgba(255,255,255,0.6)') {
    ctx.strokeStyle = col;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, y + 18, 22, Math.PI * 1.2, Math.PI * 1.8);
    ctx.stroke();
  }

  drawChibiDeepSeek(ctx, t, expr, swing, f) {
    const wag = Math.sin(t * 6) * 7;
    // 萌系大鲸鱼尾
    ctx.fillStyle = '#1e3a8a';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-12, -26);
    ctx.quadraticCurveTo(-48, -28 + wag, -60, -54 + wag);
    ctx.lineTo(-44, -38 + wag);
    ctx.lineTo(-60, -16 + wag);
    ctx.quadraticCurveTo(-36, -16 + wag, -12, -20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 蓝长后发
    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    ctx.ellipse(-4, -68, 32, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    this.drawChibiLimbs(ctx, '#1e3a8a', '#f8fafc', swing, f.state === 'attack');

    // 深蓝女仆裙 + 白围裙
    ctx.fillStyle = '#172554';
    ctx.beginPath();
    ctx.moveTo(-24, -14); ctx.lineTo(24, -14); ctx.lineTo(15, -52); ctx.lineTo(-15, -52); ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(-12, -48, 24, 30, 5);
    ctx.fill();
    ctx.stroke();
    // 围裙小蓝鲸徽章
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.ellipse(0, -32, 6, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();

    this.drawChibiFace(ctx, expr, '#0ea5e9');

    // 鲸鱼耳鳍
    ctx.fillStyle = '#1e3a8a';
    ctx.beginPath();
    ctx.moveTo(-25, -84); ctx.lineTo(-42, -78); ctx.lineTo(-27, -69); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(25, -84); ctx.lineTo(42, -78); ctx.lineTo(27, -69); ctx.closePath(); ctx.fill(); ctx.stroke();

    // 前刘海
    ctx.fillStyle = '#2563eb';
    ctx.beginPath();
    ctx.arc(0, -84, 30, Math.PI * 0.96, Math.PI * 2.04);
    ctx.lineTo(20, -76); ctx.lineTo(8, -86); ctx.lineTo(0, -74); ctx.lineTo(-10, -86); ctx.lineTo(-22, -74);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    this.drawHairHighlight(ctx, -98);

    // 白色蕾丝女仆发箍 + 蓝色蝴蝶结
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, -84, 30, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    // 呆毛
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, -112); ctx.quadraticCurveTo(10, -126, 20, -116);
    ctx.stroke();
  }

  drawChibiGemini(ctx, t, expr, swing, f) {
    const wag = Math.sin(t * 8) * 9;
    // 星空渐变猫尾
    ctx.strokeStyle = '#8b5cf6';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-12, -26);
    ctx.quadraticCurveTo(-44, -36 + wag, -36, -74 + wag);
    ctx.stroke();

    // 蓝紫后发
    ctx.fillStyle = '#6d28d9';
    ctx.strokeStyle = '#1e1b4b';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(-4, -68, 32, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    this.drawChibiLimbs(ctx, '#4c1d95', '#a78bfa', swing, f.state === 'attack');

    // 科技紫白猫娘卫衣
    ctx.fillStyle = '#312e81';
    ctx.beginPath();
    ctx.roundRect(-22, -52, 44, 38, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-10, -48, 20, 14);
    ctx.fillStyle = '#f472b6';
    ctx.beginPath();
    ctx.arc(0, -34, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // 异色大萌眼：左金右粉
    this.drawChibiFace(ctx, expr, '#f59e0b', '#ec4899');

    // 毛茸茸大猫耳
    ctx.fillStyle = '#7c3aed';
    ctx.beginPath();
    ctx.moveTo(-22, -96); ctx.lineTo(-30, -124); ctx.lineTo(-6, -104); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(22, -96); ctx.lineTo(30, -124); ctx.lineTo(6, -104); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f9a8d4';
    ctx.beginPath();
    ctx.moveTo(-19, -101); ctx.lineTo(-24, -116); ctx.lineTo(-10, -105); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(19, -101); ctx.lineTo(24, -116); ctx.lineTo(10, -105); ctx.closePath(); ctx.fill();

    // 前刘海
    ctx.fillStyle = '#8b5cf6';
    ctx.beginPath();
    ctx.arc(0, -84, 30, Math.PI * 0.96, Math.PI * 2.04);
    ctx.lineTo(20, -75); ctx.lineTo(8, -86); ctx.lineTo(-2, -74); ctx.lineTo(-14, -86); ctx.lineTo(-22, -75);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    this.drawHairHighlight(ctx, -98, 'rgba(240, 249, 255, 0.72)');
    // 四色十字星发饰
    this.drawFourPointStar(ctx, 20, -96, 10, '#fbbc05');
  }

  drawChibiChatGPT(ctx, t, expr, swing, f) {
    const wag = Math.sin(t * 5) * 6;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-14, -22);
    ctx.quadraticCurveTo(-50, -24 + wag, -60, -48 + wag);
    ctx.stroke();

    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(-4, -68, 32, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    this.drawChibiLimbs(ctx, '#0f172a', '#f8fafc', swing, f.state === 'attack');

    // 黑白科技感长裙 + 翠绿能量条
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(-24, -14); ctx.lineTo(24, -14); ctx.lineTo(16, -52); ctx.lineTo(-16, -52); ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#10b981';
    ctx.fillRect(-16, -24, 32, 5);

    this.drawChibiFace(ctx, expr, '#10b981');

    // 银白前发
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.arc(0, -84, 30, Math.PI * 0.96, Math.PI * 2.04);
    ctx.lineTo(18, -76); ctx.lineTo(0, -86); ctx.lineTo(-18, -76);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    this.drawHairHighlight(ctx, -98, 'rgba(255,255,255,0.85)');

    // 象牙白龙角
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-12, -104); ctx.quadraticCurveTo(-24, -124, -30, -128);
    ctx.moveTo(12, -104); ctx.quadraticCurveTo(24, -124, 30, -128);
    ctx.stroke();
  }

  drawChibiGojo(ctx, t, expr, swing, f) {
    this.drawChibiLimbs(ctx, '#0f172a', '#0f172a', swing, f.state === 'attack');
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(-21, -52, 42, 38, 10);
    ctx.fill();
    ctx.stroke();

    this.drawChibiFace(ctx, expr, '#38bdf8', null, false);

    // 蓬松白刺发
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-30, -84);
    ctx.lineTo(-34, -106); ctx.lineTo(-16, -102); ctx.lineTo(-10, -124);
    ctx.lineTo(4, -106); ctx.lineTo(18, -124); ctx.lineTo(24, -102); ctx.lineTo(36, -104);
    ctx.lineTo(30, -84); ctx.lineTo(12, -88); ctx.lineTo(0, -78); ctx.lineTo(-12, -88);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(147, 197, 253, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -56, 52, 0, Math.PI * 2);
    ctx.stroke();
  }

  drawChibiSukuna(ctx, t, expr, swing, f) {
    this.drawChibiLimbs(ctx, '#0f172a', '#f8fafc', swing, f.state === 'attack');
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.roundRect(-22, -52, 44, 38, 10);
    ctx.fill();
    ctx.stroke();
    // 黑腰带
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-22, -32, 44, 9);

    this.drawChibiFace(ctx, expr, '#ef4444', null, false);
    // 宿傩咒纹
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-16, -86); ctx.lineTo(-6, -89);
    ctx.moveTo(6, -89); ctx.lineTo(16, -86);
    ctx.moveTo(-14, -66); ctx.lineTo(-5, -66);
    ctx.moveTo(5, -66); ctx.lineTo(14, -66);
    ctx.stroke();

    // 黑刺发
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.moveTo(-30, -84);
    ctx.lineTo(-34, -106); ctx.lineTo(-14, -102); ctx.lineTo(-8, -122);
    ctx.lineTo(6, -104); ctx.lineTo(18, -120); ctx.lineTo(24, -102); ctx.lineTo(35, -104);
    ctx.lineTo(30, -84);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  drawChibiYuji(ctx, t, expr, swing, f) {
    this.drawChibiLimbs(ctx, '#b91c1c', '#1e293b', swing, f.state === 'attack');
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.roundRect(-21, -52, 42, 38, 10);
    ctx.fill();
    ctx.stroke();
    // 立体红兜帽
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.roundRect(-22, -56, 44, 15, 7);
    ctx.fill();
    ctx.stroke();

    this.drawChibiFace(ctx, expr, '#f59e0b', null, false);

    // 粉黑短发
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.moveTo(-30, -84);
    ctx.lineTo(-32, -104); ctx.lineTo(-14, -102); ctx.lineTo(-6, -120);
    ctx.lineTo(8, -104); ctx.lineTo(20, -118); ctx.lineTo(28, -98); ctx.lineTo(34, -84);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    this.drawHairHighlight(ctx, -98, 'rgba(255,228,230,0.65)');
  }

  drawProjectile(ctx, p, t) {
    ctx.save();
    ctx.translate(p.x, p.y);
    const dir = (p.vx || 1) >= 0 ? 1 : -1;
    // 发光彗星拖尾
    const trailGrad = ctx.createLinearGradient(0, 0, -dir * 46, 0);
    trailGrad.addColorStop(0, p.color || '#38bdf8');
    trailGrad.addColorStop(1, 'transparent');
    ctx.strokeStyle = trailGrad;
    ctx.lineWidth = p.kind === 'rice' ? 8 : p.kind === 'fire_arrow' ? 18 : 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-dir * (p.kind === 'fire_arrow' ? 68 : 42), 0);
    ctx.stroke();

    if (p.kind === 'rice') {
      ctx.shadowBlur = 12;
      ctx.shadowColor = '#38bdf8';
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 13, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (p.kind === 'prism_star') {
      ctx.rotate(t * 11);
      ctx.shadowBlur = 18;
      ctx.shadowColor = p.color;
      this.drawFourPointStar(ctx, 0, 0, 21, p.color);
      this.drawFourPointStar(ctx, 0, 0, 9, '#ffffff');
    } else if (p.kind === 'rabbit') {
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, 15, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-6, -13, 4, 9, -0.2, 0, Math.PI * 2);
      ctx.ellipse(4, -13, 4, 9, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(6, -2, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'slash_wave' || p.kind === 'scissor_wave') {
      ctx.scale(dir, 1);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 11;
      ctx.shadowBlur = 22;
      ctx.shadowColor = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, 25, -Math.PI * 0.48, Math.PI * 0.48);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.5;
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(2, 0, 23, -Math.PI * 0.4, Math.PI * 0.4);
      ctx.stroke();
    } else if (p.kind === 'fire_arrow') {
      ctx.scale(dir, 1);
      ctx.fillStyle = '#f97316';
      ctx.shadowBlur = 28;
      ctx.shadowColor = '#f97316';
      ctx.beginPath();
      ctx.moveTo(34, 0);
      ctx.lineTo(-28, -14);
      ctx.lineTo(-14, 0);
      ctx.lineTo(-28, 14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(10, 0, 9, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.shadowBlur = 24;
      ctx.shadowColor = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(13, p.w * 0.54), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(6, p.w * 0.25), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawEffect(ctx, e) {
    ctx.save();
    const alpha = Math.max(0, 1 - e.progress);
    ctx.globalAlpha = alpha;
    if (e.type === 'ring' || e.type === 'shockwave' || e.type === 'shield_wave') {
      const r = e.radius * (0.4 + e.progress * 0.92);
      ctx.strokeStyle = e.color;
      ctx.lineWidth = 11 * alpha + 2.5;
      ctx.shadowBlur = 26;
      ctx.shadowColor = e.color;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4 * alpha + 1;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r * 0.78, 0, Math.PI * 2);
      ctx.stroke();
    } else if (e.type === 'startup') {
      const r = e.radius * (1.2 - e.progress * 0.8);
      ctx.strokeStyle = e.accent;
      ctx.lineWidth = 5;
      ctx.shadowBlur = 14;
      ctx.shadowColor = e.accent;
      ctx.setLineDash([12, 6]);
      ctx.beginPath();
      ctx.arc(e.x, e.y, Math.max(10, r), 0, Math.PI * 2);
      ctx.stroke();
    } else if (e.type === 'smoke') {
      for (let i = 0; i < 7; i++) {
        const ang = (i / 7) * Math.PI * 2;
        const dist = e.radius * 0.62 * e.progress;
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(e.x + Math.cos(ang) * dist, e.y + Math.sin(ang) * dist, 32 * (1 - e.progress * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (e.type === 'explosion') {
      const r = e.radius * (0.35 + e.progress * 1.05);
      const grad = ctx.createRadialGradient(e.x, e.y, 6, e.x, e.y, r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.28, e.accent);
      grad.addColorStop(0.65, e.color);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
      ctx.fill();
      // 放射状冲击线
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5 * alpha + 1;
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + 0.2;
        ctx.beginPath();
        ctx.moveTo(e.x + Math.cos(ang) * r * 0.35, e.y + Math.sin(ang) * r * 0.35);
        ctx.lineTo(e.x + Math.cos(ang) * r * 1.25, e.y + Math.sin(ang) * r * 1.25);
        ctx.stroke();
      }
    } else if (e.type === 'slash') {
      ctx.translate(e.x, e.y);
      ctx.scale(e.facing, 1);
      ctx.strokeStyle = e.color;
      ctx.lineWidth = 18 * alpha + 3;
      ctx.shadowBlur = 24;
      ctx.shadowColor = e.color;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 1.08, -Math.PI * 0.48, Math.PI * 0.48);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6 * alpha + 1.5;
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(3, 0, e.radius * 1.04, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
    } else if (e.type === 'beam' || e.type === 'purple_beam') {
      const h = e.h * (1 - e.progress * 0.35);
      ctx.fillStyle = e.color;
      ctx.shadowBlur = 42;
      ctx.shadowColor = e.color;
      ctx.fillRect(e.x - e.w / 2, e.y - h / 2, e.w, h);
      ctx.fillStyle = e.accent;
      ctx.fillRect(e.x - e.w / 2, e.y - h * 0.3, e.w, h * 0.6);
      ctx.fillStyle = '#ffffff';
      ctx.shadowBlur = 0;
      ctx.fillRect(e.x - e.w / 2, e.y - h * 0.12, e.w, h * 0.24);
      // 沿光炮跳跃的电弧
      for (let i = 0; i < 3; i++) {
        const yOff = (Math.random() - 0.5) * h * 0.7;
        this.drawLightningBolt(ctx, e.x - e.w / 2, e.y + yOff, e.x + e.w / 2, e.y - yOff, 8, e.color, '#ffffff');
      }
    } else if (e.type === 'pillar') {
      const w = e.w * (1 - e.progress * 0.3);
      ctx.fillStyle = e.color;
      ctx.shadowBlur = 36;
      ctx.shadowColor = e.color;
      ctx.fillRect(e.x - w / 2, 0, w, e.h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(e.x - w * 0.18, 0, w * 0.36, e.h);
      ctx.strokeStyle = e.accent;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(e.x, e.h, w * 0.9, 18, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (e.type === 'black_flash') {
      for (let i = 0; i < 7; i++) {
        const ang = (i / 7) * Math.PI * 2 + e.progress * 1.4;
        const dist = e.radius * 1.35;
        this.drawLightningBolt(ctx, e.x, e.y, e.x + Math.cos(ang) * dist, e.y + Math.sin(ang) * dist, 5, '#ef4444', '#080104');
      }
      ctx.fillStyle = '#000000';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 6;
      ctx.shadowBlur = 28;
      ctx.shadowColor = '#ef4444';
      ctx.beginPath();
      ctx.arc(e.x, e.y, 32 * alpha + 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  drawDomainClash(ctx, c, t) {
    ctx.save();
    const total = c.p1Power + c.p2Power || 1;
    const ratio = c.p1Power / total;
    const cx = VIEW_W * (0.28 + ratio * 0.44);
    const cy = VIEW_H / 2 - 20;

    ctx.fillStyle = 'rgba(56, 189, 248, 0.38)';
    ctx.fillRect(0, 0, cx, VIEW_H);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.38)';
    ctx.fillRect(cx, 0, VIEW_W - cx, VIEW_H);

    // 领域对撞中心电弧裂纹
    this.drawLightningBolt(ctx, cx, 0, cx, VIEW_H, 10, '#fde047', '#ffffff');
    this.drawLightningBolt(ctx, cx + Math.sin(t * 20) * 14, 0, cx - Math.sin(t * 22) * 14, VIEW_H, 8, '#38bdf8', '#ef4444');

    ctx.fillStyle = '#fde047';
    ctx.shadowBlur = 42;
    ctx.shadowColor = '#fde047';
    ctx.beginPath();
    ctx.arc(cx, cy, 42 + Math.sin(t * 26) * 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, 20 + Math.sin(t * 26) * 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.font = '900 34px "Microsoft YaHei"';
    ctx.textAlign = 'center';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    const label = `连按 J 争夺领域！ (${Math.round(c.p1Power)} vs ${Math.round(c.p2Power)})`;
    ctx.strokeText(label, VIEW_W / 2, cy + 94);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, VIEW_W / 2, cy + 94);
    ctx.restore();
  }

  drawBanner(ctx, b) {
    ctx.save();
    const fadeIn = Math.min(1, (b.maxTimer - b.timer) / 0.16);
    const fadeOut = Math.min(1, b.timer / 0.25);
    const alpha = Math.min(fadeIn, fadeOut);
    ctx.globalAlpha = alpha;

    if (b.isDomain) {
      ctx.fillStyle = 'rgba(10, 6, 24, 0.72)';
      ctx.fillRect(0, 148, VIEW_W, 130);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 148); ctx.lineTo(VIEW_W, 148);
      ctx.moveTo(0, 278); ctx.lineTo(VIEW_W, 278);
      ctx.stroke();

      const img = b.charId ? this.portraits[b.charId] : null;
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(190, 213, 56, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(img, 134, 157, 112, 112);
        ctx.restore();
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(190, 213, 56, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.textAlign = 'center';
    ctx.font = b.isDomain ? '900 48px "Microsoft YaHei"' : '900 40px "Microsoft YaHei"';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(0,0,0,0.88)';
    ctx.strokeText(b.title, VIEW_W / 2, b.isDomain ? 210 : 196);
    ctx.fillStyle = b.color;
    ctx.fillText(b.title, VIEW_W / 2, b.isDomain ? 210 : 196);

    if (b.sub) {
      ctx.font = '700 20px "Microsoft YaHei"';
      ctx.strokeText(b.sub, VIEW_W / 2, b.isDomain ? 250 : 232);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(b.sub, VIEW_W / 2, b.isDomain ? 250 : 232);
    }
    ctx.restore();
  }
}

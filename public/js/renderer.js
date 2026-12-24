// 60fps Canvas 2D 渲染引擎 v2
// 贴近大肥鱼三视图的 2 头身二次元 Q 版骨骼小人 + 4 种动态表情 + 赛璐璐描边 + 反压制特效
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
    this.camX = ARENA_W / 2;
    this.camY = 390;
    this.zoom = 0.85;
    this.skyline = this.buildSkyline();
    this.preloadPortraits();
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
    const ctx = this.ctx;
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
      for (const f of state.fighters) this.drawFighter(ctx, f, localTime);
      for (const p of state.projectiles) this.drawProjectile(ctx, p, localTime);
      for (const e of state.effects) this.drawEffect(ctx, e);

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

    // 屏幕空间叠层：领域背景特效、领域对撞、大招横幅
    if (state && state.domain) this.drawDomainBackground(ctx, state.domain, localTime);
    if (state && state.clash) this.drawDomainClash(ctx, state.clash, localTime);
    if (state && state.banner) this.drawBanner(ctx, state.banner);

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
      ctx.fillStyle = 'rgba(6, 4, 14, 0.42)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      const cx = VIEW_W / 2;
      const cy = 280;
      for (let i = 0; i < 64; i++) {
        const ang = (i / 64) * Math.PI * 2 + t * 0.2;
        const r1 = 62 + (i % 5) * 8;
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(244, 114, 182, 0.5)' : 'rgba(191, 219, 254, 0.5)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx.lineTo(cx + Math.cos(ang) * 820, cy + Math.sin(ang) * 820);
        ctx.stroke();
      }
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(cx, cy, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#93c5fd';
      ctx.lineWidth = 3;
      ctx.stroke();
    } else if (d.charId === 'deepseek') {
      ctx.fillStyle = 'rgba(6, 26, 52, 0.36)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.translate(VIEW_W / 2, 310);
      ctx.rotate(t * 2.4);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(0, 0, 120, 0, Math.PI * 1.45);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 160, Math.PI * 0.5, Math.PI * 1.9);
      ctx.stroke();
    } else if (d.charId === 'gemini') {
      ctx.fillStyle = 'rgba(30, 12, 62, 0.36)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      const colors = ['#4285f4', '#ea4335', '#fbbc05', '#34a853'];
      for (let i = 0; i < 24; i++) {
        this.drawFourPointStar(ctx, (i * 97 + t * 40) % VIEW_W, (i * 63 + t * 30) % (GROUND_Y - 40), 8 + (i % 4) * 5, colors[i % 4]);
      }
    } else if (d.charId === 'chatgpt') {
      ctx.fillStyle = 'rgba(5, 22, 18, 0.36)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.25)';
      ctx.lineWidth = 1.5;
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
    } else if (d.charId === 'sukuna') {
      ctx.fillStyle = 'rgba(48, 4, 12, 0.38)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        const sx = (i * 110 + t * 180) % VIEW_W;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx - 120, VIEW_H);
        ctx.stroke();
      }
    } else if (d.charId === 'yuji') {
      ctx.fillStyle = 'rgba(32, 6, 16, 0.38)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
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

    if (f.charId === 'deepseek') this.drawChibiDeepSeek(ctx, t, expr, swing, f);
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
    if (p.kind === 'rice') {
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (p.kind === 'prism_star') {
      ctx.rotate(t * 9);
      this.drawFourPointStar(ctx, 0, 0, 18, p.color);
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
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 6;
      ctx.shadowBlur = 14;
      ctx.shadowColor = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, 22, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
    } else if (p.kind === 'fire_arrow') {
      ctx.fillStyle = '#f97316';
      ctx.shadowBlur = 22;
      ctx.shadowColor = '#f97316';
      ctx.beginPath();
      ctx.moveTo(30, 0);
      ctx.lineTo(-24, -12);
      ctx.lineTo(-14, 0);
      ctx.lineTo(-24, 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(8, 0, 8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.shadowBlur = 18;
      ctx.shadowColor = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(12, p.w * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = p.accent;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(5, p.w * 0.22), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawEffect(ctx, e) {
    ctx.save();
    const alpha = Math.max(0, 1 - e.progress);
    ctx.globalAlpha = alpha;
    if (e.type === 'ring' || e.type === 'shockwave' || e.type === 'shield_wave') {
      const r = e.radius * (0.4 + e.progress * 0.85);
      ctx.strokeStyle = e.color;
      ctx.lineWidth = 8 * alpha + 2;
      ctx.shadowBlur = 18;
      ctx.shadowColor = e.color;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (e.type === 'startup') {
      // 前摇蓄力收缩预警圈
      const r = e.radius * (1.2 - e.progress * 0.8);
      ctx.strokeStyle = e.accent;
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.arc(e.x, e.y, Math.max(10, r), 0, Math.PI * 2);
      ctx.stroke();
    } else if (e.type === 'smoke') {
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const dist = e.radius * 0.55 * e.progress;
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(e.x + Math.cos(ang) * dist, e.y + Math.sin(ang) * dist, 28 * (1 - e.progress * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (e.type === 'explosion') {
      const r = e.radius * (0.3 + e.progress * 0.9);
      const grad = ctx.createRadialGradient(e.x, e.y, 10, e.x, e.y, r);
      grad.addColorStop(0, e.accent);
      grad.addColorStop(0.5, e.color);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.type === 'slash') {
      ctx.translate(e.x, e.y);
      ctx.scale(e.facing, 1);
      ctx.strokeStyle = e.color;
      ctx.lineWidth = 10 * alpha + 2;
      ctx.shadowBlur = 16;
      ctx.shadowColor = e.color;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
    } else if (e.type === 'beam' || e.type === 'purple_beam') {
      const h = e.h * (1 - e.progress * 0.4);
      ctx.fillStyle = e.color;
      ctx.shadowBlur = 32;
      ctx.shadowColor = e.color;
      ctx.fillRect(e.x - e.w / 2, e.y - h / 2, e.w, h);
      ctx.fillStyle = e.accent;
      ctx.fillRect(e.x - e.w / 2, e.y - h * 0.22, e.w, h * 0.44);
    } else if (e.type === 'pillar') {
      const w = e.w * (1 - e.progress * 0.35);
      ctx.fillStyle = e.color;
      ctx.shadowBlur = 28;
      ctx.shadowColor = e.color;
      ctx.fillRect(e.x - w / 2, 0, w, e.h);
      ctx.fillStyle = e.accent;
      ctx.fillRect(e.x - w * 0.2, 0, w * 0.4, e.h);
    } else if (e.type === 'black_flash') {
      ctx.translate(e.x, e.y);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 8;
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + e.progress * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang) * e.radius, Math.sin(ang) * e.radius);
        ctx.stroke();
      }
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(0, 0, 26 * alpha + 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawDomainClash(ctx, c, t) {
    ctx.save();
    const total = c.p1Power + c.p2Power || 1;
    const ratio = c.p1Power / total;
    const cx = VIEW_W * (0.28 + ratio * 0.44);
    const cy = VIEW_H / 2 - 20;

    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.fillRect(0, 0, cx, VIEW_H);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
    ctx.fillRect(cx, 0, VIEW_W - cx, VIEW_H);

    ctx.fillStyle = '#fde047';
    ctx.shadowBlur = 32;
    ctx.shadowColor = '#fde047';
    ctx.beginPath();
    ctx.arc(cx, cy, 38 + Math.sin(t * 24) * 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.font = '900 30px "Microsoft YaHei"';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`连按 J 争夺领域！ (${c.p1Power} vs ${c.p2Power})`, VIEW_W / 2, cy + 88);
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

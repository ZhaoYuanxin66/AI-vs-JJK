// 通用 2D 纸娃娃骨骼动画与渲染引擎（Rig Lab 与正式局内 renderer.js 1:1 共用）
import { RIG_CHAR_IDS, RIG_PART_NAMES, RIG_META, RIG_CONFIGS } from './rigConfigs.js';

export { RIG_CHAR_IDS, RIG_PART_NAMES, RIG_META, RIG_CONFIGS };

export function createRigCache() {
  const rigs = {};
  for (const charId of RIG_CHAR_IDS) {
    const rig = {};
    for (const part of RIG_PART_NAMES) {
      const img = new Image();
      img.src = `/assets/rigs/${charId}/${part}.png?v=7`;
      rig[part] = img;
    }
    rigs[charId] = rig;
  }
  return rigs;
}

export function isRigReady(rigs, charId) {
  const rig = rigs && rigs[charId];
  if (!rig) return false;
  return RIG_PART_NAMES.every((p) => rig[p] && rig[p].complete && rig[p].naturalWidth > 0);
}

// 统一将局内状态或 Rig Lab 预览状态映射为规范化动作名
export function resolveActionName(f) {
  if (f.actionOverride) return f.actionOverride;
  if (f.knockdown) return 'knockdown';
  if (f.state === 'hit' || f.expression === 'hit') return 'hit';
  if (f.state === 'dash') return 'dash';
  if (f.blocking || f.state === 'block') return 'block';
  if (f.expression === 'domain' || f.state === 'domain') return 'domain';
  if (f.state === 'cast') return 'cast';
  if (f.state === 'attack') {
    const step = f.comboStep || 1;
    if (step >= 3) return 'atk3';
    if (step === 2) return 'atk2';
    return 'atk1';
  }
  if (!f.grounded && f.grounded !== undefined) {
    return (f.vy || 0) < 0 ? 'jump_up' : 'jump_fall';
  }
  if (f.state === 'run') return 'run';
  return 'idle';
}

function easeOutCubic(x) {
  const t = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - t, 3);
}

function swingEnvelope(phase) {
  // phase in [0..1]: 0..0.2 windup, 0.2..0.48 snap strike, 0.48..1.0 recover
  if (phase < 0.2) {
    const u = phase / 0.2;
    return -0.35 * Math.sin(u * Math.PI * 0.5);
  }
  if (phase < 0.48) {
    const u = (phase - 0.2) / 0.28;
    return -0.35 + 1.35 * easeOutCubic(u);
  }
  const u = (phase - 0.48) / 0.52;
  return 1.0 * (1 - u * u);
}

// 全动作状态机（所有角度为弧度，正值顺时针，面朝 +X）
// 为 deepseek_maid、gemini_cat 与 bent（曲肘 4 人）分别独立驱动
export function computeRigPose(f, t, cfg = null) {
  const action = resolveActionName(f);
  const idx = f.idx || 0;
  const style = (cfg && cfg.armStyle) || 'bent';
  const isMaid = style === 'deepseek_maid';
  const isCat = style === 'gemini_cat';
  const pose = {
    action,
    useHitHead: false,
    rootX: 0,
    rootY: 0,
    rootRot: 0,
    pelvisX: 0,
    pelvisY: 0,
    hipXScale: 1,
    nearLegY: 0,
    farLegY: 0,
    bodyRot: 0,
    bodyScaleX: 1,
    bodyScaleY: 1,
    headRot: 0,
    headX: 0,
    headY: 0,
    nearArmX: 0,
    nearArmY: 0,
    farArmX: 0,
    farArmY: 0,
    nearArmRot: 0,
    farArmRot: 0,
    nearLegRot: 0,
    farLegRot: 0,
    tailRot: 0,
    auraScale: 1,
    auraAlpha: 0.85,
  };

  if (action === 'bind') {
    return pose;
  }

  if (action === 'idle') {
    const b = Math.sin(t * 3.8 + idx * 1.1);
    const b2 = Math.sin(t * 3.8 + idx * 1.1 + 0.6);
    pose.pelvisY = b * 1.2;
    pose.bodyScaleY = 1 + b * 0.018;
    pose.bodyScaleX = 1 / Math.sqrt(pose.bodyScaleY);
    pose.headRot = b2 * 0.025;
    if (isMaid) {
      // 大肥鱼：双手在裙摆上方轻柔扇动
      pose.nearArmRot = -0.04 - b2 * 0.05;
      pose.farArmRot = -0.04 - b2 * 0.05;
      pose.tailRot = Math.sin(t * 3.8 + idx) * 0.16;
    } else if (isCat) {
      // 哈基米：灵动摇猫尾 + 双手轻垂卫衣两侧
      pose.nearArmRot = -0.02 - b2 * 0.05;
      pose.farArmRot = -0.02 - b2 * 0.05;
      pose.tailRot = Math.sin(t * 4.2 + idx) * 0.22;
    } else {
      pose.nearArmRot = b2 * 0.045;
      pose.farArmRot = -b2 * 0.04;
      pose.tailRot = Math.sin(t * 3.6 + idx) * 0.14;
    }
    pose.auraScale = 1 + Math.sin(t * 4.5 + idx) * 0.06;
    pose.auraAlpha = 0.82;
    return pose;
  }

  if (action === 'run') {
    const cyc = t * 13.5;
    const s = Math.sin(cyc);
    const c = Math.cos(cyc);
    // 接地奔跑步态：双髋收拢至骨盆中心剪刀迈步，落地时骨盆微沉补偿旋转缩短，绝不悬空大劈叉！
    pose.hipXScale = 0.28;
    pose.pelvisY = 1.6 - Math.abs(c) * 3.2;
    pose.nearLegRot = s * 0.40;
    pose.farLegRot = -s * 0.40;
    pose.nearLegY = -2.2 * Math.max(0, c);
    pose.farLegY = -2.2 * Math.max(0, -c);

    if (isMaid) {
      // 大肥鱼专属：萌系女仆欢快小碎步（双臂全程在裙摆外侧负角舒展区摆动，绝不插肚子）
      pose.bodyRot = 0.10 + Math.abs(c) * 0.025;
      pose.headRot = -0.06 + s * 0.025;
      pose.nearArmRot = -0.34 + s * 0.14;
      pose.farArmRot = -0.26 - s * 0.16;
      pose.tailRot = 0.15 + Math.sin(cyc) * 0.20;
    } else if (isCat) {
      // 哈基米专属：敏捷赛博猫娘前掠疾跑（后手流线后扬，前爪灵活探摆）
      pose.bodyRot = 0.17 + Math.abs(c) * 0.03;
      pose.headRot = -0.10 + s * 0.03;
      pose.nearArmRot = -0.56 + s * 0.15;
      pose.farArmRot = -0.42 - s * 0.18;
      pose.tailRot = -0.18 + Math.sin(cyc * 0.8) * 0.14;
    } else {
      pose.bodyRot = 0.12 + Math.abs(c) * 0.03;
      pose.headRot = -0.07 + s * 0.03;
      // 围绕格斗抱架中心摆臂，禁止正角甩出脊背脱臼
      pose.nearArmRot = -0.18 - s * 0.22;
      pose.farArmRot = -0.18 + s * 0.22;
      pose.tailRot = 0.18 + Math.sin(cyc * 0.8) * 0.18;
    }
    pose.auraScale = 1.05 + Math.abs(s) * 0.06;
    pose.auraAlpha = 0.88;
    return pose;
  }

  if (action === 'jump_up') {
    pose.pelvisY = -3;
    pose.bodyRot = -0.06;
    pose.headRot = 0.04;
    pose.nearLegRot = -0.36;
    pose.farLegRot = 0.24;
    if (isMaid) {
      pose.nearArmRot = -0.52;
      pose.farArmRot = -0.48;
      pose.tailRot = 0.28;
    } else if (isCat) {
      pose.nearArmRot = -0.62;
      pose.farArmRot = -0.56;
      pose.tailRot = 0.34;
    } else {
      pose.nearArmRot = -0.45;
      pose.farArmRot = -0.32;
      pose.tailRot = 0.3;
    }
    pose.auraScale = 1.1;
    pose.auraAlpha = 0.9;
    return pose;
  }

  if (action === 'jump_fall') {
    pose.pelvisY = -1;
    pose.bodyRot = 0.08;
    pose.headRot = -0.04;
    pose.nearLegRot = 0.28;
    pose.farLegRot = -0.18;
    if (isMaid) {
      pose.nearArmRot = -0.68;
      pose.farArmRot = -0.62;
      pose.tailRot = -0.22;
    } else if (isCat) {
      pose.nearArmRot = -0.78;
      pose.farArmRot = -0.70;
      pose.tailRot = -0.28;
    } else {
      pose.nearArmRot = -0.42;
      pose.farArmRot = -0.28;
      pose.tailRot = -0.25;
    }
    pose.auraScale = 1.04;
    pose.auraAlpha = 0.86;
    return pose;
  }

  if (action === 'atk1' || action === 'atk2' || action === 'atk3') {
    const dur = action === 'atk3' ? 0.42 : 0.28;
    const rawPhase = f.animPhase !== undefined ? f.animPhase : (t % dur) / dur;
    const env = swingEnvelope(rawPhase);

    if (action === 'atk1') {
      if (isMaid) {
        pose.rootX = 3.5 * env;
        pose.bodyRot = 0.10 * env;
        pose.headRot = -0.05 * env;
        pose.farArmRot = -0.82 * env;
        pose.nearArmRot = -0.32 * env;
        pose.tailRot = 0.28 * env;
      } else if (isCat) {
        pose.rootX = 5 * env;
        pose.bodyRot = 0.14 * env;
        pose.headRot = -0.08 * env;
        pose.farArmRot = -0.82 * env;
        pose.nearArmRot = -0.42 * env;
        pose.tailRot = 0.24 * env;
      } else {
        pose.rootX = 4 * env;
        pose.bodyRot = 0.12 * env;
        pose.headRot = -0.06 * env;
        pose.nearArmRot = -0.38 * env;
        pose.farArmRot = 0.22 * env;
        pose.tailRot = 0.26 * env;
      }
      pose.nearLegRot = -0.22 * env;
      pose.farLegRot = 0.26 * env;
      pose.auraScale = 1 + 0.16 * Math.max(0, env);
    } else if (action === 'atk2') {
      if (isMaid) {
        pose.rootX = 4.5 * env;
        pose.pelvisY = -2 * Math.max(0, env);
        pose.bodyRot = 0.08 * env;
        pose.headRot = -0.06 * env;
        pose.farArmRot = -1.05 * env;
        pose.nearArmRot = -0.52 * env;
        pose.tailRot = 0.58 * env;
      } else if (isCat) {
        pose.rootX = 5.5 * env;
        pose.pelvisY = -2.2 * Math.max(0, env);
        pose.bodyRot = 0.10 * env;
        pose.headRot = -0.07 * env;
        pose.farArmRot = -1.12 * env;
        pose.nearArmRot = -0.28 * env;
        pose.tailRot = 0.36 * env;
      } else {
        pose.rootX = 5 * env;
        pose.bodyRot = -0.06 + 0.16 * env;
        pose.headRot = -0.08 * env;
        pose.farArmRot = -0.46 * env;
        pose.nearArmRot = 0.08 * env;
        pose.tailRot = -0.28 * env;
      }
      pose.nearLegRot = 0.28 * env;
      pose.farLegRot = -0.24 * env;
      pose.auraScale = 1 + 0.22 * Math.max(0, env);
    } else {
      if (isMaid) {
        pose.rootX = 6.5 * env;
        pose.pelvisY = 2 * Math.max(0, env);
        pose.bodyRot = 0.18 * env;
        pose.headRot = -0.10 * env;
        pose.farArmRot = -0.95 * env;
        pose.nearArmRot = -0.68 * env;
        pose.tailRot = 0.65 * env;
      } else if (isCat) {
        pose.rootX = 8 * env;
        pose.pelvisY = 2.5 * Math.max(0, env);
        pose.bodyRot = 0.24 * env;
        pose.headRot = -0.15 * env;
        pose.farArmRot = -0.92 * env;
        pose.nearArmRot = -0.80 * env;
        pose.tailRot = 0.52 * env;
      } else {
        // atk3 终结重击：靠整体前扑 + 躯干前倾出拳，绝不拉扯脱臼
        pose.rootX = 7 * env;
        pose.pelvisY = 2.5 * Math.max(0, env);
        pose.bodyRot = 0.22 * env;
        pose.headRot = -0.13 * env;
        pose.nearArmRot = -0.48 * env;
        pose.farArmRot = -0.30 * env;
        pose.tailRot = 0.45 * env;
      }
      pose.nearLegRot = -0.34 * env;
      pose.farLegRot = 0.36 * env;
      pose.auraScale = 1.08 + 0.28 * Math.max(0, env);
      pose.auraAlpha = 0.96;
    }
    return pose;
  }

  if (action === 'cast') {
    const p = Math.sin(t * 14) * 0.04;
    pose.rootX = 2;
    pose.bodyRot = 0.09;
    pose.headRot = -0.05;
    if (isMaid) {
      pose.farArmRot = -0.94 + p;
      pose.nearArmRot = -0.42 - p;
    } else if (isCat) {
      pose.farArmRot = -1.04 + p;
      pose.nearArmRot = -0.54 - p;
    } else {
      pose.nearArmRot = -0.42 + p;
      pose.farArmRot = -0.34 - p;
    }
    pose.nearLegRot = -0.18;
    pose.farLegRot = 0.22;
    pose.tailRot = 0.25 + p * 2;
    pose.auraScale = 1.18 + Math.sin(t * 10) * 0.06;
    pose.auraAlpha = 0.96;
    return pose;
  }

  if (action === 'domain') {
    const pulse = Math.sin(t * 7);
    pose.pelvisY = -1.5 + pulse * 1.4;
    pose.bodyRot = -0.05;
    pose.headRot = 0.03;
    if (isMaid) {
      pose.farArmRot = -0.88 + pulse * 0.05;
      pose.nearArmRot = -0.88 + pulse * 0.05;
    } else if (isCat) {
      pose.farArmRot = -0.96 + pulse * 0.06;
      pose.nearArmRot = -0.96 + pulse * 0.06;
    } else {
      pose.nearArmRot = -0.52 + pulse * 0.05;
      pose.farArmRot = -0.44 - pulse * 0.05;
    }
    pose.nearLegRot = -0.14;
    pose.farLegRot = 0.14;
    pose.tailRot = pulse * 0.22;
    pose.auraScale = 1.28 + pulse * 0.1;
    pose.auraAlpha = 1.0;
    return pose;
  }

  if (action === 'dash') {
    pose.pelvisY = 2;
    pose.nearLegRot = -0.44;
    pose.farLegRot = 0.50;
    if (isMaid) {
      pose.bodyRot = 0.22;
      pose.headRot = -0.14;
      pose.nearArmRot = -0.56;
      pose.farArmRot = -0.20;
      pose.tailRot = -0.22;
    } else if (isCat) {
      pose.bodyRot = 0.28;
      pose.headRot = -0.18;
      pose.nearArmRot = -0.76;
      pose.farArmRot = -0.52;
      pose.tailRot = -0.30;
    } else {
      // 曲肘格斗家冲刺：抱架护胸前倾，绝不把上臂往背后反拧脱臼
      pose.bodyRot = 0.24;
      pose.headRot = -0.16;
      pose.nearArmRot = -0.08;
      pose.farArmRot = -0.14;
      pose.tailRot = -0.28;
    }
    pose.auraScale = 1.12;
    pose.auraAlpha = 0.9;
    return pose;
  }

  if (action === 'block') {
    pose.pelvisY = 3;
    pose.bodyRot = -0.07;
    pose.headRot = 0.05;
    if (isMaid) {
      pose.farArmRot = -0.96;
      pose.nearArmRot = -0.24;
    } else if (isCat) {
      pose.farArmRot = -1.06;
      pose.nearArmRot = -0.32;
    } else {
      pose.nearArmRot = -0.52;
      pose.farArmRot = -0.42;
    }
    pose.nearLegRot = -0.20;
    pose.farLegRot = 0.24;
    pose.tailRot = -0.1;
    pose.auraScale = 0.98;
    pose.auraAlpha = 0.78;
    return pose;
  }

  if (action === 'hit') {
    const shake = Math.sin(t * 42) * 0.04;
    pose.useHitHead = true;
    pose.pelvisY = -1;
    pose.bodyRot = -0.24 + shake;
    pose.headRot = -0.18 + shake * 1.4;
    if (isMaid || isCat) {
      pose.farArmRot = -0.46 + shake;
      pose.nearArmRot = -0.46 - shake;
    } else {
      pose.nearArmRot = -0.30 + shake;
      pose.farArmRot = 0.08 - shake;
    }
    pose.nearLegRot = 0.22;
    pose.farLegRot = -0.12;
    pose.tailRot = -0.28;
    pose.auraScale = 0.92;
    pose.auraAlpha = 0.65;
    return pose;
  }

  if (action === 'knockdown') {
    pose.useHitHead = true;
    pose.rootY = -10;
    pose.rootRot = -1.46;
    pose.nearArmRot = 0.3;
    pose.farArmRot = -0.25;
    pose.nearLegRot = 0.08;
    pose.farLegRot = -0.05;
    pose.tailRot = -0.2;
    pose.auraScale = 0.7;
    pose.auraAlpha = 0.35;
    return pose;
  }

  return pose;
}

function getPartSize(img, partCfg) {
  const h = Math.max(1, partCfg.h || 40);
  const ratio = (img.naturalWidth / Math.max(1, img.naturalHeight)) * (partCfg.aspect || 1);
  return { w: h * ratio, h };
}

function drawPivotMarker(ctx, label, color = '#ef4444') {
  ctx.save();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-5, 0); ctx.lineTo(5, 0);
  ctx.moveTo(0, -5); ctx.lineTo(0, 5);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.stroke();
  if (label) {
    ctx.font = 'bold 8px Consolas, monospace';
    ctx.fillStyle = '#fef08a';
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.lineWidth = 2.5;
    ctx.strokeText(label, 5, -3);
    ctx.fillText(label, 5, -3);
  }
  ctx.restore();
}

function drawBoundsRect(ctx, dx, dy, w, h, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 2]);
  ctx.strokeRect(dx, dy, w, h);
  ctx.restore();
}

// 贴合下巴与两侧垂发的拱弧裁剪（用于长发女角前层头部）
function applyChinContourClip(ctx, dx, dy, w, h, headCfg) {
  const chinY = dy + h * (headCfg.chinClipY ?? 0.60);
  const sideY = dy + h * (headCfg.sideClipY ?? 0.82);
  const halfArch = w * (headCfg.chinArchW ?? 0.42) * 0.5;
  const cx = dx + w * 0.5;

  ctx.beginPath();
  ctx.moveTo(dx, dy);
  ctx.lineTo(dx + w, dy);
  ctx.lineTo(dx + w, sideY);
  // 从右侧垂发收弧至下巴右侧
  ctx.quadraticCurveTo(cx + halfArch * 1.15, sideY, cx + halfArch, chinY + 4);
  // 贴合下巴下缘微拱（露出 body 衣领）
  ctx.quadraticCurveTo(cx, chinY + 10, cx - halfArch, chinY + 4);
  // 从下巴左侧延伸回左侧垂发
  ctx.quadraticCurveTo(cx - halfArch * 1.15, sideY, dx, sideY);
  ctx.closePath();
  ctx.clip();
}

export function drawRiggedCharacter(ctx, rigs, charId, fighterState, t, options = {}) {
  const rig = rigs[charId];
  const cfg = options.configOverride || RIG_CONFIGS[charId] || RIG_CONFIGS.deepseek;
  if (!rig || !cfg) return;

  const vis = options.partVisibility || {};
  const show = (layer) => vis[layer] !== false;
  const showPivots = Boolean(options.showPivots);
  const showBounds = Boolean(options.showBounds);

  const pose = computeRigPose(fighterState, t, cfg);
  const headImg = pose.useHitHead ? rig.head_hit : rig.head_idle;

  ctx.save();
  ctx.translate(pose.rootX, pose.rootY);
  ctx.rotate(pose.rootRot);

  const pivots = [];
  const drawPart = (img, partCfg, opts = {}) => {
    const { w, h } = getPartSize(img, partCfg);
    const dx = -w * partCfg.ax;
    const dy = -h * partCfg.ay;
    // 先镜像再旋转，确保 flipX: true 时 +baseRot / -animRot 左右对称
    if (partCfg.flipX) ctx.scale(-1, 1);
    if (opts.rot) ctx.rotate(opts.rot);
    if (opts.clipHead) {
      ctx.save();
      applyChinContourClip(ctx, dx, dy, w, h, partCfg);
      ctx.drawImage(img, dx, dy, w, h);
      ctx.restore();
    } else {
      ctx.drawImage(img, dx, dy, w, h);
    }
    if (showBounds) {
      drawBoundsRect(ctx, dx, dy, w, h, opts.boundColor || 'rgba(56,189,248,0.85)');
    }
  };

  const applyBodyTransform = () => {
    ctx.translate(cfg.body.x + pose.pelvisX, cfg.body.y + pose.pelvisY);
    ctx.rotate((cfg.body.baseRot || 0) + pose.bodyRot);
  };

  const drawFarArm = () => {
    if (!show('farArm') || !rig.arm) return;
    ctx.save();
    applyBodyTransform();
    ctx.translate(cfg.farArm.x + pose.farArmX, cfg.farArm.y + pose.farArmY);
    drawPart(rig.arm, cfg.farArm, {
      rot: (cfg.farArm.baseRot || 0) + pose.farArmRot,
      boundColor: '#fb923c',
    });
    ctx.restore();
    if (showPivots) {
      pivots.push({
        label: 'FA',
        color: '#fb923c',
        draw: () => {
          applyBodyTransform();
          ctx.translate(cfg.farArm.x + pose.farArmX, cfg.farArm.y + pose.farArmY);
        },
      });
    }
  };

  const drawNearArm = () => {
    if (!show('nearArm') || !rig.arm) return;
    ctx.save();
    applyBodyTransform();
    ctx.translate(cfg.nearArm.x + pose.nearArmX, cfg.nearArm.y + pose.nearArmY);
    drawPart(rig.arm, cfg.nearArm, {
      rot: (cfg.nearArm.baseRot || 0) + pose.nearArmRot,
      boundColor: '#ef4444',
    });
    ctx.restore();
    if (showPivots) {
      pivots.push({
        label: 'NA',
        color: '#ef4444',
        draw: () => {
          applyBodyTransform();
          ctx.translate(cfg.nearArm.x + pose.nearArmX, cfg.nearArm.y + pose.nearArmY);
        },
      });
    }
  };

  const armsBehindBody = cfg.armLayer === 'behindBody';
  const armsCollarCap = cfg.armLayer === 'frontWithCollarCap';

  // 1. tail / aura（最底层）
  if (show('tail') && rig.tail) {
    ctx.save();
    if (cfg.tail.mode === 'aura') {
      ctx.translate(cfg.tail.x + pose.pelvisX * 0.5, cfg.tail.y + pose.pelvisY * 0.5);
      ctx.scale(pose.auraScale, pose.auraScale);
      ctx.globalAlpha = pose.auraAlpha;
      drawPart(rig.tail, cfg.tail, { rot: cfg.tail.baseRot || 0, boundColor: '#c084fc' });
    } else {
      if (cfg.tail.followBody) applyBodyTransform();
      ctx.translate(cfg.tail.x, cfg.tail.y);
      const tRot = (cfg.tail.baseRot || 0) + (cfg.tail.flipX ? -pose.tailRot : pose.tailRot);
      drawPart(rig.tail, cfg.tail, { rot: tRot, boundColor: '#34d399' });
    }
    ctx.restore();
    if (showPivots) {
      pivots.push({
        label: 'TL',
        color: '#34d399',
        draw: () => {
          if (cfg.tail.mode !== 'aura' && cfg.tail.followBody) applyBodyTransform();
          ctx.translate(cfg.tail.x + (cfg.tail.mode === 'aura' ? pose.pelvisX * 0.5 : 0), cfg.tail.y + (cfg.tail.mode === 'aura' ? pose.pelvisY * 0.5 : 0));
        },
      });
    }
  }

  // 2. backHair（长发角色完整后发层，位于 body 后面）
  if (show('backHair') && cfg.head.hasBackHair && headImg) {
    ctx.save();
    applyBodyTransform();
    ctx.translate(cfg.head.x + pose.headX, cfg.head.y + pose.headY);
    drawPart(headImg, cfg.head, {
      rot: (cfg.head.baseRot || 0) + pose.headRot,
      boundColor: 'rgba(244,114,182,0.55)',
    });
    ctx.restore();
  }

  // 3. split/behindBody 模式下的远侧手臂
  if (!armsCollarCap) {
    drawFarArm();
  }

  // 4. farLeg（远侧腿，支持奔跑 hipXScale 收拢与提膝 farLegY）
  if (show('farLeg') && rig.leg) {
    const lx = cfg.farLeg.x * pose.hipXScale + pose.pelvisX;
    const ly = cfg.farLeg.y + pose.pelvisY + pose.farLegY;
    ctx.save();
    ctx.translate(lx, ly);
    drawPart(rig.leg, cfg.farLeg, {
      rot: (cfg.farLeg.baseRot || 0) + pose.farLegRot,
      boundColor: '#fbbf24',
    });
    ctx.restore();
    if (showPivots) {
      pivots.push({
        label: 'FL',
        color: '#fbbf24',
        draw: () => ctx.translate(lx, ly),
      });
    }
  }

  // 5. nearLeg（近侧腿）
  if (show('nearLeg') && rig.leg) {
    const lx = cfg.nearLeg.x * pose.hipXScale + pose.pelvisX;
    const ly = cfg.nearLeg.y + pose.pelvisY + pose.nearLegY;
    ctx.save();
    ctx.translate(lx, ly);
    drawPart(rig.leg, cfg.nearLeg, {
      rot: (cfg.nearLeg.baseRot || 0) + pose.nearLegRot,
      boundColor: '#fde047',
    });
    ctx.restore();
    if (showPivots) {
      pivots.push({
        label: 'NL',
        color: '#fde047',
        draw: () => ctx.translate(lx, ly),
      });
    }
  }

  if (armsBehindBody) {
    drawNearArm();
  }

  // 6. body（躯干衣裙，下摆覆盖腿根）
  if (show('body') && rig.body) {
    ctx.save();
    applyBodyTransform();
    ctx.scale(pose.bodyScaleX, pose.bodyScaleY);
    drawPart(rig.body, cfg.body, { boundColor: '#38bdf8' });
    ctx.restore();
    if (showPivots) {
      pivots.push({
        label: 'BD',
        color: '#38bdf8',
        draw: () => applyBodyTransform(),
      });
    }
  }

  // 6b. frontWithCollarCap 模式（大肥鱼 & 哈基米）：
  // 先在裙子/衣身上方绘制双臂，再重绘 body 顶部 collarCapRatio 的衣领/荷叶边/连帽自然压住肩顶接缝
  if (armsCollarCap) {
    drawFarArm();
    drawNearArm();
    if (show('body') && rig.body) {
      const capRatio = cfg.collarCapRatio ?? 0.25;
      ctx.save();
      applyBodyTransform();
      ctx.scale(pose.bodyScaleX, pose.bodyScaleY);
      const { w, h } = getPartSize(rig.body, cfg.body);
      const dx = -w * cfg.body.ax;
      const dy = -h * cfg.body.ay;
      ctx.beginPath();
      ctx.rect(dx - 2, dy - 2, w + 4, h * capRatio + 2);
      ctx.clip();
      ctx.drawImage(rig.body, dx, dy, w, h);
      ctx.restore();
    }
  }

  const drawHeadFront = () => {
    if (!show('headFront') || !headImg) return;
    ctx.save();
    applyBodyTransform();
    ctx.translate(cfg.head.x + pose.headX, cfg.head.y + pose.headY);
    drawPart(headImg, cfg.head, {
      rot: (cfg.head.baseRot || 0) + pose.headRot,
      clipHead: Boolean(cfg.head.hasBackHair),
      boundColor: '#f472b6',
    });
    ctx.restore();
    if (showPivots) {
      pivots.push({
        label: 'HD',
        color: '#f472b6',
        draw: () => {
          applyBodyTransform();
          ctx.translate(cfg.head.x + pose.headX, cfg.head.y + pose.headY);
        },
      });
    }
  };

  // 7. headFront（若无 hoodCapRatio 则在此绘制；有 hoodCapRatio 时放到连帽顶盖之后，避免连帽挡住下巴/嘴巴！）
  const hasSplitHoodCap = !armsBehindBody && !armsCollarCap && cfg.hoodCapRatio > 0;
  if (!hasSplitHoodCap) {
    drawHeadFront();
  }

  // 8. nearArm（仅 3/4 曲肘 split 模式画在 body 前面填满肩窝）
  if (!armsBehindBody && !armsCollarCap) {
    drawNearArm();
    // 可选连帽/衣领顶盖（如虎杖红帽领、哈基米连帽底缘），压在近侧肩球顶端避免袖顶盖过衣领
    if (cfg.hoodCapRatio > 0 && show('body') && rig.body) {
      ctx.save();
      applyBodyTransform();
      ctx.scale(pose.bodyScaleX, pose.bodyScaleY);
      const { w, h } = getPartSize(rig.body, cfg.body);
      const dx = -w * cfg.body.ax;
      const dy = -h * cfg.body.ay;
      ctx.beginPath();
      ctx.rect(dx - 2, dy - 2, w + 4, h * cfg.hoodCapRatio + 2);
      ctx.clip();
      ctx.drawImage(rig.body, dx, dy, w, h);
      ctx.restore();
    }
  }

  if (hasSplitHoodCap) {
    drawHeadFront();
  }

  // 绘制最顶层关节枢轴靶心点
  if (showPivots) {
    for (const p of pivots) {
      ctx.save();
      p.draw();
      drawPivotMarker(ctx, p.label, p.color);
      ctx.restore();
    }
    // 根节点 (0,0) 地面接触点
    drawPivotMarker(ctx, 'ROOT', '#22c55e');
  }

  ctx.restore();
}

import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  GROUND_Y,
  FIGHTER_WIDTH,
  FIGHTER_HEIGHT,
  MAX_ENERGY,
  DOMAIN_COST,
  DOMAIN_DURATION,
  DOMAIN_CLASH_WINDOW,
  DOMAIN_CLASH_DURATION,
  BOSS_SUKUNA_HP,
  getCharacter,
} from './characters.js';

const GRAVITY = 1850;
const ROUND_TIME = 120;
const WIN_ROUNDS_BO3 = 2;
const SUBSTITUTION_COST = 2;
const MAX_COMBO_BEFORE_KNOCKDOWN = 4;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export class GameEngine {
  constructor(options = {}) {
    this.mode = options.mode || 'pvp'; // 'pvp' | 'ai' | 'boss'
    this.aiDifficulty = options.aiDifficulty || 'normal'; // 'normal' | 'hard'
    this.p1CharId = options.p1CharId || 'deepseek';
    this.p2CharId = options.p2CharId || 'sukuna';
    this.round = 1;
    this.roundTimer = ROUND_TIME;
    this.elapsedTime = 0;
    this.scores = [0, 0];
    this.phase = 'intro'; // 'intro' | 'fighting' | 'round_end' | 'match_end'
    this.phaseTimer = 1.6;
    this.winnerIdx = -1;
    this.hitstop = 0;
    this.screenShake = 0;
    this.seqId = 1;
    this.projectiles = [];
    this.effects = [];
    this.floatingTexts = [];
    this.banner = null;
    this.domain = null;
    this.clash = null;
    this.delayedHits = [];
    this.inputs = [this.createEmptyInput(), this.createEmptyInput()];
    this.prevInputs = [this.createEmptyInput(), this.createEmptyInput()];
    this.aiState = { moveDir: 0, jump: false, block: false, decisionCd: 0.2 };
    this.events = [];
    this.initRound(true);
  }

  createEmptyInput() {
    return {
      left: false,
      right: false,
      up: false,
      down: false,
      attack: false,
      dash: false,
      skillU: false,
      skillI: false,
      skillO: false,
      domain: false,
    };
  }

  // 严格按玩家槽位隔离输入（生成全新对象避免引用共享）
  setInput(playerIdx, raw) {
    if (playerIdx !== 0 && playerIdx !== 1) return;
    if (!raw || typeof raw !== 'object') return;
    this.inputs[playerIdx] = {
      left: Boolean(raw.left),
      right: Boolean(raw.right),
      up: Boolean(raw.up),
      down: Boolean(raw.down),
      attack: Boolean(raw.attack),
      dash: Boolean(raw.dash),
      skillU: Boolean(raw.skillU),
      skillI: Boolean(raw.skillI),
      skillO: Boolean(raw.skillO),
      domain: Boolean(raw.domain),
    };
  }

  justPressed(idx, key) {
    return this.inputs[idx][key] && !this.prevInputs[idx][key];
  }

  createFighter(idx, charId) {
    const ch = getCharacter(charId);
    const isBoss = this.mode === 'boss' && idx === 1;
    const maxHp = isBoss ? BOSS_SUKUNA_HP : ch.hp;
    return {
      idx,
      charId: ch.id,
      name: isBoss ? '宿傩·伏黑惠（十影）' : ch.name,
      isBoss,
      x: idx === 0 ? 560 : ARENA_WIDTH - 560,
      y: GROUND_Y,
      vx: 0,
      vy: 0,
      facing: idx === 0 ? 1 : -1,
      hp: maxHp,
      maxHp,
      guardHp: 100,
      maxGuardHp: 100,
      energy: 4,
      maxEnergy: MAX_ENERGY,
      grounded: true,
      jumpsLeft: 2,
      state: 'idle', // idle | run | jump | attack | hit | dash | block | dead | cast | knockdown
      stateTimer: 0,
      comboStep: 0,
      comboResetTimer: 0,
      comboTaken: 0,
      comboTakenReset: 0,
      knockdownTimer: 0,
      invulnTimer: 0,
      stunTimer: 0,
      slowTimer: 0,
      superArmorTimer: 0,
      buffTimer: 0,
      shieldTimer: 0,
      dashCd: 0,
      dashDir: 1,
      blocking: false,
      cds: { J: 0, U: 0, I: 0, O: 0, L: 0 },
      animTime: 0,
      hitFlash: 0,
      slamPending: false,
      lastAttackerIdx: -1,
      exprOverride: null,
      exprTimer: 0,
    };
  }

  initRound(isFirst = false) {
    if (isFirst) {
      this.round = 1;
      this.scores = [0, 0];
      this.winnerIdx = -1;
    }
    this.fighters = [
      this.createFighter(0, this.p1CharId),
      this.createFighter(1, this.p2CharId),
    ];
    // 严格清空双端输入，防止上一局按键残留
    this.inputs = [this.createEmptyInput(), this.createEmptyInput()];
    this.prevInputs = [this.createEmptyInput(), this.createEmptyInput()];
    this.roundTimer = ROUND_TIME;
    this.projectiles = [];
    this.effects = [];
    this.floatingTexts = [];
    this.delayedHits = [];
    this.domain = null;
    this.clash = null;
    this.hitstop = 0;
    this.phase = 'intro';
    this.phaseTimer = 1.5;

    const p2Char = getCharacter(this.p2CharId);
    if (this.mode === 'boss') {
      this.pushBanner('我打宿傩？', `挑战 6000 HP 宿傩·伏黑惠（十影）！`, '#ef4444', p2Char.id, 1.8, false);
    } else {
      this.pushBanner(`第 ${this.round} 回合`, isFirst ? 'FIGHT!' : '准备开战！', '#a78bfa', null, 1.4, false);
    }
    this.pushEvent('round_start', { round: this.round, isBoss: this.mode === 'boss' });
  }

  nextRound() {
    this.round += 1;
    this.initRound(false);
  }

  pushEvent(type, payload = {}) {
    this.events.push({ id: this.seqId++, type, ...payload });
    if (this.events.length > 40) this.events.shift();
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  pushBanner(title, sub, color, charId, duration = 1.7, isDomain = false) {
    const ch = charId ? getCharacter(charId) : null;
    this.banner = {
      title,
      sub,
      color,
      charId: ch ? ch.id : null,
      portrait: ch ? ch.portrait : null,
      timer: duration,
      maxTimer: duration,
      isDomain,
    };
  }

  spawnText(x, y, text, color = '#ffffff', size = 24, life = 0.75) {
    this.floatingTexts.push({
      id: this.seqId++,
      x,
      y,
      vy: -75,
      text,
      color,
      size,
      life,
      maxLife: life,
    });
    if (this.floatingTexts.length > 40) this.floatingTexts.shift();
  }

  spawnEffect(type, x, y, opts = {}) {
    this.effects.push({
      id: this.seqId++,
      type,
      x,
      y,
      color: opts.color || '#ffffff',
      accent: opts.accent || '#a78bfa',
      radius: opts.radius || 40,
      life: opts.life || 0.35,
      maxLife: opts.life || 0.35,
      facing: opts.facing || 1,
      w: opts.w || 0,
      h: opts.h || 0,
    });
    if (this.effects.length > 65) this.effects.shift();
  }

  step(dt) {
    dt = Math.min(dt, 0.05);
    this.elapsedTime += dt;

    if (this.screenShake > 0) {
      this.screenShake = Math.max(0, this.screenShake - dt * 28);
    }

    if (this.banner) {
      this.banner.timer -= dt;
      if (this.banner.timer <= 0) this.banner = null;
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const t = this.floatingTexts[i];
      t.y += t.vy * dt;
      t.vy *= 0.94;
      t.life -= dt;
      if (t.life <= 0) this.floatingTexts.splice(i, 1);
    }
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.life -= dt;
      if (e.life <= 0) this.effects.splice(i, 1);
    }

    if (this.hitstop > 0) {
      this.hitstop -= dt;
      this.syncPrevInputs();
      return;
    }

    if (this.phase === 'intro') {
      this.phaseTimer -= dt;
      this.fighters.forEach((f) => (f.animTime += dt));
      if (this.phaseTimer <= 0) {
        this.phase = 'fighting';
        this.pushBanner('FIGHT!', this.mode === 'boss' ? '「受击按 K 可消耗 2 能量替身脱身！」' : '展开对决！', '#fde047', null, 1.0, false);
      }
      this.syncPrevInputs();
      return;
    }

    if (this.phase === 'round_end') {
      this.phaseTimer -= dt;
      this.fighters.forEach((f) => (f.animTime += dt));
      if (this.phaseTimer <= 0) {
        if (this.mode === 'boss') {
          this.phase = 'match_end';
        } else if (this.scores[0] >= WIN_ROUNDS_BO3 || this.scores[1] >= WIN_ROUNDS_BO3) {
          this.phase = 'match_end';
          this.winnerIdx = this.scores[0] >= WIN_ROUNDS_BO3 ? 0 : 1;
        } else {
          this.nextRound();
        }
      }
      this.syncPrevInputs();
      return;
    }

    if (this.phase === 'match_end') {
      this.fighters.forEach((f) => (f.animTime += dt));
      this.syncPrevInputs();
      return;
    }

    // 仅控制 AI 槽位 (idx = 1)，绝不触碰 idx = 0
    if (this.mode === 'ai' || this.mode === 'boss') {
      this.updateAI(dt);
    }

    if (this.clash) {
      this.updateDomainClash(dt);
      this.syncPrevInputs();
      return;
    }

    this.roundTimer = Math.max(0, this.roundTimer - dt);
    if (this.roundTimer <= 0) {
      this.resolveRoundByTime();
      this.syncPrevInputs();
      return;
    }

    this.updateFighter(0, dt);
    this.updateFighter(1, dt);
    this.separateFighters();
    this.updateProjectiles(dt);
    this.updateDelayedHits(dt);

    if (this.domain) {
      this.updateDomain(dt);
    }

    if (this.fighters[0].hp <= 0 || this.fighters[1].hp <= 0) {
      this.resolveRoundByKO();
    }

    this.syncPrevInputs();
  }

  syncPrevInputs() {
    this.prevInputs[0] = { ...this.inputs[0] };
    this.prevInputs[1] = { ...this.inputs[1] };
  }

  separateFighters() {
    const a = this.fighters[0];
    const b = this.fighters[1];
    const dx = b.x - a.x;
    const minDist = 44;
    const dy = Math.abs(b.y - a.y);
    if (Math.abs(dx) < minDist && dy < 72) {
      const push = (minDist - Math.abs(dx)) * 0.5;
      const dir = dx >= 0 ? 1 : -1;
      a.x = clamp(a.x - dir * push, 52, ARENA_WIDTH - 52);
      b.x = clamp(b.x + dir * push, 52, ARENA_WIDTH - 52);
    }
  }

  triggerSubstitution(idx) {
    const f = this.fighters[idx];
    const opp = this.fighters[1 - idx];
    const inp = this.inputs[idx];
    const ch = getCharacter(f.charId);

    f.energy = Math.max(0, f.energy - SUBSTITUTION_COST);
    f.stunTimer = 0;
    f.knockdownTimer = 0;
    f.comboTaken = 0;
    f.comboTakenReset = 0;
    f.invulnTimer = 0.5;
    f.dashCd = 0.55;
    f.state = 'dash';
    f.stateTimer = 0.14;
    f.exprOverride = 'attack';
    f.exprTimer = 0.35;

    // 爆发白烟震开近身对手
    this.spawnEffect('smoke', f.x, f.y - 46, { color: '#f8fafc', accent: ch.color, radius: 130, life: 0.42 });
    this.spawnEffect('ring', f.x, f.y - 46, { color: '#fde047', accent: ch.color, radius: 155, life: 0.36 });
    this.spawnText(f.x, f.y - 108, '替身脱身!', '#fde047', 26, 0.85);
    this.screenShake = Math.max(this.screenShake, 12);
    this.pushEvent('dash', { x: f.x });

    if (Math.abs(opp.x - f.x) < 185 && Math.abs(opp.y - f.y) < 110) {
      const pushDir = opp.x >= f.x ? 1 : -1;
      opp.vx = pushDir * 390;
      opp.stunTimer = Math.max(opp.stunTimer, 0.22);
      opp.hitFlash = 0.12;
    }

    // 朝方向键（默认远离对手）瞬移
    const inputDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    const escapeDir = inputDir !== 0 ? inputDir : (f.x <= opp.x ? -1 : 1);
    f.x = clamp(f.x + escapeDir * 130, 56, ARENA_WIDTH - 56);
    f.facing = opp.x >= f.x ? 1 : -1;
  }

  updateFighter(idx, dt) {
    const f = this.fighters[idx];
    const opp = this.fighters[1 - idx];
    const ch = getCharacter(f.charId);
    const inp = this.inputs[idx];

    f.animTime += dt;

    for (const k of Object.keys(f.cds)) {
      if (f.cds[k] > 0) f.cds[k] = Math.max(0, f.cds[k] - dt);
    }
    if (f.invulnTimer > 0) f.invulnTimer = Math.max(0, f.invulnTimer - dt);
    if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dt);
    if (f.stunTimer > 0) f.stunTimer = Math.max(0, f.stunTimer - dt);
    if (f.slowTimer > 0) f.slowTimer = Math.max(0, f.slowTimer - dt);
    if (f.superArmorTimer > 0) f.superArmorTimer = Math.max(0, f.superArmorTimer - dt);
    if (f.buffTimer > 0) f.buffTimer = Math.max(0, f.buffTimer - dt);
    if (f.shieldTimer > 0) f.shieldTimer = Math.max(0, f.shieldTimer - dt);
    if (f.dashCd > 0) f.dashCd = Math.max(0, f.dashCd - dt);
    if (f.exprTimer > 0) {
      f.exprTimer -= dt;
      if (f.exprTimer <= 0) f.exprOverride = null;
    }
    if (f.comboResetTimer > 0) {
      f.comboResetTimer -= dt;
      if (f.comboResetTimer <= 0) f.comboStep = 0;
    }
    if (f.comboTakenReset > 0) {
      f.comboTakenReset -= dt;
      if (f.comboTakenReset <= 0) f.comboTaken = 0;
    }

    const regenRate = f.isBoss ? 0.95 : f.buffTimer > 0 ? 0.95 : 0.72;
    f.energy = clamp(f.energy + regenRate * dt, 0, f.maxEnergy);

    if (f.stateTimer > 0) {
      f.stateTimer = Math.max(0, f.stateTimer - dt);
    }

    // 倒地状态：结束时赋予 0.65s 起身无敌保护
    if (f.knockdownTimer > 0) {
      f.knockdownTimer = Math.max(0, f.knockdownTimer - dt);
      f.state = 'knockdown';
      f.blocking = false;
      f.vx *= 0.85;
      this.applyPhysics(f, dt);
      if (f.knockdownTimer <= 0) {
        f.invulnTimer = 0.65;
        f.comboTaken = 0;
        f.state = 'idle';
        this.spawnText(f.x, f.y - 102, '起身保护', '#a78bfa', 18, 0.65);
      }
      return;
    }

    // 受击硬直：允许消耗 2 能量按 K 发动「替身瞬步脱身」
    if (f.stunTimer > 0) {
      if (this.justPressed(idx, 'dash') && f.energy >= SUBSTITUTION_COST) {
        this.triggerSubstitution(idx);
        return;
      }
      f.blocking = false;
      f.state = 'hit';
      f.vx *= 0.86;
      this.applyPhysics(f, dt);
      return;
    }

    // 冲刺态
    if (f.state === 'dash' && f.stateTimer > 0) {
      f.vx = f.dashDir * 820;
      f.vy = 0;
      this.applyPhysics(f, dt);
      if (f.stateTimer <= 0) f.state = f.grounded ? 'idle' : 'jump';
      return;
    }

    // 攻击/施法僵直
    if ((f.state === 'attack' || f.state === 'cast') && f.stateTimer > 0) {
      f.vx *= 0.86;
      this.applyPhysics(f, dt);
      if (f.slamPending && f.grounded) {
        f.slamPending = false;
        this.triggerWhaleSlamImpact(f);
      }
      return;
    }

    // 严格按玩家自己按键决定移动方向与朝向，绝不互相干扰
    const speedMult = (f.slowTimer > 0 ? 0.45 : 1) * (f.buffTimer > 0 ? 1.28 : 1);
    const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    f.blocking = inp.down && f.grounded && moveDir === 0;

    if (f.blocking) {
      f.vx *= 0.72;
      f.state = 'block';
    } else if (moveDir !== 0) {
      // 未格挡时自动回复格挡耐久
      f.guardHp = clamp(f.guardHp + 22 * dt, 0, f.maxGuardHp);
      f.vx = moveDir * ch.speed * speedMult;
      f.facing = moveDir;
      if (f.grounded) f.state = 'run';
    } else {
      f.guardHp = clamp(f.guardHp + 22 * dt, 0, f.maxGuardHp);
      f.vx *= 0.76;
      if (Math.abs(f.vx) < 8) f.vx = 0;
      if (f.grounded) f.state = 'idle';
      if (Math.abs(opp.x - f.x) > 12) {
        f.facing = opp.x >= f.x ? 1 : -1;
      }
    }

    // 跳跃 / 二段跳
    if (this.justPressed(idx, 'up') && f.jumpsLeft > 0) {
      f.vy = -ch.jumpVel;
      f.grounded = false;
      f.jumpsLeft -= 1;
      f.state = 'jump';
      this.spawnEffect('ring', f.x, f.y - 6, { color: ch.color, radius: 28, life: 0.25 });
      this.pushEvent('jump', { x: f.x });
    }

    if (inp.down && !f.grounded) {
      f.vy += GRAVITY * 1.4 * dt;
    }

    // 冲刺闪避 (K)
    if (this.justPressed(idx, 'dash') && f.dashCd <= 0) {
      f.dashDir = moveDir !== 0 ? moveDir : f.facing;
      f.facing = f.dashDir;
      f.state = 'dash';
      f.stateTimer = 0.17;
      f.invulnTimer = Math.max(f.invulnTimer, 0.28);
      f.dashCd = 0.72;
      this.spawnEffect('afterimage', f.x, f.y - 45, { color: ch.color, facing: f.facing, life: 0.28 });
      this.pushEvent('dash', { x: f.x });
      return;
    }

    // 领域展开 (L)
    if (this.justPressed(idx, 'domain') && f.cds.L <= 0 && f.energy >= DOMAIN_COST) {
      this.castDomain(idx);
      return;
    }

    if (this.justPressed(idx, 'skillO') && this.canUseSkill(f, ch, 'O')) {
      this.castSkill(idx, 'O');
      return;
    }
    if (this.justPressed(idx, 'skillI') && this.canUseSkill(f, ch, 'I')) {
      this.castSkill(idx, 'I');
      return;
    }
    if (this.justPressed(idx, 'skillU') && this.canUseSkill(f, ch, 'U')) {
      this.castSkill(idx, 'U');
      return;
    }

    if (this.justPressed(idx, 'attack') && f.cds.J <= 0) {
      this.performBasicAttack(idx);
      return;
    }

    this.applyPhysics(f, dt);
  }

  canUseSkill(f, ch, key) {
    const sk = ch.skills[key];
    return sk && f.cds[key] <= 0 && f.energy >= sk.cost;
  }

  applyPhysics(f, dt) {
    f.vy += GRAVITY * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;

    f.x = clamp(f.x, 52, ARENA_WIDTH - 52);

    if (f.y >= GROUND_Y) {
      f.y = GROUND_Y;
      f.vy = 0;
      f.grounded = true;
      f.jumpsLeft = 2;
      if (f.state === 'jump') f.state = 'idle';
    } else {
      f.grounded = false;
    }
  }

  performBasicAttack(idx) {
    const f = this.fighters[idx];
    const opp = this.fighters[1 - idx];
    const ch = getCharacter(f.charId);

    f.facing = opp.x >= f.x ? 1 : -1;
    f.comboStep = (f.comboStep % 3) + 1;
    f.comboResetTimer = 0.75;
    f.state = 'attack';
    f.stateTimer = 0.17;
    f.exprOverride = 'attack';
    f.exprTimer = 0.25;
    f.cds.J = ch.skills.J.cd * (f.buffTimer > 0 ? 0.78 : 1);
    f.vx = f.facing * (f.comboStep === 3 ? 210 : 120);

    const reach = 88;
    const hitBox = {
      x: f.facing > 0 ? f.x + 6 : f.x - 6 - reach,
      y: f.y - FIGHTER_HEIGHT + 4,
      w: reach,
      h: FIGHTER_HEIGHT - 8,
    };
    const oppBox = {
      x: opp.x - FIGHTER_WIDTH / 2,
      y: opp.y - FIGHTER_HEIGHT,
      w: FIGHTER_WIDTH,
      h: FIGHTER_HEIGHT,
    };

    this.spawnEffect('slash', f.x + f.facing * 52, f.y - 48, {
      color: ch.color,
      accent: ch.accent,
      facing: f.facing,
      radius: f.comboStep === 3 ? 52 : 38,
      life: 0.18,
    });

    if (rectsOverlap(hitBox, oppBox)) {
      const baseDmg = f.comboStep === 3 ? 52 : 32;
      const dmg = Math.round(baseDmg * (f.buffTimer > 0 ? 1.25 : 1) * (f.isBoss ? 0.9 : 1));
      this.applyDamage(opp, f, dmg, f.facing * (f.comboStep === 3 ? 280 : 110), f.comboStep === 3 ? -180 : 0, {
        stun: f.comboStep === 3 ? 0.26 : 0.15,
        hitstop: f.comboStep === 3 ? 0.06 : 0.03,
        shake: f.comboStep === 3 ? 8 : 4,
        energyGain: 0.45,
        knockdown: f.comboStep === 3,
        label: f.comboStep === 3 ? `${dmg}!` : `${dmg}`,
        color: ch.accent,
      });
      this.pushEvent('hit_light', { heavy: f.comboStep === 3 });
    } else {
      this.pushEvent('swing', {});
    }
  }

  castSkill(idx, key) {
    const f = this.fighters[idx];
    const opp = this.fighters[1 - idx];
    const ch = getCharacter(f.charId);
    const sk = ch.skills[key];

    f.facing = opp.x >= f.x ? 1 : -1;
    f.energy = Math.max(0, f.energy - sk.cost);
    f.cds[key] = sk.cd * (f.isBoss ? 0.8 : 1);
    f.state = 'cast';
    f.stateTimer = key === 'O' ? 0.46 : 0.28;
    f.exprOverride = 'attack';
    f.exprTimer = 0.45;

    this.pushBanner(sk.name, ch.fullName, ch.color, ch.id, 0.95, false);
    this.pushEvent('skill_cast', { charId: ch.id, key });

    // 高爆发 O 技能增加 0.2s 前摇蓄力预警光圈，给对手留出闪避/格挡反应窗口
    if (key === 'O') {
      this.spawnEffect('startup', f.x, f.y - 48, { color: ch.color, accent: '#fde047', radius: 74, life: 0.22 });
    }

    if (f.charId === 'deepseek') {
      if (key === 'U') {
        for (let i = 0; i < 5; i++) {
          this.spawnProjectile({
            ownerIdx: idx,
            kind: 'rice',
            x: f.x + f.facing * 36,
            y: f.y - 46 + (i - 2) * 8,
            vx: f.facing * (740 + i * 25),
            vy: (i - 2) * 18,
            w: 24,
            h: 16,
            dmg: 24,
            color: '#f8fafc',
            accent: '#38bdf8',
            delay: i * 0.06,
            life: 1.5,
          });
        }
      } else if (key === 'I') {
        f.vy = -560;
        f.vx = f.facing * 340;
        f.grounded = false;
        f.slamPending = true;
        f.stateTimer = 0.48;
        f.superArmorTimer = 0.45;
      } else if (key === 'O') {
        f.superArmorTimer = 1.6;
        f.energy = clamp(f.energy + 1.5, 0, f.maxEnergy);
        this.spawnText(f.x, f.y - 108, '深度思考中...', '#38bdf8', 22, 1.0);
        for (let i = 0; i < 3; i++) {
          this.spawnProjectile({
            ownerIdx: idx,
            kind: 'r1_orb',
            x: f.x + f.facing * 20,
            y: f.y - 80 - i * 18,
            vx: f.facing * 260,
            vy: -120 + i * 60,
            w: 26,
            h: 26,
            dmg: 44,
            color: '#38bdf8',
            accent: '#e0f2fe',
            homing: true,
            delay: 0.2 + i * 0.14,
            life: 2.8,
          });
        }
      }
    } else if (f.charId === 'gemini') {
      if (key === 'U') {
        const palette = ['#4285f4', '#ea4335', '#fbbc05', '#34a853'];
        for (let i = 0; i < 4; i++) {
          const angle = (i - 1.5) * 0.14;
          const spd = 760;
          this.spawnProjectile({
            ownerIdx: idx,
            kind: 'prism_star',
            x: f.x + f.facing * 36,
            y: f.y - 52,
            vx: Math.cos(angle) * spd * f.facing,
            vy: Math.sin(angle) * spd,
            w: 26,
            h: 26,
            dmg: 30,
            color: palette[i],
            accent: '#f5d0fe',
            life: 1.6,
          });
        }
      } else if (key === 'I') {
        f.vx = f.facing * 720;
        f.invulnTimer = 0.18;
        this.delayedHits.push({ ownerIdx: idx, timer: 0.12, kind: 'gemini_grab' });
      } else if (key === 'O') {
        f.buffTimer = 4.2;
        f.shieldTimer = 3.2;
        this.spawnEffect('ring', f.x, f.y - 46, { color: '#f472b6', accent: '#a78bfa', radius: 90, life: 0.5 });
        this.spawnText(f.x, f.y - 112, '超雄启动喵!', '#f472b6', 24, 1.0);
      }
    } else if (f.charId === 'chatgpt') {
      if (key === 'U') {
        this.spawnEffect('shield_wave', f.x + f.facing * 26, f.y - 48, { color: '#10b981', accent: '#f8fafc', radius: 92, life: 0.35 });
        for (const p of this.projectiles) {
          if (p.ownerIdx !== idx && Math.hypot(p.x - f.x, p.y - (f.y - 48)) < 150) {
            p.ownerIdx = idx;
            p.vx = -p.vx * 1.25;
            p.color = '#10b981';
            this.spawnText(p.x, p.y - 18, '已拒绝!', '#10b981', 18, 0.55);
          }
        }
        if (Math.abs(opp.x - f.x) < 150 && Math.abs(opp.y - f.y) < 100) {
          this.applyDamage(opp, f, 64, f.facing * 420, -160, { stun: 0.28, shake: 8, label: '已拒绝 64', color: '#10b981' });
        }
      } else if (key === 'I') {
        this.spawnEffect('beam', f.x + f.facing * 320, f.y - 48, { color: '#10b981', accent: '#d1fae5', w: 620, h: 42, facing: f.facing, life: 0.35 });
        const beamBox = {
          x: f.facing > 0 ? f.x + 12 : f.x - 632,
          y: f.y - 80,
          w: 620,
          h: 64,
        };
        const oppBox = { x: opp.x - 28, y: opp.y - FIGHTER_HEIGHT, w: 56, h: FIGHTER_HEIGHT };
        if (rectsOverlap(beamBox, oppBox)) {
          this.applyDamage(opp, f, 108, f.facing * 320, -120, { stun: 0.34, hitstop: 0.06, shake: 12, color: '#34d399' });
        }
      } else if (key === 'O') {
        this.delayedHits.push({ ownerIdx: idx, timer: 0.2, kind: 'chatgpt_overload' });
      }
    } else if (f.charId === 'gojo') {
      if (key === 'U') {
        this.spawnProjectile({
          ownerIdx: idx,
          kind: 'blue_orb',
          x: f.x + f.facing * 60,
          y: f.y - 54,
          vx: f.facing * 420,
          vy: 0,
          w: 44,
          h: 44,
          dmg: 22,
          color: '#3b82f6',
          accent: '#bae6fd',
          pull: true,
          pierce: true,
          life: 1.8,
        });
      } else if (key === 'I') {
        this.spawnProjectile({
          ownerIdx: idx,
          kind: 'red_blast',
          x: f.x + f.facing * 46,
          y: f.y - 54,
          vx: f.facing * 860,
          vy: 0,
          w: 42,
          h: 42,
          dmg: 96,
          knockX: 600,
          knockY: -240,
          knockdown: true,
          color: '#ef4444',
          accent: '#fecaca',
          life: 1.4,
        });
      } else if (key === 'O') {
        this.pushBanner('虚式·茈', '「苍」与「赫」——融合，假想质量生成。', '#c084fc', 'gojo', 1.25, false);
        this.delayedHits.push({ ownerIdx: idx, timer: 0.22, kind: 'gojo_purple' });
      }
    } else if (f.charId === 'sukuna') {
      if (key === 'U') {
        for (let i = 0; i < 2; i++) {
          this.spawnProjectile({
            ownerIdx: idx,
            kind: 'slash_wave',
            x: f.x + f.facing * 36,
            y: f.y - 52 + (i === 0 ? -12 : 12),
            vx: f.facing * (780 + i * 65),
            vy: 0,
            w: 44,
            h: 36,
            dmg: 40,
            color: '#ef4444',
            accent: '#fee2e2',
            delay: i * 0.12,
            life: 1.5,
          });
        }
      } else if (key === 'I') {
        this.pushBanner('十种影法术·兔脱', '「加油，加油。」', '#94a3b8', 'sukuna', 0.95, false);
        f.invulnTimer = 0.42;
        f.vx = -f.facing * 420;
        for (let i = 0; i < 5; i++) {
          this.spawnProjectile({
            ownerIdx: idx,
            kind: 'rabbit',
            x: f.x + f.facing * 20,
            y: GROUND_Y - 26 - (i % 3) * 26,
            vx: f.facing * (460 + i * 52),
            vy: -120 - (i % 2) * 80,
            w: 36,
            h: 30,
            dmg: 20,
            color: '#f8fafc',
            accent: '#cbd5e1',
            delay: i * 0.08,
            life: 1.9,
          });
        }
      } else if (key === 'O') {
        this.delayedHits.push({ ownerIdx: idx, timer: 0.2, kind: 'sukuna_fuga' });
      }
    } else if (f.charId === 'yuji') {
      if (key === 'U') {
        f.vx = f.facing * 280;
        this.spawnEffect('slash', f.x + f.facing * 56, f.y - 46, { color: '#60a5fa', accent: '#ffffff', facing: f.facing, radius: 54, life: 0.22 });
        if (Math.abs(opp.x - f.x) < 115 && Math.abs(opp.y - f.y) < 95) {
          this.applyDamage(opp, f, 48, f.facing * 140, -60, { stun: 0.26, shake: 7, label: '径庭拳 48', color: '#93c5fd' });
          this.delayedHits.push({ ownerIdx: idx, timer: 0.35, kind: 'divergent_second', x: opp.x, y: opp.y - 46 });
        }
      } else if (key === 'I') {
        f.vx = f.facing * 820;
        f.invulnTimer = 0.2;
        this.delayedHits.push({ ownerIdx: idx, timer: 0.11, kind: 'black_flash' });
      } else if (key === 'O') {
        this.delayedHits.push({ ownerIdx: idx, timer: 0.18, kind: 'yuji_scissor' });
      }
    }
  }

  triggerWhaleSlamImpact(f) {
    const opp = this.fighters[1 - f.idx];
    this.screenShake = Math.max(this.screenShake, 16);
    this.spawnEffect('shockwave', f.x, GROUND_Y - 8, { color: '#38bdf8', accent: '#bae6fd', radius: 170, life: 0.42 });
    this.spawnText(f.x, f.y - 98, '一吨鲸压!', '#38bdf8', 24, 0.75);
    this.pushEvent('big_blast', {});
    if (Math.abs(opp.x - f.x) < 195 && Math.abs(opp.y - GROUND_Y) < 95) {
      const dir = opp.x >= f.x ? 1 : -1;
      this.applyDamage(opp, f, 106, dir * 320, -400, { stun: 0.38, hitstop: 0.08, shake: 16, knockdown: true, label: '压扁 106!', color: '#7dd3fc' });
    }
  }

  castDomain(idx) {
    const f = this.fighters[idx];
    const ch = getCharacter(f.charId);

    f.energy = Math.max(0, f.energy - DOMAIN_COST);
    f.cds.L = ch.skills.L.cd;
    f.state = 'cast';
    f.stateTimer = 0.5;
    f.invulnTimer = 0.6;
    f.exprOverride = 'domain';
    f.exprTimer = 2.0;

    if (this.domain && this.domain.ownerIdx !== idx && this.domain.maxTimer - this.domain.timer <= DOMAIN_CLASH_WINDOW) {
      const oldOwner = this.fighters[this.domain.ownerIdx];
      this.clash = {
        timer: DOMAIN_CLASH_DURATION,
        maxTimer: DOMAIN_CLASH_DURATION,
        p1CharId: this.fighters[0].charId,
        p2CharId: this.fighters[1].charId,
        p1Power: idx === 0 ? 50 + f.energy * 6 : 50 + oldOwner.energy * 6,
        p2Power: idx === 1 ? 50 + f.energy * 6 : 50 + oldOwner.energy * 6,
        p1Mashes: 0,
        p2Mashes: 0,
        challengerIdx: idx,
      };
      this.domain = null;
      this.screenShake = 20;
      this.pushBanner('领域对撞！', '疯狂连按普攻键（J）夺取领域主导权！', '#fde047', ch.id, DOMAIN_CLASH_DURATION, true);
      this.pushEvent('domain_clash', {});
      return;
    }

    this.activateDomain(idx);
  }

  activateDomain(idx) {
    const f = this.fighters[idx];
    const ch = getCharacter(f.charId);
    f.exprOverride = 'domain';
    f.exprTimer = 2.2;
    this.domain = {
      ownerIdx: idx,
      charId: ch.id,
      color: ch.color,
      accent: ch.accent,
      title: ch.quotes.domainTitle,
      sub: ch.quotes.domainSub,
      timer: DOMAIN_DURATION,
      maxTimer: DOMAIN_DURATION,
      tickTimer: 0.45,
      ticksDone: 0,
    };
    this.screenShake = 22;
    this.hitstop = 0.14;
    this.pushBanner(ch.quotes.domainTitle, ch.quotes.domainSub, ch.color, ch.id, 1.9, true);
    this.pushEvent('domain_open', { charId: ch.id });
  }

  updateDomainClash(dt) {
    const c = this.clash;
    if (this.justPressed(0, 'attack')) {
      c.p1Mashes += 1;
      c.p1Power += 12;
      this.screenShake = Math.max(this.screenShake, 8);
    }
    if (this.justPressed(1, 'attack')) {
      c.p2Mashes += 1;
      c.p2Power += 12;
      this.screenShake = Math.max(this.screenShake, 8);
    }
    if ((this.mode === 'ai' || this.mode === 'boss') && Math.random() < (this.aiDifficulty === 'hard' || this.mode === 'boss' ? 0.14 : 0.08)) {
      c.p2Mashes += 1;
      c.p2Power += 12;
    }

    c.timer -= dt;
    if (c.timer <= 0) {
      const winnerIdx = c.p1Power >= c.p2Power ? 0 : 1;
      const loserIdx = 1 - winnerIdx;
      const winner = this.fighters[winnerIdx];
      const loser = this.fighters[loserIdx];
      this.clash = null;
      this.applyDamage(loser, winner, 120, (loser.x >= winner.x ? 1 : -1) * 420, -240, {
        stun: 0.65,
        knockdown: true,
        shake: 20,
        label: '领域崩解! 120',
        color: '#fde047',
      });
      this.activateDomain(winnerIdx);
    }
  }

  updateDomain(dt) {
    const d = this.domain;
    const owner = this.fighters[d.ownerIdx];
    const opp = this.fighters[1 - d.ownerIdx];
    d.timer -= dt;
    d.tickTimer -= dt;

    if (d.charId === 'deepseek') {
      opp.slowTimer = Math.max(opp.slowTimer, 0.35);
    } else if (d.charId === 'gojo') {
      if (opp.stunTimer < 0.2 && d.timer > 1.8) {
        opp.stunTimer = 0.2;
      }
    }

    if (d.tickTimer <= 0) {
      d.ticksDone += 1;
      if (d.charId === 'deepseek') {
        d.tickTimer = 0.72;
        this.applyDamage(opp, owner, 32, 0, -40, { label: '请稍后再试 32', color: '#38bdf8', ignoreBlock: true });
      } else if (d.charId === 'gemini') {
        d.tickTimer = 0.58;
        const palette = ['#4285f4', '#ea4335', '#fbbc05', '#34a853'];
        this.spawnProjectile({
          ownerIdx: d.ownerIdx,
          kind: 'prism_star',
          x: opp.x + (Math.random() - 0.5) * 140,
          y: 40,
          vx: (Math.random() - 0.5) * 80,
          vy: 760,
          w: 28,
          h: 28,
          dmg: 36,
          color: palette[d.ticksDone % 4],
          accent: '#f5d0fe',
          life: 1.5,
        });
      } else if (d.charId === 'chatgpt') {
        d.tickTimer = 0.8;
        this.spawnEffect('pillar', opp.x, GROUND_Y, { color: '#10b981', accent: '#ffffff', w: 92, h: ARENA_HEIGHT, life: 0.42 });
        this.applyDamage(opp, owner, 44, 0, -80, { label: 'Token扣除 44', color: '#34d399', ignoreBlock: true });
      } else if (d.charId === 'gojo') {
        d.tickTimer = 0.75;
        this.applyDamage(opp, owner, 36, 0, 0, { label: '停滞 36', color: '#93c5fd', ignoreBlock: true });
      } else if (d.charId === 'sukuna') {
        d.tickTimer = 0.5;
        this.spawnEffect('slash', opp.x + (Math.random() - 0.5) * 60, opp.y - 45 + (Math.random() - 0.5) * 40, {
          color: '#ef4444',
          accent: '#fecaca',
          facing: Math.random() > 0.5 ? 1 : -1,
          radius: 75,
          life: 0.2,
        });
        this.applyDamage(opp, owner, 28, 0, 0, { label: '解! 28', color: '#f87171', ignoreBlock: true });
      } else if (d.charId === 'yuji') {
        if (d.ticksDone <= 3) {
          d.tickTimer = 1.1;
          this.spawnEffect('black_flash', opp.x, opp.y - 48, { color: '#ef4444', accent: '#000000', radius: 130, life: 0.36 });
          this.applyDamage(opp, owner, 74, owner.facing * 260, -180, {
            stun: 0.35,
            hitstop: 0.08,
            shake: 18,
            label: '黑闪! 74',
            color: '#fde047',
            ignoreBlock: true,
          });
          this.pushEvent('black_flash', {});
        } else {
          d.tickTimer = 1.5;
        }
      }
    }

    if (d.timer <= 0) {
      this.domain = null;
    }
  }

  spawnProjectile(opts) {
    this.projectiles.push({
      id: this.seqId++,
      ownerIdx: opts.ownerIdx,
      kind: opts.kind,
      x: opts.x,
      y: opts.y,
      vx: opts.vx,
      vy: opts.vy || 0,
      w: opts.w || 28,
      h: opts.h || 28,
      dmg: opts.dmg || 30,
      color: opts.color || '#ffffff',
      accent: opts.accent || '#a78bfa',
      delay: opts.delay || 0,
      life: opts.life || 1.5,
      pierce: !!opts.pierce,
      pull: !!opts.pull,
      homing: !!opts.homing,
      knockdown: !!opts.knockdown,
      explodeRadius: opts.explodeRadius || 0,
      knockX: opts.knockX || 200,
      knockY: opts.knockY || -90,
      hitCd: 0,
    });
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.delay > 0) {
        p.delay -= dt;
        continue;
      }

      const opp = this.fighters[1 - p.ownerIdx];
      const owner = this.fighters[p.ownerIdx];

      if (p.homing) {
        const tx = opp.x;
        const ty = opp.y - 48;
        const ang = Math.atan2(ty - p.y, tx - p.x);
        const spd = 480;
        p.vx += (Math.cos(ang) * spd - p.vx) * dt * 4.5;
        p.vy += (Math.sin(ang) * spd - p.vy) * dt * 4.5;
      }

      if (p.kind === 'rabbit') {
        p.vy += 420 * dt;
        if (p.y > GROUND_Y - 16) {
          p.y = GROUND_Y - 16;
          p.vy = -210;
        }
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.hitCd > 0) p.hitCd -= dt;

      const pBox = { x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h };
      const oppBox = { x: opp.x - FIGHTER_WIDTH / 2, y: opp.y - FIGHTER_HEIGHT, w: FIGHTER_WIDTH, h: FIGHTER_HEIGHT };

      if (p.pull && Math.hypot(opp.x - p.x, opp.y - 45 - p.y) < 180) {
        opp.x += (p.x - opp.x) * dt * 4.0;
      }

      if (p.hitCd <= 0 && rectsOverlap(pBox, oppBox)) {
        const dir = p.vx >= 0 ? 1 : -1;
        if (p.explodeRadius > 0) {
          this.spawnEffect('explosion', p.x, p.y, { color: p.color, accent: p.accent, radius: p.explodeRadius, life: 0.45 });
          this.screenShake = Math.max(this.screenShake, 20);
          this.pushEvent('big_blast', {});
        }
        this.applyDamage(opp, owner, p.dmg, dir * p.knockX, p.knockY, {
          stun: p.explodeRadius > 0 ? 0.42 : 0.16,
          hitstop: p.explodeRadius > 0 ? 0.08 : 0.02,
          shake: p.explodeRadius > 0 ? 18 : 5,
          knockdown: p.knockdown || p.explodeRadius > 0,
          color: p.color,
        });
        if (p.pierce) {
          p.hitCd = 0.28;
        } else {
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      if (p.life <= 0 || p.x < -120 || p.x > ARENA_WIDTH + 120 || p.y > ARENA_HEIGHT + 120) {
        this.projectiles.splice(i, 1);
      }
    }

    // 弹幕对波抵消（Projectile Clash）
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const a = this.projectiles[i];
      if (!a || a.delay > 0) continue;
      for (let j = i - 1; j >= 0; j--) {
        const b = this.projectiles[j];
        if (!b || b.delay > 0 || a.ownerIdx === b.ownerIdx) continue;
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < (a.w + b.w) * 0.55) {
          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5;
          this.spawnEffect('explosion', mx, my, { color: '#fde047', accent: '#ffffff', radius: 60, life: 0.28 });
          this.spawnText(mx, my - 26, '对波!', '#fde047', 22, 0.6);
          this.pushEvent('hit_light', { heavy: true });
          const diff = a.dmg - b.dmg;
          if (Math.abs(diff) <= 28) {
            this.projectiles.splice(i, 1);
            this.projectiles.splice(j, 1);
            break;
          } else if (diff > 0) {
            a.dmg = Math.max(8, Math.round(a.dmg * 0.7));
            this.projectiles.splice(j, 1);
          } else {
            b.dmg = Math.max(8, Math.round(b.dmg * 0.7));
            this.projectiles.splice(i, 1);
            break;
          }
        }
      }
    }
  }

  updateDelayedHits(dt) {
    for (let i = this.delayedHits.length - 1; i >= 0; i--) {
      const dh = this.delayedHits[i];
      dh.timer -= dt;
      if (dh.timer > 0) continue;

      const owner = this.fighters[dh.ownerIdx];
      const opp = this.fighters[1 - dh.ownerIdx];

      if (dh.kind === 'divergent_second') {
        this.spawnEffect('shockwave', opp.x, opp.y - 46, { color: '#38bdf8', accent: '#ffffff', radius: 95, life: 0.3 });
        this.applyDamage(opp, owner, 52, owner.facing * 240, -180, {
          stun: 0.26,
          hitstop: 0.05,
          shake: 10,
          label: '二段爆破 52!',
          color: '#60a5fa',
        });
      } else if (dh.kind === 'black_flash') {
        if (Math.abs(opp.x - owner.x) < 125 && Math.abs(opp.y - owner.y) < 100) {
          this.spawnEffect('black_flash', opp.x, opp.y - 48, { color: '#ef4444', accent: '#000000', radius: 135, life: 0.38 });
          this.applyDamage(opp, owner, 126, owner.facing * 440, -240, {
            stun: 0.4,
            knockdown: true,
            hitstop: 0.11,
            shake: 20,
            label: '黑闪!! 126',
            color: '#fde047',
          });
          this.pushEvent('black_flash', {});
        }
      } else if (dh.kind === 'gemini_grab') {
        if (Math.abs(opp.x - owner.x) < 115 && Math.abs(opp.y - owner.y) < 100) {
          const stolen = Math.min(1.5, opp.energy);
          opp.energy -= stolen;
          owner.energy = clamp(owner.energy + stolen, 0, owner.maxEnergy);
          this.spawnEffect('ring', opp.x, opp.y - 48, { color: '#a78bfa', accent: '#f472b6', radius: 75, life: 0.3 });
          this.applyDamage(opp, owner, 78, owner.facing * 280, -220, {
            stun: 0.34,
            knockdown: true,
            hitstop: 0.06,
            shake: 10,
            label: `吞噬 78 +${stolen.toFixed(1)}E`,
            color: '#c084fc',
          });
        }
      } else if (dh.kind === 'chatgpt_overload') {
        this.spawnEffect('afterimage', owner.x, owner.y - 45, { color: '#e2e8f0', facing: owner.facing, life: 0.3 });
        owner.x = clamp(opp.x - opp.facing * 72, 60, ARENA_WIDTH - 60);
        owner.y = opp.y;
        owner.facing = opp.x >= owner.x ? 1 : -1;
        owner.invulnTimer = 0.25;
        this.spawnEffect('slash', opp.x, opp.y - 48, { color: '#10b981', accent: '#ffffff', facing: owner.facing, radius: 74, life: 0.28 });
        this.applyDamage(opp, owner, 128, owner.facing * 260, -240, { stun: 0.34, knockdown: true, hitstop: 0.08, shake: 13, label: '过载 128!', color: '#10b981' });
      } else if (dh.kind === 'gojo_purple') {
        this.screenShake = Math.max(this.screenShake, 22);
        this.spawnEffect('purple_beam', owner.x + owner.facing * 540, owner.y - 52, { color: '#a855f7', accent: '#f5d0fe', w: 1120, h: 118, facing: owner.facing, life: 0.55 });
        const beamBox = {
          x: owner.facing > 0 ? owner.x + 10 : owner.x - 1130,
          y: owner.y - 115,
          w: 1120,
          h: 120,
        };
        const oppBox = { x: opp.x - 28, y: opp.y - FIGHTER_HEIGHT, w: 56, h: FIGHTER_HEIGHT };
        if (rectsOverlap(beamBox, oppBox)) {
          this.applyDamage(opp, owner, 188, owner.facing * 520, -280, { stun: 0.45, knockdown: true, hitstop: 0.12, shake: 24, label: '茈! 188', color: '#e879f9' });
        }
        this.pushEvent('big_blast', {});
      } else if (dh.kind === 'sukuna_fuga') {
        this.spawnProjectile({
          ownerIdx: dh.ownerIdx,
          kind: 'fire_arrow',
          x: owner.x + owner.facing * 40,
          y: owner.y - 58,
          vx: owner.facing * 920,
          vy: 20,
          w: 58,
          h: 26,
          dmg: 148,
          explodeRadius: 130,
          knockdown: true,
          color: '#f97316',
          accent: '#fef08a',
          life: 1.5,
        });
        this.pushEvent('big_blast', {});
      } else if (dh.kind === 'yuji_scissor') {
        this.spawnProjectile({
          ownerIdx: dh.ownerIdx,
          kind: 'scissor_wave',
          x: owner.x + owner.facing * 42,
          y: GROUND_Y - 26,
          vx: owner.facing * 720,
          vy: 0,
          w: 56,
          h: 44,
          dmg: 112,
          knockX: 300,
          knockY: -360,
          knockdown: true,
          color: '#f43f5e',
          accent: '#0f172a',
          pierce: true,
          life: 1.4,
        });
      }

      this.delayedHits.splice(i, 1);
    }
  }

  applyDamage(target, attacker, amount, knockX = 0, knockY = 0, opts = {}) {
    if (target.invulnTimer > 0 && !opts.ignoreBlock) {
      this.spawnText(target.x, target.y - 98, 'MISS', '#94a3b8', 20, 0.5);
      return;
    }

    let finalDmg = amount;
    let isCounter = false;

    // 破招暴击 (COUNTER!)：命中正处于攻击/施法前摇或后摇的对手
    if (!target.blocking && !opts.ignoreBlock && (target.state === 'cast' || target.state === 'attack')) {
      isCounter = true;
      finalDmg = Math.round(finalDmg * 1.35);
      this.hitstop = Math.max(this.hitstop, 0.09);
      this.screenShake = Math.max(this.screenShake, 16);
      this.pushEvent('counter_hit', {});
    }

    // 格挡推开 (Pushblock) + 格挡耐久与破防 (Guard Break)
    if (target.blocking && !opts.ignoreBlock) {
      const guardDmg = Math.max(22, Math.round(amount * 0.42));
      target.guardHp -= guardDmg;
      finalDmg = Math.max(4, Math.round(amount * 0.35));
      if (target.guardHp <= 0) {
        target.blocking = false;
        target.guardHp = target.maxGuardHp;
        target.stunTimer = 1.1;
        target.exprOverride = 'hit';
        target.exprTimer = 1.0;
        this.spawnText(target.x, target.y - 114, '破防!!', '#ef4444', 32, 0.95);
        this.spawnEffect('ring', target.x, target.y - 48, { color: '#ef4444', accent: '#fde047', radius: 115, life: 0.38 });
        this.screenShake = Math.max(this.screenShake, 18);
        this.pushEvent('guard_break', {});
      } else {
        this.spawnText(target.x, target.y - 104, `格挡弹开! ${finalDmg}`, '#7dd3fc', 19, 0.6);
        this.spawnEffect('shield_wave', target.x + target.facing * 24, target.y - 48, { color: '#38bdf8', accent: '#ffffff', radius: 72, life: 0.25 });
        if (Math.abs(attacker.x - target.x) < 155) {
          const pushDir = attacker.x >= target.x ? 1 : -1;
          attacker.vx = pushDir * 300;
        }
        knockX *= 0.25;
        knockY = 0;
      }
    } else if (target.shieldTimer > 0) {
      finalDmg = Math.max(6, Math.round(amount * 0.55));
    }

    target.hp = Math.max(0, target.hp - finalDmg);
    target.hitFlash = 0.16;
    target.lastAttackerIdx = attacker.idx;

    if (!target.blocking && !opts.ignoreBlock) {
      target.comboTaken += 1;
      target.comboTakenReset = 0.5;
      target.exprOverride = 'hit';
      target.exprTimer = 0.35;
    }

    const forceKnockdown = !target.blocking && (opts.knockdown || target.comboTaken >= MAX_COMBO_BEFORE_KNOCKDOWN);

    if (!target.superArmorTimer || target.superArmorTimer <= 0) {
      target.vx = knockX;
      if (knockY < 0) {
        target.vy = knockY;
        target.grounded = false;
      }
      if (forceKnockdown) {
        target.knockdownTimer = 0.4;
        target.stunTimer = 0;
        target.comboTaken = 0;
        target.invulnTimer = Math.max(target.invulnTimer, 0.42);
      } else if (opts.stun && !target.blocking) {
        target.stunTimer = Math.max(target.stunTimer, opts.stun);
      }
    }

    if (opts.energyGain) {
      attacker.energy = clamp(attacker.energy + opts.energyGain, 0, attacker.maxEnergy);
    }
    target.energy = clamp(target.energy + finalDmg * 0.012, 0, target.maxEnergy);

    if (opts.hitstop) this.hitstop = Math.max(this.hitstop, opts.hitstop);
    if (opts.shake) this.screenShake = Math.max(this.screenShake, opts.shake);

    if (!target.blocking || opts.ignoreBlock) {
      const dmgText = isCounter ? `COUNTER! ${finalDmg}` : opts.label || `${finalDmg}`;
      this.spawnText(
        target.x + (Math.random() - 0.5) * 28,
        target.y - 88 - Math.random() * 18,
        dmgText,
        isCounter ? '#fde047' : opts.color || '#ffffff',
        isCounter || finalDmg >= 90 ? 32 : 24,
        isCounter ? 0.95 : 0.75
      );
    }
  }

  updateAI(dt) {
    const ai = this.fighters[1];
    const p1 = this.fighters[0];
    const isBoss = this.mode === 'boss';
    const hard = this.aiDifficulty === 'hard' || isBoss;

    const inp = this.inputs[1];
    inp.up = false;
    inp.attack = false;
    inp.dash = false;
    inp.skillU = false;
    inp.skillI = false;
    inp.skillO = false;
    inp.domain = false;

    this.aiState.decisionCd -= dt;
    const dx = p1.x - ai.x;
    const dist = Math.abs(dx);
    const toward = dx >= 0 ? 1 : -1;

    if (this.aiState.decisionCd <= 0) {
      this.aiState.decisionCd = hard ? 0.18 : 0.3;
      const r = Math.random();
      if (dist > 260) this.aiState.moveDir = toward;
      else if (dist < 90 && r < 0.3) this.aiState.moveDir = -toward;
      else this.aiState.moveDir = r < 0.6 ? toward : 0;
      this.aiState.block = dist < 130 && p1.state === 'attack' && Math.random() < (hard ? 0.32 : 0.15);
    }

    inp.left = this.aiState.moveDir < 0;
    inp.right = this.aiState.moveDir > 0;
    inp.down = this.aiState.block;

    if (ai.energy >= DOMAIN_COST && ai.cds.L <= 0 && !this.domain && Math.random() < (isBoss ? 0.018 : hard ? 0.012 : 0.005)) {
      inp.domain = true;
      return;
    }

    if (Math.random() < (isBoss ? 0.028 : hard ? 0.02 : 0.011)) {
      if (dist > 180 && ai.cds.U <= 0 && ai.energy >= 1) inp.skillU = true;
      else if (ai.cds.I <= 0 && ai.energy >= 2) inp.skillI = true;
      else if (ai.cds.O <= 0 && ai.energy >= 3) inp.skillO = true;
    }

    if (dist < 95 && ai.cds.J <= 0 && Math.random() < (hard ? 0.18 : 0.11)) {
      inp.attack = true;
    }

    if (ai.grounded && Math.random() < 0.011) inp.up = true;
    if (dist > 240 && ai.dashCd <= 0 && Math.random() < (hard ? 0.02 : 0.01)) inp.dash = true;
  }

  resolveRoundByKO() {
    const p1Dead = this.fighters[0].hp <= 0;
    const p2Dead = this.fighters[1].hp <= 0;
    let roundWinner = 0;
    if (p1Dead && !p2Dead) roundWinner = 1;
    else if (!p1Dead && p2Dead) roundWinner = 0;
    else roundWinner = this.fighters[0].hp >= this.fighters[1].hp ? 0 : 1;

    this.finishRound(roundWinner, 'K.O.!');
  }

  resolveRoundByTime() {
    const roundWinner = this.fighters[0].hp >= this.fighters[1].hp ? 0 : 1;
    this.finishRound(roundWinner, '时间到！');
  }

  finishRound(roundWinner, reason) {
    this.scores[roundWinner] += 1;
    this.winnerIdx = roundWinner;
    this.phase = 'round_end';
    this.phaseTimer = 2.0;
    this.domain = null;
    this.clash = null;
    const winner = this.fighters[roundWinner];
    const ch = getCharacter(winner.charId);
    this.pushBanner(reason, `${winner.name} 拿下本回合！`, ch.color, ch.id, 1.9, false);
    this.pushEvent('ko', { winnerIdx: roundWinner });
  }

  getSnapshot() {
    return {
      mode: this.mode,
      phase: this.phase,
      round: this.round,
      roundTimer: Math.ceil(this.roundTimer),
      scores: this.scores,
      winnerIdx: this.winnerIdx,
      screenShake: Math.round(this.screenShake * 10) / 10,
      banner: this.banner ? { ...this.banner } : null,
      domain: this.domain ? { ...this.domain } : null,
      clash: this.clash ? { ...this.clash } : null,
      fighters: this.fighters.map((f) => {
        let expression = f.exprOverride || 'idle';
        if (f.knockdownTimer > 0 || f.stunTimer > 0) expression = 'hit';
        return {
          idx: f.idx,
          charId: f.charId,
          name: f.name,
          isBoss: f.isBoss,
          x: Math.round(f.x),
          y: Math.round(f.y),
          vx: Math.round(f.vx),
          vy: Math.round(f.vy),
          facing: f.facing,
          hp: Math.round(f.hp),
          maxHp: f.maxHp,
          guardHp: Math.round(f.guardHp),
          maxGuardHp: f.maxGuardHp,
          energy: Math.round(f.energy * 10) / 10,
          maxEnergy: f.maxEnergy,
          domainReady: f.energy >= DOMAIN_COST && f.cds.L <= 0,
          grounded: f.grounded,
          state: f.state,
          expression,
          knockdown: f.knockdownTimer > 0,
          comboTaken: f.comboTaken,
          comboStep: f.comboStep,
          invuln: f.invulnTimer > 0,
          stunned: f.stunTimer > 0,
          slowed: f.slowTimer > 0,
          buffed: f.buffTimer > 0,
          shielded: f.shieldTimer > 0,
          blocking: f.blocking,
          hitFlash: f.hitFlash > 0,
          animTime: Math.round(f.animTime * 100) / 100,
          cds: {
            U: Math.round(f.cds.U * 10) / 10,
            I: Math.round(f.cds.I * 10) / 10,
            O: Math.round(f.cds.O * 10) / 10,
            L: Math.round(f.cds.L * 10) / 10,
          },
        };
      }),
      projectiles: this.projectiles
        .filter((p) => p.delay <= 0)
        .map((p) => ({
          id: p.id,
          ownerIdx: p.ownerIdx,
          kind: p.kind,
          x: Math.round(p.x),
          y: Math.round(p.y),
          vx: Math.round(p.vx),
          vy: Math.round(p.vy),
          w: p.w,
          h: p.h,
          color: p.color,
          accent: p.accent,
        })),
      effects: this.effects.map((e) => ({
        id: e.id,
        type: e.type,
        x: Math.round(e.x),
        y: Math.round(e.y),
        color: e.color,
        accent: e.accent,
        radius: e.radius,
        facing: e.facing,
        w: e.w,
        h: e.h,
        progress: Math.round((1 - e.life / e.maxLife) * 100) / 100,
      })),
      floatingTexts: this.floatingTexts.map((t) => ({
        id: t.id,
        x: Math.round(t.x),
        y: Math.round(t.y),
        text: t.text,
        color: t.color,
        size: t.size,
        alpha: Math.round(clamp(t.life / t.maxLife, 0, 1) * 100) / 100,
      })),
      events: this.drainEvents(),
    };
  }
}

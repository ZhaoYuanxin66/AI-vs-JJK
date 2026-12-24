// PC 键盘输入与自定义键位（localStorage 持久化）
const STORAGE_KEY = 'ai_vs_sukuna_keybinds_v1';

export const DEFAULT_KEYBINDS = {
  left: 'KeyA',
  right: 'KeyD',
  up: 'KeyW',
  down: 'KeyS',
  attack: 'KeyJ',
  dash: 'KeyK',
  skillU: 'KeyU',
  skillI: 'KeyI',
  skillO: 'KeyO',
  domain: 'KeyL',
};

export const KEY_LABELS = {
  left: '左移',
  right: '右移',
  up: '跳跃（二段跳）',
  down: '防御 / 速降',
  attack: '普攻（连段）',
  dash: '冲刺闪避',
  skillU: '技能 1',
  skillI: '技能 2',
  skillO: '技能 3',
  domain: '领域展开',
};

export function formatKeyCode(code) {
  if (!code) return '?';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map = {
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
    Space: '空格',
    ShiftLeft: 'Shift',
    ShiftRight: 'RShift',
  };
  return map[code] || code;
}

export class InputManager {
  constructor() {
    this.keybinds = this.loadKeybinds();
    this.pressedCodes = new Set();
    this.onChange = null;
    this.listening = true;

    window.addEventListener('keydown', (e) => {
      if (!this.listening) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!this.pressedCodes.has(e.code)) {
        this.pressedCodes.add(e.code);
        this.emit();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (this.pressedCodes.delete(e.code)) {
        this.emit();
      }
    });

    const clearAll = () => {
      if (this.pressedCodes.size > 0) {
        this.pressedCodes.clear();
        this.emit();
      }
    };

    window.addEventListener('blur', clearAll);
    window.addEventListener('compositionstart', clearAll);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearAll();
    });
  }

  loadKeybinds() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return { ...DEFAULT_KEYBINDS, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return { ...DEFAULT_KEYBINDS };
  }

  saveKeybinds(next) {
    this.keybinds = { ...DEFAULT_KEYBINDS, ...next };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.keybinds));
    } catch {
      // ignore
    }
  }

  resetKeybinds() {
    this.saveKeybinds(DEFAULT_KEYBINDS);
  }

  getState() {
    const out = {};
    for (const action of Object.keys(this.keybinds)) {
      out[action] = this.pressedCodes.has(this.keybinds[action]);
    }
    return out;
  }

  emit() {
    if (this.onChange) this.onChange(this.getState());
  }
}

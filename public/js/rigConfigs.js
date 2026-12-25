// 6 位角色骨骼配置（调试台 /rig-lab.html 与正式局内 renderer.js 1:1 共用）
// 坐标系：角色根节点 (0, 0) 为双脚之间的地面接触点，Y 轴向上为负，面朝右 (+X) 为基准。
// 部件尺寸由 h（像素高度）锁定 PNG 原始宽高比（可选 aspect 微调，默认 1）。
// 部件枢轴 (ax, ay) 为贴图自身 [0..1] 归一化坐标。
// armStyle: 'apose'（正面对称外展 / \，配合 armLayer: 'behindBody' 藏于肩口后方）| 'bent'（3/4 曲肘侧前）

export const RIG_CHAR_IDS = ['deepseek', 'gemini', 'chatgpt', 'gojo', 'sukuna', 'yuji'];
export const RIG_PART_NAMES = ['head_idle', 'head_hit', 'body', 'arm', 'leg', 'tail'];

export const RIG_META = {
  deepseek: {
    name: '大肥鱼',
    fullName: 'DeepSeek 娘·大肥鱼',
    color: '#38bdf8',
    portrait: '/assets/portraits/deepseek.png',
    refSheet: '/refs/deepseek-parts.jpeg',
  },
  gemini: {
    name: '哈基米',
    fullName: 'Gemini 娘·哈基米',
    color: '#a78bfa',
    portrait: '/assets/portraits/gemini.jpeg',
    refSheet: '/refs/Gemini_parts.jpeg',
  },
  chatgpt: {
    name: '白龙前辈',
    fullName: 'ChatGPT 娘·白龙前辈',
    color: '#10b981',
    portrait: '/assets/portraits/chatgpt.png',
    refSheet: '/refs/Gpt_parts.jpeg',
  },
  gojo: {
    name: '五条悟',
    fullName: '五条悟（现代最强）',
    color: '#60a5fa',
    portrait: '/assets/portraits/gojo.jpeg',
    refSheet: '/refs/gojo_parts.jpeg',
  },
  sukuna: {
    name: '两面宿傩',
    fullName: '两面宿傩（十影）',
    color: '#ef4444',
    portrait: '/assets/portraits/sukuna.png',
    refSheet: '/refs/sukuna_parts.jpeg',
  },
  yuji: {
    name: '虎杖悠仁',
    fullName: '虎杖悠仁',
    color: '#f43f5e',
    portrait: '/assets/portraits/yuji.jpeg',
    refSheet: '/refs/yuji_parts.jpeg',
  },
};

export const RIG_CONFIGS = {
  "deepseek": {
    "armStyle": "deepseek_maid",
    "armLayer": "frontWithCollarCap",
    "collarCapRatio": 0.25,
    "body": {
      "x": 0,
      "y": -22,
      "h": 48,
      "ax": 0.5,
      "ay": 0.88,
      "baseRot": 0,
      "aspect": 1
    },
    "head": {
      "x": 0,
      "y": -42,
      "h": 72,
      "ax": 0.5,
      "ay": 0.62,
      "baseRot": 0,
      "aspect": 1,
      "hasBackHair": true,
      "chinClipY": 0.6,
      "sideClipY": 0.82,
      "chinArchW": 0.42
    },
    "nearArm": {
      "x": -11.5,
      "y": -34.5,
      "h": 27,
      "ax": 0.19,
      "ay": 0.15,
      "baseRot": 0.1,
      "flipX": true,
      "aspect": 1
    },
    "farArm": {
      "x": 11,
      "y": -34.5,
      "h": 27,
      "ax": 0.19,
      "ay": 0.15,
      "baseRot": 0.1,
      "flipX": false,
      "aspect": 1
    },
    "nearLeg": {
      "x": -8,
      "y": -25,
      "h": 25,
      "ax": 0.45,
      "ay": 0.08,
      "baseRot": 0,
      "aspect": 1
    },
    "farLeg": {
      "x": 8,
      "y": -25,
      "h": 25,
      "ax": 0.45,
      "ay": 0.08,
      "baseRot": 0,
      "aspect": 1
    },
    "tail": {
      "mode": "tail",
      "x": -13,
      "y": 1,
      "h": 36,
      "ax": 0.18,
      "ay": 0.58,
      "baseRot": -0.14,
      "flipX": true,
      "followBody": true,
      "aspect": 1
    }
  },
  "gemini": {
    "armStyle": "gemini_cat",
    "armLayer": "split",
    "hoodCapRatio": 0.19,
    "body": {
      "x": 0,
      "y": -30.5,
      "h": 46,
      "ax": 0.5,
      "ay": 0.88,
      "baseRot": 0,
      "aspect": 0.98
    },
    "head": {
      "x": 0,
      "y": -38,
      "h": 56.5,
      "ax": 0.52,
      "ay": 0.62,
      "baseRot": 0,
      "aspect": 0.97,
      "hasBackHair": true,
      "chinClipY": 0.59,
      "sideClipY": 0.82,
      "chinArchW": 0.42
    },
    "nearArm": {
      "x": -10.5,
      "y": -27.5,
      "h": 27.5,
      "ax": 0.14,
      "ay": 0.18,
      "baseRot": 0.5,
      "flipX": true,
      "aspect": 1
    },
    "farArm": {
      "x": 8.8,
      "y": -27,
      "h": 25.5,
      "ax": 0.14,
      "ay": 0.18,
      "baseRot": 0.42,
      "flipX": false,
      "aspect": 1
    },
    "nearLeg": {
      "x": -6.8,
      "y": -29.5,
      "h": 31.5,
      "ax": 0.46,
      "ay": 0.06,
      "baseRot": 0,
      "aspect": 0.78
    },
    "farLeg": {
      "x": 6.8,
      "y": -29.5,
      "h": 31.5,
      "ax": 0.46,
      "ay": 0.06,
      "baseRot": 0,
      "aspect": 0.78
    },
    "tail": {
      "mode": "tail",
      "x": -10,
      "y": 4,
      "h": 38,
      "ax": 0.12,
      "ay": 0.68,
      "baseRot": -0.05,
      "flipX": true,
      "followBody": true,
      "aspect": 1
    }
  },
  "chatgpt": {
    "armStyle": "bent",
    "armLayer": "split",
    "body": {
      "x": 0,
      "y": -24,
      "h": 52,
      "ax": 0.5,
      "ay": 0.88,
      "baseRot": 0,
      "aspect": 1
    },
    "head": {
      "x": 0,
      "y": -46,
      "h": 74,
      "ax": 0.55,
      "ay": 0.6,
      "baseRot": 0,
      "aspect": 1,
      "hasBackHair": true,
      "chinClipY": 0.56,
      "sideClipY": 0.8,
      "chinArchW": 0.4
    },
    "nearArm": {
      "x": -9.5,
      "y": -35.5,
      "h": 28.5,
      "ax": 0.3,
      "ay": 0.18,
      "baseRot": -0.04,
      "flipX": false,
      "aspect": 1
    },
    "farArm": {
      "x": 4.5,
      "y": -36,
      "h": 27,
      "ax": 0.3,
      "ay": 0.18,
      "baseRot": -0.14,
      "flipX": false,
      "aspect": 1
    },
    "nearLeg": {
      "x": -7,
      "y": -22.5,
      "h": 29,
      "ax": 0.46,
      "ay": 0.08,
      "baseRot": 0,
      "aspect": 1
    },
    "farLeg": {
      "x": 7,
      "y": -23.5,
      "h": 29,
      "ax": 0.46,
      "ay": 0.08,
      "baseRot": 0,
      "aspect": 1
    },
    "tail": {
      "mode": "tail",
      "x": -10,
      "y": 8,
      "h": 30,
      "ax": 0.12,
      "ay": 0.45,
      "baseRot": -0.08,
      "flipX": true,
      "followBody": true,
      "aspect": 1
    }
  },
  "gojo": {
    "armStyle": "bent",
    "armLayer": "split",
    "body": {
      "x": 0,
      "y": -29,
      "h": 44,
      "ax": 0.5,
      "ay": 0.9,
      "baseRot": 0,
      "aspect": 1
    },
    "head": {
      "x": 0,
      "y": -39,
      "h": 55,
      "ax": 0.48,
      "ay": 0.92,
      "baseRot": 0,
      "aspect": 1,
      "hasBackHair": false,
      "chinClipY": 1,
      "sideClipY": 1,
      "chinArchW": 0.4
    },
    "nearArm": {
      "x": -11.5,
      "y": -26.5,
      "h": 27.5,
      "ax": 0.31,
      "ay": 0.18,
      "baseRot": -0.04,
      "flipX": false,
      "aspect": 1
    },
    "farArm": {
      "x": 6.5,
      "y": -30.5,
      "h": 26.5,
      "ax": 0.31,
      "ay": 0.18,
      "baseRot": -0.14,
      "flipX": false,
      "aspect": 1
    },
    "nearLeg": {
      "x": -8,
      "y": -31,
      "h": 32,
      "ax": 0.44,
      "ay": 0.06,
      "baseRot": 0,
      "aspect": 1
    },
    "farLeg": {
      "x": 8,
      "y": -31,
      "h": 32,
      "ax": 0.44,
      "ay": 0.06,
      "baseRot": 0,
      "aspect": 1
    },
    "tail": {
      "mode": "aura",
      "x": 0,
      "y": -56,
      "h": 56,
      "ax": 0.5,
      "ay": 0.5,
      "baseRot": 0,
      "flipX": false,
      "followBody": false,
      "aspect": 1
    }
  },
  "sukuna": {
    "armStyle": "bent",
    "armLayer": "split",
    "body": {
      "x": 0,
      "y": -28,
      "h": 44,
      "ax": 0.5,
      "ay": 0.9,
      "baseRot": 0,
      "aspect": 1
    },
    "head": {
      "x": 0,
      "y": -40,
      "h": 55,
      "ax": 0.48,
      "ay": 0.92,
      "baseRot": 0,
      "aspect": 1,
      "hasBackHair": false,
      "chinClipY": 1,
      "sideClipY": 1,
      "chinArchW": 0.4
    },
    "nearArm": {
      "x": -10,
      "y": -29.5,
      "h": 28.5,
      "ax": 0.25,
      "ay": 0.18,
      "baseRot": -0.04,
      "flipX": false,
      "aspect": 1
    },
    "farArm": {
      "x": 6.5,
      "y": -30.5,
      "h": 28.5,
      "ax": 0.25,
      "ay": 0.18,
      "baseRot": -0.14,
      "flipX": false,
      "aspect": 1
    },
    "nearLeg": {
      "x": -8,
      "y": -31,
      "h": 32,
      "ax": 0.46,
      "ay": 0.06,
      "baseRot": 0,
      "aspect": 1
    },
    "farLeg": {
      "x": 8,
      "y": -31,
      "h": 32,
      "ax": 0.46,
      "ay": 0.06,
      "baseRot": 0,
      "aspect": 1
    },
    "tail": {
      "mode": "aura",
      "x": -6,
      "y": -56,
      "h": 68,
      "ax": 0.5,
      "ay": 0.5,
      "baseRot": 0,
      "flipX": false,
      "followBody": false,
      "aspect": 1
    }
  },
  "yuji": {
    "armStyle": "bent",
    "armLayer": "split",
    "hoodCapRatio": 0.225,
    "body": {
      "x": 0,
      "y": -28,
      "h": 45,
      "ax": 0.5,
      "ay": 0.9,
      "baseRot": 0,
      "aspect": 1
    },
    "head": {
      "x": 0,
      "y": -40,
      "h": 56,
      "ax": 0.48,
      "ay": 0.91,
      "baseRot": 0,
      "aspect": 1,
      "hasBackHair": false,
      "chinClipY": 1,
      "sideClipY": 1,
      "chinArchW": 0.4
    },
    "nearArm": {
      "x": -12.5,
      "y": -27.5,
      "h": 26.5,
      "ax": 0.33,
      "ay": 0.18,
      "baseRot": -0.05,
      "flipX": false,
      "aspect": 1
    },
    "farArm": {
      "x": 6.5,
      "y": -29,
      "h": 25.5,
      "ax": 0.33,
      "ay": 0.18,
      "baseRot": -0.16,
      "flipX": false,
      "aspect": 1
    },
    "nearLeg": {
      "x": -8,
      "y": -30,
      "h": 31,
      "ax": 0.45,
      "ay": 0.06,
      "baseRot": 0,
      "aspect": 1
    },
    "farLeg": {
      "x": 8,
      "y": -30,
      "h": 31,
      "ax": 0.45,
      "ay": 0.06,
      "baseRot": 0,
      "aspect": 1
    },
    "tail": {
      "mode": "aura",
      "x": -4,
      "y": -56,
      "h": 72,
      "ax": 0.5,
      "ay": 0.5,
      "baseRot": 0,
      "flipX": false,
      "followBody": false,
      "aspect": 1
    }
  }
};

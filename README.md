<div align="center">
  <img src="public/assets/portraits/deepseek.png" alt="AI-vs-JJK Icon" width="128" style="border-radius: 28px;" />
  <h1>我打宿傩？真的假的？ · AI-vs-JJK</h1>
  <p><strong>AI 模型娘 × 咒术回战 · 双人联机 2D 横版格斗小游戏</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Version-v1.0.0-a78bfa?style=flat-square" alt="Version" />
    <img src="https://img.shields.io/badge/Node.js-22%2B-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js" />
    <img src="https://img.shields.io/badge/WebSocket-60Hz%20Authority-38bdf8?style=flat-square" alt="WebSocket" />
    <img src="https://img.shields.io/badge/Canvas%202D-ES%20Modules-f472b6?style=flat-square" alt="Canvas 2D" />
    <img src="https://img.shields.io/badge/Netplay-LAN%20%26%20Sakura%20Frp-ef4444?style=flat-square" alt="Netplay" />
  </p>
</div>

---

**我打宿傩？真的假的？（AI-vs-JJK）** 是一款灵感源自咒术回战热梗「我打宿傩？」的双人联机 2D 横版格斗网页小游戏。无需构建打包、朋友点开浏览器即玩，支持 **局域网 1v1**、**公网穿透联机（樱花穿透 / Cloudflare / localhost.run）**、**单人人机 BO3** 以及 **6000 HP 宿傩·十影 Boss 挑战模式**。

## 实机运行预览

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/01-select.png" alt="选人界面" width="100%" /><br />
      <sub><strong>① 选人界面 & 技能详解</strong><br />6 位 AI 娘 / 咒术角色立绘 · J/U/I/O/L 技能一览</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/02-battle.png" alt="战斗画面" width="100%" /><br />
      <sub><strong>② 实机对战画面</strong><br />2000px 动态镜头 · 2 头身 Q 版小人 · 领域就绪提示</sub>
    </td>
  </tr>
</table>

## 首发 6 位角色阵容

| 阵营 | 角色 | 定位 | 专属领域展开 (`L`) | 特色技能 |
| :--- | :--- | :--- | :--- | :--- |
| AI 娘 | **DeepSeek 娘·大肥鱼** | 均衡 / 弹幕 | **服务器繁忙**（减速+卡顿伤害） | 白饭加特林、一吨鲸压、深度思考·R1 |
| AI 娘 | **Gemini 娘·哈基米** | 机动 / 爆发 | **双子星域**（四色十字星雨） | 多模态光棱、百万上下文吞噬、超雄反转 |
| AI 娘 | **ChatGPT 娘·白龙前辈** | 反制 / 射线 | **全知对话盒**（代码矩阵光柱） | 作为AI语言模型（反弹）、算力吐息、GPT-4o 过载 |
| 咒术回战 | **五条悟（现代最强）** | 控场 / 炮台 | **无量空处**（停滞眩晕+持续伤害） | 术式顺转·苍、术式反转·赫、虚式·茈 |
| 咒术回战 | **两面宿傩（十影）** | 压制 / 全能 | **伏魔御厨子**（血红神社斩击雨） | 解·捌、十种影法术·兔脱、灶·「开」 |
| 咒术回战 | **虎杖悠仁** | 近战 / 黑闪 | **涉谷终局**（三段必中黑闪终结） | 径庭拳、黑闪连击、御厨子·解 |

## 核心玩法与格斗机制亮点

### 1. 2000px 大地图 & 动态缩放跟随镜头
- 宽阔纯平地立回竞技场，两侧配有霓虹版边光柱；
- 双人动态缩放镜头根据双方间距平滑缩放：靠近对拼自动拉近看清微操，拉开对波自动拉远纵览全局。

### 2. 经典地面立回博弈三角
- **格挡耐久与破防（Guard Break）**：按住 `S` 格挡可减伤 65% 并弹开近身攻击者；但连续死防耗尽 `guardHp` 会触发 **`破防!!`** 并眩晕 `1.1s`。
- **破招暴击（`COUNTER!`）**：击中处于攻击/施法前摇或后摇的对手，触发 `1.35×` 伤害、强顿帧与大震屏。
- **弹幕对波抵消**：双方飞行道具相撞时，威力接近则双双爆火花抵消（`对波!`），威力悬殊则弱弹碎裂、强弹削弱 30% 后继续前进。

### 3. 轻量反压制 & 流畅手感
- **替身脱身**：受击硬直中只要有 `2` 点能量，按 `K` 即可爆出白烟震开近身对手并瞬移脱身（获得 `0.5s` 无敌）。
- **防无限连与起身无敌**：连续受击达 `4` 段或被重击击飞时自动倒地，起身赋予 `0.65s` 无敌闪烁保护。
- **领域对撞 & 就绪强提示**：一方开领域后 `2.5s` 内另一方按 `L` 可触发 **「领域对撞」**（连按 `J` 争夺主导权）；能量达 6 格且冷却完毕时，角色脚底会亮起双层旋转咒力光环，HUD 与技能栏同步弹出呼吸高亮与充能提示音。

### 4. 权威联机架构 & 彩蛋模式
- **60Hz 权威服务端 + 30Hz 状态广播**：后端 Node.js + WebSocket 统一模拟，严格隔离双方输入并辅以 30Hz 输入快照同步，杜绝丢包卡键。
- **「我打宿傩？」Boss 挑战**：单挑 `6000 HP` 宿傩·伏黑惠（十影），还原梗名场面！

## 默认按键一览（支持大厅/选人页自定义）

| 按键 | 功能 |
| :--- | :--- |
| `A` / `D` | 左右移动 |
| `W` | 跳跃（支持二段跳） |
| `S` | 地面格挡弹开 / 空中快速下落 |
| `J` | 普攻三连击（命中回复能量）/ 领域对撞时连按 |
| `K` | 冲刺闪避 / 受击硬直中消耗 2 能量 **替身脱身** |
| `U` / `I` / `O` | 3 个角色专属技能（消耗 1~3 点能量） |
| `L` | **领域展开**（消耗 6 点能量） |

## 快速开始

环境要求：Node.js `>= 22`（推荐 `24+`）。

```bash
# 1. 安装依赖
npm install

# 2. 启动本地联机服务（默认监听 http://localhost:3000）
npm start
```

Windows 用户也可直接双击根目录的 **`启动联机服务.bat`**。

### 和朋友联机
- **局域网（同一 Wi-Fi，推荐）**：打开大厅「分享链接」复制局域网 IP（如 `http://192.168.x.x:3000`），建房后点击「复制邀请链接」发给朋友（自带 `?room=XXXX` 自动填码）。
- **异地公网（樱花穿透 Sakura Frp）**：
  1. 在 Sakura Frp 控制台创建一条 **`TCP`** 隧道，本地 IP `127.0.0.1`、本地端口 `3000`；
  2. 编辑该隧道开启 **「自动 HTTPS」** 并保存，重启 SakuraFrp 启动器；
  3. 将分配的地址拼为 `https://节点地址:端口/?room=房间码` 发给朋友（首次打开点「高级 → 继续访问」），前端会自动走加密 `wss://` 联机。

## 目录结构

```text
├── 启动联机服务.bat              # Windows 一键启动脚本
├── package.json                  # 依赖 ws，脚本 start
├── server/
│   ├── index.js                  # HTTP 静态服务 + WebSocket 房间系统
│   ├── launcher.js               # 自动装依赖 / 端口检测 / 公网隧道启动器
│   ├── characters.js             # 6 位角色数值、技能描述与台词配置
│   └── gameEngine.js             # 60Hz 权威物理与格斗博弈引擎
├── public/
│   ├── index.html                # 大厅 / 选人 / 战斗 HUD / 键位设置 / 结算
│   ├── style.css                 # 暗紫霓虹格斗 UI 样式
│   ├── assets/portraits/         # 6 位角色高清 Q 版立绘
│   └── js/                       # renderer / main / input / network / audio
└── docs/screenshots/             # 实机预览截图
```

## 开源与素材声明

- 本项目为同人交流与技术学习向非营利小游戏；角色形象与二创灵感源自《咒术回战》及中文互联网 AI 娘社区共创设定。
- 本地临时目录（`tools/`、`node_modules/`）已通过 `.gitignore` 排除。

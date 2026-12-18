# 命运之绳 PARTY 3.1

这是在 PARTY 3.0 基础上的体验修复版，继续使用原有 Render Node Web Service、WebSocket 房间和 `?room=房间号` 邀请链接。

## 文件结构

```text
party31/
├── package.json
├── server.js
└── public/
    └── index.html
```

## Render 设置

- Root Directory：如果把这三个文件直接放在原仓库的 `fate_rope_party_online_prototype` 目录内，保留原来的 Root Directory。
- Build Command：`npm install`
- Start Command：`npm start`

## 3.1 内容

- 单一入门关卡，移除不可用的关卡选择。
- 2–8 人房间与原有邀请链接形式。
- 服务端统一处理玩家移动、跳跃、平台落地、玩家间站立/阻挡、尖刺重生和队伍绳索最大长度约束。
- 跳跃高度和空中控制增强；平台采用薄平台碰撞，避免大块地形造成隐形墙感。
- 绳索采用带下垂弧度的二次曲线绘制。
- 角色使用圆润原创造型，按服务器状态绘制，避免重叠时闪烁。
- 游戏画布按窗口尺寸自适应；通关后有彩带与烟花庆祝。

注意：这是一版需要在 Render 上线后进行多人实机调校的迭代原型。建议先用两台电脑同一房间测试移动、跳跃、踩队友、绳索和通关判定。

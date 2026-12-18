# 命运之绳 PARTY 2.0

这是一个可部署到 Render 的在线多人合作平台跳跃游戏升级包。

## 2.0 已实现
- 每个房间最多 8 名玩家，保留原有 `/` 和 `?room=房间号` 邀请链接方式。
- 服务端权威模拟：玩家输入发往服务器，服务器统一计算移动、重力、平台碰撞、尖刺/掉落、复活、钥匙、机关和胜利状态。
- 服务器每 60Hz 模拟，约 20Hz 广播状态；客户端对服务端状态做平滑插值，减少不同电脑看到的轨迹差异。
- 真正的单向绳长约束：相邻队员超过最大绳长时，服务器进行位置约束和速度冲量修正，绳子会绷紧并牵引队友。
- 原创可爱像素风角色、关卡场景、钥匙、双压力板、大门、检查点和终点。
- 桌面键盘与移动端触控按钮。

## Render 部署（保留当前服务）
1. 先备份 GitHub 仓库当前版本。
2. 将此项目中的 `server.js`、`package.json` 和 `public/index.html` 覆盖到原仓库对应位置。若仓库结构是 `fate_rope_party_online_prototype/`，请覆盖该目录内的文件，不要再额外套一层文件夹。
3. 保持 Render 的 Root Directory 为 `fate_rope_party_online_prototype`（以仓库实际目录为准）。
4. Build Command: `npm install`
5. Start Command: `npm start`
6. Commit 到 GitHub 后等待 Render 自动部署，或在 Render 点 Manual Deploy → Deploy latest commit。
7. 原服务地址和房间链接形式保持不变：`https://rope-party-online.onrender.com/?room=705`。

## 注意
- 这版采用简化的自研平台物理和绳长约束，并非成熟商业物理引擎；应先用 2 台电脑、2–4 名玩家实测，再逐步调校绳长、拉力和碰撞。
- Render 免费实例休眠会造成首次唤醒延迟；这不是游戏同步代码导致的。
- 目前房间状态存于单个 Node 进程内，不适合多实例横向扩展；上线前建议先保持单实例。

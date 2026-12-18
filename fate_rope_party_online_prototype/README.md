# 命运之绳 PARTY 3.0

原创多人合作平台跳跃游戏升级包，适用于现有 Render Node Web Service。

## 文件结构
- `package.json`
- `server.js`
- `public/index.html`

## 部署到现有 Render 服务
1. 先备份 GitHub 仓库及 Render 当前版本。
2. 将本目录中的 `package.json`、`server.js` 和 `public/index.html` 分别替换到仓库对应位置。
3. 注意 `public/index.html` 必须放在 `public` 文件夹内，不要放到仓库根目录。
4. 提交/上传到 GitHub 的 `main` 分支，等待 Render 自动部署显示 Live。
5. 保持现有 Render 服务，不要创建新服务；原域名和房间链接格式保持不变。

## 3.0 内容
- 房间最多 8 人
- 服务端权威角色移动、重力、平台落地、队友阻挡/踩踏、短绳约束
- 五个关卡、关卡选择、全员到达后自动进入下一关
- 两人同时压住黄色踏板开门
- 纯色浅蓝背景、原创圆润卡通角色与简洁 pastel 平台美术

## 注意
这是可继续迭代的游戏版本。当前关卡使用服务端固定关卡数据；建议部署后先用两台设备测试移动、踩踏、绳索和自动换关，再开放给更多玩家。

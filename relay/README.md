# DropMate Cloudflare Workers 私有中继（免费部署指南）

当你在 **公司 Wi-Fi 隔离（AP Isolation）** 或 **手机用 5G、电脑插网线** 无法直连局域网时，部署这个约 200 行的零依赖 Cloudflare Worker 即可实现完全私有的跨网无缝同步。

- **费用**：Cloudflare Workers + KV 免费额度（每天 10 万次读取，单值支持最高 25MB，传 iPhone 原图毫无压力，无需信用卡）。
- **隐私**：强密钥鉴权 + **10 分钟自动过期销毁（TTL = 600s）** + 电脑接收后立即删除（阅后即焚）。

## 3 步部署（约 1 分钟）

1. 登录 Cloudflare：
   ```powershell
   cd relay
   npx wrangler login
   ```

2. 创建 KV 命名空间并填入 `wrangler.toml`：
   ```powershell
   npx wrangler kv namespace create DROPMATE_KV
   ```
   把终端输出里的 `id = "..."` 替换到 [wrangler.toml](./wrangler.toml) 的 `REPLACE_WITH_YOUR_KV_NAMESPACE_ID`。

3. 设置通信密钥并部署：
   ```powershell
   npx wrangler secret put DROPMATE_TOKEN
   # 粘贴 DropMate 电脑端「跨网中继」中显示的 Token
   npx wrangler deploy
   ```

部署完成后会得到类似 `https://dropmate-relay.xxx.workers.dev` 的地址，填回 DropMate 电脑端「跨网中继 (5G)」并点击「测试连通性」即可！

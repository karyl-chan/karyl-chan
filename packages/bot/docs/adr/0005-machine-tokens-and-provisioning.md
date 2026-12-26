---
status: accepted
---

# 機器 token 只能進 `/api/provision`；機器設定通道只動機器管理的資料

新服務接上 bot 時，現在要有人登入後台產生 plugin 的 setup secret、打開 plugin 開關，或在「服務」頁新增服務。agent（本機開發）與 CI（部署）做不到這些，因為 admin API 只接受從 Discord 登入取得的人類 session。我們要給機器一個身分，讓它能完成接線，卻拿不到人類管理員的權限。

## 決定

- **機器身分只能進 `/api/provision/*`。** owner 在後台「機器 token」頁發放 Machine Token（`kcm_` 加 32 bytes base64url，方便 secret scanner 辨認）。auth hook 在 `/api/plugin/*` 分支之後、dev bypass 之前處理 `/api/provision/*`：只接受 `Bearer kcm_…`，依雜湊查表，檢查未撤銷、未過期、來源 IP 在 `PROVISION_API_ALLOWED_CIDRS` 內，通過後只設 `request.machinePrincipal`。它不設 `authUserId` 與 `authCapabilities`，所以過不了 `requireCapability` 與 `requireOwner`；送到其他 `/api` 路徑時，在 `verifyAccessToken` 得到 401。
- **發放與撤銷只有 owner 能做，而且要有真的 owner。** 管理 route 用 `requireOwner`，另外拒絕沒有設 owner 的 bot：那裡 dev bypass 給每個請求 `"dev"` 管理員，`isOwnerRequest` 也讓路，否則任何人都能發 token。
- **只能動機器管理的資料。** 機器設定通道（#289）只建立與調整 plugin 的接線（setup secret、開關）與 Service 這類「讓一個新服務接上」的資料；scope 分為 `provision.read`、`provision.write`、`provision.delete`，每個 token 另有 `allowedKeys`（精確 key 或 `*`）。它不碰 admin 使用者、角色、behaviors 或 owner 設定。
- **Service 的 redirect 固定在自己 key 的代理路徑底下。** 機器建立的 Service，redirect URL 只能是 bot 自己 `/plugin/<key>/` 代理路徑底下的位址，不能指向任意外部網址；否則拿到 `provision.write` 的 token 就能把登入者的 Service Token 導去任何地方。
- **整條通道預設關閉，只能用環境變數打開。** `PROVISION_API_ENABLED`（預設 false）與 `PROVISION_API_ALLOWED_CIDRS` 都是 env-only，比照 `PLUGIN_AUTO_APPROVE`：從後台改不了。關閉時 `/api/provision/*` 與 `/api/machine-tokens` 回 404，後台頁隱藏。
- **token 有期限、可撤銷、只存雜湊。** 預設 90 天，最長 365 天；撤銷只記時間不刪列；明文只在建立時回傳一次；`lastUsedAt` / `lastUsedIp` 每分鐘最多寫一次。發放與撤銷寫入稽核（`machine_token.create` / `machine_token.revoke`），內容不含明文與雜湊。
- **節流。** 驗證失敗依 IP 節流（每分鐘 10 次，超過回 429）；通過驗證的寫入依 token 節流（`machine:<id>`）。

## 為什麼不用開機讀 bootstrap 檔

另一個做法是讓 bot 開機時讀一個 bootstrap 檔（列出要建立的 plugin 與服務）。我們沒有選它：

- 改設定要重啟 bot，CI 部署新服務時不該讓 bot 斷線。
- 檔案放在 bot 的主機上，CI 通常碰不到；碰得到的話，它能改的就不只這個檔。
- 檔案沒有身分、期限與撤銷，也沒有稽核紀錄說是誰在什麼時候接上了什麼。
- token 讓 owner 用同一個頁面看到每個機器身分最後一次在何時、從哪裡用過，並隨時撤銷。

## 權限範圍要寫實

機器 token 進不了 admin API，但這不代表它權限很小。`PLUGIN_AUTO_APPROVE` 預設為 true 時，plugin 註冊時宣告的 RPC scope 會全部自動核准。所以一個 `allowedKeys: ["*"]` 加 `provision.write` 的 token 可以建立任何新 plugin，而那個 plugin 宣告要用的 RPC（送訊息、讀成員、私訊……）都會被核准。等於把「新增任意 plugin」的能力交給持有 token 的機器。

因此：

- 正式環境的 token 應該列出精確的 key，不給 `*`；後台在 `*` 搭配 `provision.write` 時會顯示警告。
- 對外開放的部署應把 `PLUGIN_AUTO_APPROVE` 設為 false，讓新 plugin 的 scope 等 owner 核准。
- 用 `PROVISION_API_ALLOWED_CIDRS` 限定 CI 與 agent 的來源位址。

## 後果

- 新增 `machine_tokens` 表（由 `sync()` 建立）與 `src/modules/provisioning/`。
- Fastify logger 只設 level，預設的 request serializer 不記 header，`Authorization` 不會進 log；`tests/web-server.test.ts` 守住這件事。
- `/api/provision/*` 的實際 route 在 #289；這份 ADR 生效時只有 hook 分支與 404 行為就位。

## 機器是第三種 actor（#289）

ADR 0002 把寫入分成「操作者發起」（Plugin Admin）與「plugin 發起」（Plugin Registry）。機器是第三種 actor，但不另開寫入流程：

- `/api/provision/v1/*`（`provisioning/provision-routes.ts`）掛在 behavior scope 外面，每個 route 在驗證 body 之前自己檢查 `machinePrincipal`、scope 與 `allowedKeys`，不足一律 403。
- plugin 的寫入經過 `pluginAdmin`：`provisionSetupSecret` 直接收雜湊（bot 從不知道明文），新列帶 `defaultEnabled` 與 `machineManaged`；開關走 `setEnabled`，撤除走 `teardown`（在線的 plugin 照樣拒絕，回 409 `plugin_active`）。
- Service 的寫入經過 `behavior/service-writes.ts`，它與服務頁的 owner route 共用，接受明確的 actor；稽核的 actor 是 `machine:<tokenId>`，另記 `provision.apply` / `provision.delete`，內容不含雜湊。
- 只能動 `machineManaged = true` 的 plugin 與 Service（migration 019）；碰到不是的，在寫入任何東西之前回 409 `not_machine_managed`。owner 用 `PUT /api/plugins/:id/machine-managed`、`PUT /api/services/:id/machine-managed` 交出或收回。
- Service 的 audience 固定是 key，redirect URL 由 bot 組成 `<WEB_BASE_URL>/plugin/<key><redirectPath>`，正規化後必須還在 `/plugin/<key>/` 底下；`NODE_ENV` 不是 production 時允許 http，讓本機開發站走同一套登入。

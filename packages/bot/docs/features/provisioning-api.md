# Provisioning API（機器設定通道）

讓 agent（本機開發）或 CI（部署）不必登入後台，就能把一個新服務接上 bot：建立 plugin 的 setup secret、打開 plugin，並建立它的登入 Service。設計見 ADR 0005。

## 開啟

| 環境變數 | 預設 | 說明 |
|---|---|---|
| `PROVISION_API_ENABLED` | `false` | 關閉時 `/api/provision/*` 與 `/api/machine-tokens` 一律 404，後台的「機器 token」頁也隱藏。 |
| `PROVISION_API_ALLOWED_CIDRS` | 空（不限） | 允許呼叫的來源 IP / CIDR。**設了之後，不在清單內的外部 runner（例如 GitHub-hosted runner）會被擋（403）**；要嘛改用 self-hosted runner，要嘛不要設。 |
| `WEB_BASE_URL` | — | Service redirect URL 的 base 與 `whoami` 的 `issuer`。production 必須是 https。 |

兩個變數都只能用環境變數設定，後台改不了。

## 身分

owner 在後台「機器 token」頁發 token（`kcm_…`，明文只顯示一次）：

- scope：`provision.read`（`whoami`、`GET apps/:key`）、`provision.write`（`PUT`）、`provision.delete`（`DELETE`）。
- `allowedKeys`：可以管理的 plugin key。CI 用的 token 只列自己的 key，不要給 `*`。
- 有期限（預設 90 天，最長 365 天），可隨時撤銷。撤銷後所有呼叫回 401。

## 只動機器管理的資料

API 建立的 plugin 與 Service 會標記為 **機器管理**（`machineManaged`）。碰到同 key 的 plugin、或 audience 等於 key 的 Service 已經存在、但不是機器管理的，API 回 409 `not_machine_managed`，什麼都不寫。owner 可以在 plugin 詳細頁或服務頁把既有資料「交給機器管理」或「收回」（寫入稽核）。

## Route

所有錯誤都是 `{ "error": { "code", "message", "field"? } }`。

| Route | scope | 說明 |
|---|---|---|
| `GET /api/provision/v1/whoami` | read | token 的 `name`、`scopes`、`allowedKeys`、`expiresAt`；`ownerIds`（給服務當第一個 admin）；`issuer`、`jwksUrl`（服務驗 Service Token 用） |
| `GET /api/provision/v1/apps/:key` | read | `plugin`（`status`、`enabled`、`lastHeartbeatAt`、`machineManaged`）、`service`、`loginTrigger`；兩者都沒有時 404 |
| `PUT /api/provision/v1/apps/:key` | write | 冪等地套用期望狀態，回應同 `GET` 再加 `changes` |
| `DELETE /api/provision/v1/apps/:key` | delete | 刪 Service，再撤除 plugin |

### PUT 的 body

```jsonc
{
  "plugin":  { "setupSecretSha256": "<64 hex>", "enabled": true },
  "service": { "name": "Hello", "redirectPath": "/auth/karyl" }   // 可省略
}
```

- `key` 必須符合 `^[a-z0-9][a-z0-9-]*$`（同 manifest 的 `plugin.id`），而且在 token 的 `allowedKeys` 內。
- bot 只收 setup secret 的 **SHA-256**，明文留在呼叫端（放進 plugin 的 `KARYL_PLUGIN_SETUP_SECRET`）。雜湊不同就替換（輪替）。setup secret 不是一次性的：plugin 每次註冊都會再出示它。
- plugin 不存在時建立 placeholder 列（`status: inactive`，`enabled` 依 body），等 plugin 第一次註冊。
- Service 的 audience 固定等於 key；redirect URL 由 bot 組成 `${WEB_BASE_URL}/plugin/<key><redirectPath>`，不能指向別處。登入 token 只會送到這個 plugin 自己、經 bot 代理的網址。`NODE_ENV` 不是 production 時允許 http 的 `WEB_BASE_URL`，本機開發站也能走同一套登入。
- 省略 `service` 時，不會刪除既有的 Service。
- 回應的 `loginTrigger` 是使用者私訊 bot 登入的觸發詞（預設 `!login-<key>`）。

### DELETE 的規則

- 在線（`status: "active"`）的 plugin 不能刪，回 409 `plugin_active`。呼叫端要先停掉服務，輪詢 `GET apps/:key` 直到 `status` 不是 `active`（heartbeat reaper 約 75 秒），再刪。
- plugin 或 Service 其中一個已經不在時，刪掉剩下的並回成功；兩個都不在也回成功，所以撤除可以重跑。

### 稽核

每次寫入記一筆 `provision.apply` 或 `provision.delete`（actor `machine:<tokenId>`，target 是 key），內容不含雜湊。底下的寫入（`plugin.setup_secret`、`behavior.service.create` …）也以同一個 actor 記錄。

## curl 範例

```sh
BOT=https://bot.example
TOKEN=kcm_...                       # 機器 token
KEY=hello
SECRET=$(openssl rand -hex 32)      # 放進 plugin 的 KARYL_PLUGIN_SETUP_SECRET
HASH=$(printf %s "$SECRET" | sha256sum | cut -d' ' -f1)

curl -sf -H "Authorization: Bearer $TOKEN" "$BOT/api/provision/v1/whoami"

curl -sf -X PUT -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d "{\"plugin\":{\"setupSecretSha256\":\"$HASH\",\"enabled\":true},
       \"service\":{\"name\":\"Hello\",\"redirectPath\":\"/auth/karyl\"}}" \
  "$BOT/api/provision/v1/apps/$KEY"

curl -sf -H "Authorization: Bearer $TOKEN" "$BOT/api/provision/v1/apps/$KEY"

# 撤除：先停掉服務，等 status 不是 active
until curl -sf -H "Authorization: Bearer $TOKEN" "$BOT/api/provision/v1/apps/$KEY" \
  | grep -q '"status":"inactive"'; do sleep 10; done
curl -sf -X DELETE -H "Authorization: Bearer $TOKEN" "$BOT/api/provision/v1/apps/$KEY"
```

## 在 CI 裡用

- token 存成 repo secret（例如 `KARYL_PROVISION_TOKEN`），`allowedKeys` 只列這個 repo 的 key，scope 只給需要的（部署用 `provision.read` + `provision.write`）。
- setup secret 也存成 secret；CI 算出雜湊後 `PUT`，再用同一個明文部署 plugin。要輪替時換掉 secret 重跑即可。
- 設了 `PROVISION_API_ALLOWED_CIDRS` 時，GitHub-hosted runner 的位址不在清單內會被擋，請用 self-hosted runner 或把 CI 出口位址加進清單。

```yaml
- name: Provision karyl app
  env:
    TOKEN: ${{ secrets.KARYL_PROVISION_TOKEN }}
    SECRET: ${{ secrets.KARYL_PLUGIN_SETUP_SECRET }}
  run: |
    HASH=$(printf %s "$SECRET" | sha256sum | cut -d' ' -f1)
    curl -sf -X PUT -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
      -d "{\"plugin\":{\"setupSecretSha256\":\"$HASH\",\"enabled\":true},\"service\":{\"name\":\"Hello\",\"redirectPath\":\"/auth/karyl\"}}" \
      https://bot.example/api/provision/v1/apps/hello
```

## 權限範圍

`PLUGIN_AUTO_APPROVE` 預設為 true 時，新 plugin 宣告的 RPC scope 會在註冊時全部核准，所以能 `PUT` 的 token 等於能接上任何它被允許 key 的 plugin。對外開放的部署請把 `PLUGIN_AUTO_APPROVE` 設為 false，並限制 `allowedKeys` 與來源位址。

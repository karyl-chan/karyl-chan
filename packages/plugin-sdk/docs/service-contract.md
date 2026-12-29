# 服務約定(service contract)

一個服務要讓部署工具**不靠人工**就能完成初始化，就得一開始符合這份約定。
`create-karyl-plugin` 產生的專案已經符合;自己寫的服務照這頁檢查。

## 目錄

- [`karyl-service.json`](#karyl-servicejson)
- [服務必須做到的事](#服務必須做到的事)
- [登入:`createServiceLogin`](#登入createservicelogin)
- [Session 不能靠 cookie](#session-不能靠-cookie)
- [自訂 route 的 request body](#自訂-route-的-request-body)
- [環境變數一覽](#環境變數一覽)

## `karyl-service.json`

放在專案根目錄，宣告部署工具需要知道的事。Schema 隨 SDK 發布：
`@karyl-chan/plugin-sdk/schema/karyl-service.schema.json`
(repo 裡是 [`../schema/karyl-service.schema.json`](../schema/karyl-service.schema.json))。

```jsonc
{
  "$schema": "./node_modules/@karyl-chan/plugin-sdk/schema/karyl-service.schema.json",
  "key": "hello",            // 必填;規則同 manifest 的 key:^[a-z0-9][a-z0-9-]*$
  "version": "0.1.0",        // 必填;semver
  "port": 8031,              // 必填;容器內監聽的 port
  "health": "/healthz",      // 必填;liveness,程序起來就回 200
  "login": { "name": "Hello", "redirectPath": "/auth/karyl" },  // 可省略：沒有 karyl 登入
  "needs": { "postgres": true, "redis": true, "volumes": ["data"] },
  "secrets": ["SESSION_SECRET"],     // 部署工具產生一次並保存的隨機值
  "env": { "NODE_ENV": "production" },
  "verify": ["/healthz", "/"]        // 部署後必須回 2xx 的路徑
}
```

不認得的欄位一律拒絕(打錯字會被抓到)。`key` 同時是登入的 audience,也是
服務在 bot 底下的路徑 `/plugin/<key>/`。

## 服務必須做到的事

1. **啟動時自己做冪等的初始化：先 migrate,再建 admin。** 部署時不需要
   `exec` 或 `compose run`;每次啟動都跑，跑第二次不改變任何東西。
2. **第一個 admin 由環境變數決定**:讀 `KARYL_ADMIN_DISCORD_IDS`(逗號分隔的
   Discord user id)。不用密碼，也不用「第一個登入的人就是 admin」。
3. **plugin 相關的值從環境變數讀**:`KARYL_PLUGIN_SETUP_SECRET`、`BOT_URL`、
   `PLUGIN_URL`(SDK 的 `plugin.start()` 已經這樣讀)。
4. **登入用 [`createServiceLogin`](#登入createservicelogin)**:讀
   `KARYL_ISSUER`、`KARYL_AUDIENCE`,audience 等於 `key`。
5. **image 能建成 `linux/arm64`**:Dockerfile 的 build 階段用
   `FROM --platform=$BUILDPLATFORM`,執行階段用目標平台的 base image;
   `docker buildx build --platform linux/amd64,linux/arm64 .` 要能過。
6. **Session 不能靠 cookie**,見[下面](#session-不能靠-cookie)。

## 登入:`createServiceLogin`

使用者在 Discord 對 bot 下 `!login-<key>`,bot 回一個一次性連結
`<redirect URL>?token=<Service Token>`。Token 的格式與每一項必要檢查寫在 bot 的
[`docs/features/service-login.md`](../../bot/docs/features/service-login.md);
`createServiceLogin` 把那些檢查全做了:

- header `alg: EdDSA`、`typ: karyl-service+jwt`、有 `kid`;
- 依 `kid` 從 `<issuer>/.well-known/jwks.json` 選 key(有快取;遇到不認得的
  `kid` 重抓一次，有冷卻時間，不會退回「集合裡唯一那把」);
- Ed25519 簽章、`aud`、`iss`(只跟設定值比，不信 token 裡的)、`exp`
  (容許幾秒時鐘誤差);
- `jti` 只能用一次，記錄保留到 token 過期為止。

```ts
import { createServiceLogin } from "@karyl-chan/plugin-sdk";

const login = createServiceLogin({
  audience: process.env.KARYL_AUDIENCE ?? "hello",
  issuer: process.env.KARYL_ISSUER,          // bot 的 WEB_BASE_URL
  // jwksUrl: 預設 `${issuer}/.well-known/jwks.json`
  // allow: ["123…"] 或 (userId) => boolean,預設誰拿到 token 都能登入
  // now: () => number,測試時注入時鐘
  // replayStore: 多個 process 時換成共用的(Redis SET NX PXAT、unique 欄位)
});

const result = await login.verify(tokenFromQuery);
if (result.ok) {
  // result.userId 是 Discord id;開始你的 session
} else {
  // result.reason: "invalid" | "not_allowed" | "issuer_not_configured"
  // result.detail 只寫 log,不要原樣給使用者看
}
```

`verify()` 不丟例外。三種失敗:

| `reason` | 意思 |
|----------|------|
| `invalid` | 格式錯、偽造、給別的服務、過期、重送，或讀不到 key set(`detail` 會寫是哪一個)。 |
| `not_allowed` | token 本身沒問題，但 `allow` 不讓這個人進來。這種情況不會用掉 `jti`。 |
| `issuer_not_configured` | 沒設 `KARYL_ISSUER`,什麼 token 都驗不了。服務應回 503,而不是假裝登入失敗。 |

收到 `?token=` 後照 service-login.md 的做法：驗完立刻換到不帶 token 的網址，
token 不要留在瀏覽器歷史、`Referer` 或 access log。

預設的 `jti` 記錄在記憶體裡，只適合單一 process。

## Session 不能靠 cookie

登入 redirect 固定落在 `/plugin/<key>/` 底下，經 bot 的 plugin proxy 轉給
服務，而 proxy 目前會剝掉請求的 `cookie` header
(`packages/bot/src/modules/plugin-system/plugin-proxy.ts`)。所以在
[karyl-chan#287](https://github.com/karyl-chan/karyl-chan/issues/287)
(Cookie Session)完成之前:

- 服務**自己簽 session token**(例如用 `SESSION_SECRET` 做 HMAC),登入成功後
  交給前端;
- 前端把它存起來(`localStorage`),每個 API 請求用
  `Authorization: Bearer <session token>` 帶回;
- 服務只認 `Authorization`,不設、不讀 cookie。

前端的網址都寫**相對路徑**(`api/me`,不是 `/api/me`),經 proxy 時才會留在
`/plugin/<key>/` 底下。

## 自訂 route 的 request body

在 `onReady(server)` 裡註冊的 route 用 Fastify 的預設 body parser:
`Content-Type: application/json` 的請求，`request.body` 就是解析好的物件，
route 的 `schema.body` 驗證照常運作。解析不了的 JSON(或 JSON 型別卻沒有
body)由 Fastify 回 400,不會進到 handler。

```ts
onReady: async (server) => {
  server.post(
    "/api/notes",
    { schema: { body: { type: "object", required: ["text"], properties: { text: { type: "string" } } } } },
    async (request) => {
      const { text } = request.body as { text: string };
      // ...
    },
  );
},
```

SDK 自己的 dispatch route(`/commands`、`/components`、`/modals`、
`/behavior-actions`、`/_kc/lifecycle`、`/events`)放在另一個 encapsulated
scope,只有那裡把 JSON 保留成原始字串，用原文驗 HMAC;這不影響
`onReady` 的 route。在 `onReady` 裡自己註冊 `application/json` 的
content-type parser 也會照 Fastify 的規則套用到你的 route。

SDK 1.2.0 和更早的版本,`onReady` 的 route 拿到的是原始字串。照
`typeof request.body === "string" ? JSON.parse(request.body) : request.body`
寫的既有程式兩種情況都能用，不必改。

## 環境變數一覽

| 變數 | 誰讀 | 意思 |
|------|------|------|
| `PORT`、`HOST` | SDK | 監聽位址;`PORT` 要跟 `karyl-service.json` 的 `port` 一致。 |
| `BOT_URL`、`PLUGIN_URL`、`KARYL_PLUGIN_SETUP_SECRET` | SDK | 跟 bot 註冊(見 [self-host-deployment.md](self-host-deployment.md))。 |
| `KARYL_ISSUER` | 服務 → `createServiceLogin` | bot 的公開網址(`WEB_BASE_URL`,不含結尾 `/`)。 |
| `KARYL_AUDIENCE` | 服務 → `createServiceLogin` | 等於 `key`。 |
| `KARYL_JWKS_URL` | 服務 → `createServiceLogin` 的 `jwksUrl` | 選填。容器連不到 issuer 網址時(例如 compose 內)改從這裡抓 key set。 |
| `KARYL_ADMIN_DISCORD_IDS` | 服務的初始化 | 第一批 admin,逗號分隔。 |
| `secrets` 列出的(例如 `SESSION_SECRET`) | 服務 | 部署工具產生並保存。 |
| `DATABASE_URL`、`REDIS_URL` | 服務 | `needs.postgres` / `needs.redis` 為 `true` 時由部署工具提供。 |

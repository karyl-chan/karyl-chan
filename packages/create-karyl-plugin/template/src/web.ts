import { createServiceLogin } from "@karyl-chan/plugin-sdk";
import type { FastifyInstance, FastifyReply } from "fastify";
import { config } from "./config.js";
import { state } from "./init.js";
import { sessionFromHeader, signSession } from "./session.js";

// The service's own pages, mounted on the SDK's server (definePlugin's
// onReady). The bot serves them under /plugin/__PLUGIN_KEY__/, so every
// URL the browser uses is RELATIVE ("api/me", not "/api/me").
//
// Login: a user sends the bot `!login-__PLUGIN_KEY__` in a DM, the bot
// answers with a link to `<this service>/auth/karyl?token=<Service Token>`
// (login.redirectPath in karyl-service.json). createServiceLogin checks
// the token; the service then hands the browser its own session token,
// which comes back as `Authorization: Bearer …`, never as a cookie.

const SESSION_STORAGE_KEY = "__PLUGIN_KEY__.session";

const login = createServiceLogin({
  audience: config.audience,
  issuer: config.issuer,
  jwksUrl: config.jwksUrl,
});

/** JSON for an inline <script>: `<` escaped so it cannot close the tag. */
function inlineJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function page(reply: FastifyReply, status: number, body: string): FastifyReply {
  return reply
    .code(status)
    .header("Content-Type", "text/html; charset=utf-8")
    .header("Cache-Control", "no-store")
    .header("Referrer-Policy", "no-referrer")
    .send(`<!doctype html>
<html lang="zh-Hant">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>__PLUGIN_NAME__</title></head>
<body>
${body}
</body>
</html>`);
}

export function registerWebRoutes(server: FastifyInstance): void {
  server.get<{ Querystring: { token?: string } }>(
    "/auth/karyl",
    async (request, reply) => {
      if (!config.sessionSecret) {
        return reply
          .code(503)
          .send({ error: "login_not_configured", detail: "SESSION_SECRET is not set" });
      }
      const result = await login.verify(request.query.token ?? "");
      if (!result.ok) {
        if (result.reason === "issuer_not_configured") {
          return reply
            .code(503)
            .send({ error: "login_not_configured", detail: result.detail });
        }
        request.log.warn(
          { reason: result.reason, detail: result.detail },
          "karyl login refused",
        );
        // location.replace drops the token from the browser history.
        return page(
          reply,
          result.reason === "not_allowed" ? 403 : 401,
          `<p>登入失敗。請在 Discord 對 bot 重新傳送 <code>!login-__PLUGIN_KEY__</code>。</p>
<script>history.replaceState(null, "", new URL("../", location.href));</script>`,
        );
      }
      const session = signSession(config.sessionSecret, result.userId);
      // Keep the session in the browser and move to a URL without the
      // token right away, so it never stays in the history or a Referer.
      return page(
        reply,
        200,
        `<p>登入中…</p>
<script>
localStorage.setItem(${inlineJson(SESSION_STORAGE_KEY)}, ${inlineJson(session)});
location.replace(new URL("../", location.href));
</script>`,
      );
    },
  );

  server.get("/api/me", async (request, reply) => {
    const session = sessionFromHeader(
      config.sessionSecret,
      request.headers.authorization,
    );
    if (!session) return reply.code(401).send({ error: "unauthorized" });
    return {
      userId: session.userId,
      admin: state().admins.includes(session.userId),
    };
  });

  server.get("/", async (_request, reply) =>
    page(
      reply,
      200,
      `<h1>__PLUGIN_NAME__</h1>
<p id="who">…</p>
<script>
(async () => {
  const who = document.getElementById("who");
  const session = localStorage.getItem(${inlineJson(SESSION_STORAGE_KEY)});
  const res = session
    ? await fetch("api/me", { headers: { Authorization: "Bearer " + session } })
    : null;
  if (!res || !res.ok) {
    localStorage.removeItem(${inlineJson(SESSION_STORAGE_KEY)});
    who.textContent = "尚未登入：在 Discord 對 bot 傳送 !login-__PLUGIN_KEY__";
    return;
  }
  const me = await res.json();
  who.textContent = "已登入：" + me.userId + (me.admin ? "(admin)" : "");
})();
</script>`,
    ),
  );
}

import { createServiceLogin } from "@karyl-chan/plugin-sdk";
import type { FastifyInstance, FastifyReply } from "fastify";
import { AUTH_SCRIPT, HOME_SCRIPT } from "./browser.js";
import { config, mayLogIn } from "./config.js";
import { state } from "./init.js";
import { sessionFromHeader, signSession } from "./session.js";

// The service's own pages, mounted on the SDK's server (definePlugin's
// onReady). The bot serves them under /plugin/__PLUGIN_KEY__/, so every
// URL the browser uses is RELATIVE ("api/me", not "/api/me").
//
// Login: a user sends the bot `!login-__PLUGIN_KEY__` in a DM, the bot
// answers with a link to `<this service>/auth/karyl?token=<Service Token>`
// (login.redirectPath in karyl-service.json). createServiceLogin checks
// the token and whether this user may log in at all (KARYL_ALLOWED_DISCORD_IDS,
// see src/config.ts); the service then hands the browser its own session
// token, which comes back as `Authorization: Bearer …`.

/**
 * Sent with every page. Scripts only from this service's own origin (no
 * inline script, no `unsafe-inline`): the same rule as the bot's default
 * policy for /plugin/*, so the pages work whichever of the two applies.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "script-src-attr 'none'",
  "connect-src 'self'",
  "img-src 'self'",
  "style-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

const login = createServiceLogin({
  audience: config.audience,
  issuer: config.issuer,
  jwksUrl: config.jwksUrl,
  // Who may log in. karyl hands a token to anyone who asks the bot; the
  // service decides who gets in.
  allow: (userId) => mayLogIn(config.allowedLogins, userId),
});

/** Text for HTML: content and double-quoted attribute values. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function page(reply: FastifyReply, status: number, body: string): FastifyReply {
  return reply
    .code(status)
    .header("Content-Type", "text/html; charset=utf-8")
    .header("Content-Security-Policy", CONTENT_SECURITY_POLICY)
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

function script(reply: FastifyReply, source: string): FastifyReply {
  return reply
    .header("Content-Type", "text/javascript; charset=utf-8")
    .header("X-Content-Type-Options", "nosniff")
    .header("Cache-Control", "no-cache")
    .send(source);
}

export function registerWebRoutes(server: FastifyInstance): void {
  server.get("/assets/auth.js", async (_request, reply) => script(reply, AUTH_SCRIPT));
  server.get("/assets/home.js", async (_request, reply) => script(reply, HOME_SCRIPT));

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
        // The script drops the token from the address bar and history.
        return page(
          reply,
          result.reason === "not_allowed" ? 403 : 401,
          result.reason === "not_allowed"
            ? `<p>你沒有使用這個服務的權限。</p>
<script src="../assets/auth.js"></script>`
            : `<p>登入失敗。請在 Discord 對 bot 重新傳送 <code>!login-__PLUGIN_KEY__</code>。</p>
<script src="../assets/auth.js"></script>`,
        );
      }
      const session = signSession(config.sessionSecret, result.userId);
      // The script keeps the session in the browser and moves to a URL
      // without the token right away, so it never stays in the history
      // or a Referer.
      return page(
        reply,
        200,
        `<p id="login" data-session="${escapeHtml(session)}">登入中…</p>
<script src="../assets/auth.js"></script>`,
      );
    },
  );

  server.get("/api/me", async (request, reply) => {
    const session = sessionFromHeader(
      config.sessionSecret,
      request.headers.authorization,
    );
    if (!session) return reply.code(401).send({ error: "unauthorized" });
    // A session outlives a change of who may log in: check again on
    // every request, so taking someone off the list locks them out.
    if (!mayLogIn(config.allowedLogins, session.userId)) {
      return reply.code(403).send({ error: "not_allowed" });
    }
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
<script src="assets/home.js"></script>`,
    ),
  );
}

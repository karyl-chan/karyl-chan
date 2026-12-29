// The pages' scripts, served as files of their own (see src/web.ts).
//
// The bot serves this service under /plugin/__PLUGIN_KEY__/ and adds its
// own strict Content-Security-Policy (`script-src 'self'`) to a response
// that sends none, so an inline <script> would never run there. A script
// loaded from this service's own origin runs under both that policy and
// the one these pages send themselves. Values a page hands its script go
// in `data-*` attributes, never into the script text.

const SESSION_STORAGE_KEY = "__PLUGIN_KEY__.session";

/** /auth/karyl: keep the session, then leave the URL that carries the token. */
export const AUTH_SCRIPT = `"use strict";
(() => {
  const home = new URL("../", location.href);
  const login = document.getElementById("login");
  const session = login && login.dataset.session;
  if (session) {
    localStorage.setItem(${JSON.stringify(SESSION_STORAGE_KEY)}, session);
    // replace(): the URL with the token does not stay in the history.
    location.replace(home);
  } else {
    history.replaceState(null, "", home);
  }
})();
`;

/** The start page: who is logged in. */
export const HOME_SCRIPT = `"use strict";
(async () => {
  const key = ${JSON.stringify(SESSION_STORAGE_KEY)};
  const who = document.getElementById("who");
  const session = localStorage.getItem(key);
  const res = session
    ? await fetch("api/me", { headers: { Authorization: "Bearer " + session } })
    : null;
  if (!res || !res.ok) {
    localStorage.removeItem(key);
    who.textContent = "尚未登入：在 Discord 對 bot 傳送 !login-__PLUGIN_KEY__";
    return;
  }
  const me = await res.json();
  who.textContent = "已登入：" + me.userId + (me.admin ? "(admin)" : "");
})();
`;

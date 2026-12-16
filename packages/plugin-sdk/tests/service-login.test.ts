/**
 * createServiceLogin() against tokens shaped exactly like the bot's
 * Service Tokens (packages/bot/src/modules/web-core/jwt.service.ts):
 *   header  { alg: "EdDSA", typ: "karyl-service+jwt", kid }
 *   payload { sub, aud, iss, jti, exp }
 * with the key set served as the bot's /.well-known/jwks.json does.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createHmac,
  generateKeyPairSync,
  sign as cryptoSign,
  type KeyObject,
} from "node:crypto";
import {
  createServiceLogin,
  type ServiceLoginOptions,
} from "../src/service-login.js";

const ISSUER = "https://karyl.example";
const AUDIENCE = "hello";
const T0 = 1_800_000_000_000;

function b64u(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function makeKey(kid: string) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const jwk = publicKey.export({ format: "jwk" });
  return { kid, privateKey, jwk: { ...jwk, kid, alg: "EdDSA", use: "sig" } };
}

function sign(
  privateKey: KeyObject,
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
): string {
  const h = b64u(JSON.stringify(header));
  const p = b64u(JSON.stringify(payload));
  const s = b64u(cryptoSign(null, Buffer.from(`${h}.${p}`), privateKey));
  return `${h}.${p}.${s}`;
}

function setup(over: Partial<ServiceLoginOptions> = {}) {
  const key = makeKey("k1");
  const jwks = { keys: [key.jwk] as Record<string, unknown>[] };
  let clock = T0;
  const fetched: string[] = [];
  const fakeFetch = (async (url: string | URL) => {
    fetched.push(String(url));
    return new Response(JSON.stringify(jwks), {
      status: 200,
      headers: { "content-type": "application/jwk-set+json" },
    });
  }) as typeof fetch;
  const login = createServiceLogin({
    audience: AUDIENCE,
    issuer: ISSUER,
    now: () => clock,
    fetch: fakeFetch,
    ...over,
  });
  let n = 0;
  const token = (
    claims: Record<string, unknown> = {},
    header: Record<string, unknown> = {},
    signer: KeyObject = key.privateKey,
  ) =>
    sign(
      signer,
      { alg: "EdDSA", typ: "karyl-service+jwt", kid: key.kid, ...header },
      {
        sub: "123456789012345678",
        aud: AUDIENCE,
        iss: ISSUER,
        jti: `jti-${++n}`,
        exp: Math.floor(clock / 1000) + 120,
        ...claims,
      },
    );
  return {
    login,
    token,
    key,
    jwks,
    fetched,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

async function refusedAs(
  login: ReturnType<typeof createServiceLogin>,
  token: string,
  reason = "invalid",
) {
  const result = await login.verify(token);
  assert.equal(result.ok, false, "expected a refusal");
  if (!result.ok) assert.equal(result.reason, reason, result.detail);
  return result;
}

describe("createServiceLogin", () => {
  it("accepts a good token exactly once", async () => {
    const { login, token } = setup();
    const t = token();
    const first = await login.verify(t);
    assert.deepEqual(first, {
      ok: true,
      userId: "123456789012345678",
      jti: "jti-1",
      expiresAt: (Math.floor(T0 / 1000) + 120) * 1000,
    });
    const again = await refusedAs(login, t);
    assert.match(again.ok ? "" : again.detail, /jti/);
  });

  it("refuses a replayed jti even in a different token", async () => {
    const { login, token } = setup();
    assert.equal((await login.verify(token({ jti: "same" }))).ok, true);
    await refusedAs(login, token({ jti: "same" }));
  });

  it("refuses a wrong alg", async () => {
    const { login, token } = setup();
    await refusedAs(login, token({}, { alg: "none" }));
    await refusedAs(login, token({}, { alg: "HS256" }));
  });

  it("refuses an HMAC token keyed with the public key (alg confusion)", async () => {
    const { login, key } = setup();
    const h = b64u(JSON.stringify({ alg: "HS256", typ: "karyl-service+jwt", kid: key.kid }));
    const p = b64u(
      JSON.stringify({ sub: "1", aud: AUDIENCE, iss: ISSUER, jti: "x", exp: T0 / 1000 + 60 }),
    );
    const s = createHmac("sha256", String(key.jwk.x)).update(`${h}.${p}`).digest("base64url");
    await refusedAs(login, `${h}.${p}.${s}`);
  });

  it("refuses a wrong typ (the bot's admin login tokens share the key)", async () => {
    const { login, token } = setup();
    await refusedAs(login, token({}, { typ: "JWT" }));
    await refusedAs(login, token({}, { typ: undefined }));
  });

  it("refuses a token without a kid, or with an unknown one", async () => {
    const { login, token } = setup();
    await refusedAs(login, token({}, { kid: undefined }));
    await refusedAs(login, token({}, { kid: "nope" }));
  });

  it("refuses a wrong aud", async () => {
    const { login, token } = setup();
    await refusedAs(login, token({ aud: "other" }));
    await refusedAs(login, token({ aud: undefined }));
  });

  it("refuses a wrong iss", async () => {
    const { login, token } = setup();
    await refusedAs(login, token({ iss: "https://evil.example" }));
    await refusedAs(login, token({ iss: undefined }));
  });

  it("refuses an expired token, allowing a few seconds of skew", async () => {
    const { login, token, advance } = setup();
    const t = token();
    const t2 = token();
    advance(120_000 + 3_000);
    assert.equal((await login.verify(t)).ok, true, "within the skew");
    advance(5_000);
    await refusedAs(login, t2);
    await refusedAs(login, token({ exp: undefined }));
  });

  it("refuses a bad signature, a foreign key and malformed tokens", async () => {
    const { login, token } = setup();
    const other = makeKey("k1");
    await refusedAs(login, token({}, {}, other.privateKey));
    const [h, p] = token().split(".");
    await refusedAs(login, `${h}.${p}.AAAA`);
    await refusedAs(login, "garbage");
    await refusedAs(login, "");
    await refusedAs(login, "a.b.c");
  });

  it("refuses a token without sub or jti", async () => {
    const { login, token } = setup();
    await refusedAs(login, token({ sub: undefined }));
    await refusedAs(login, token({ jti: undefined }));
  });

  it("says when the issuer is not configured", async () => {
    for (const issuer of [undefined, null, "", "  "]) {
      const { login, token } = setup({ issuer });
      await refusedAs(login, token(), "issuer_not_configured");
    }
  });

  it("says when the user is not allowed, without using up the jti", async () => {
    const list = setup({ allow: ["999"] });
    const t = list.token();
    await refusedAs(list.login, t, "not_allowed");
    assert.equal((await list.login.verify(list.token({ sub: "999" }))).ok, true);

    let open = false;
    const fn = setup({ allow: () => open });
    const t2 = fn.token();
    await refusedAs(fn.login, t2, "not_allowed");
    open = true;
    assert.equal((await fn.login.verify(t2)).ok, true);
  });

  it("ignores a trailing slash on the configured issuer", async () => {
    const { login, token } = setup({ issuer: `${ISSUER}/` });
    assert.equal((await login.verify(token())).ok, true);
  });

  it("fetches <issuer>/.well-known/jwks.json, caches it, and refetches once on a rotated key", async () => {
    const s = setup();
    assert.equal((await s.login.verify(s.token())).ok, true);
    assert.equal((await s.login.verify(s.token())).ok, true);
    assert.deepEqual(s.fetched, [`${ISSUER}/.well-known/jwks.json`]);

    // The bot rotates: new key k2 joins the set.
    const k2 = makeKey("k2");
    s.jwks.keys.push(k2.jwk);
    s.advance(11_000);
    assert.equal(
      (await s.login.verify(s.token({}, { kid: "k2" }, k2.privateKey))).ok,
      true,
    );
    assert.equal(s.fetched.length, 2);

    // A made-up kid right after cannot make it fetch again (cooldown).
    await refusedAs(s.login, s.token({}, { kid: "made-up" }));
    assert.equal(s.fetched.length, 2);
  });

  it("does not throw when the key set cannot be read", async () => {
    const { login, token } = setup({
      fetch: (async () => {
        throw new Error("ECONNREFUSED");
      }) as typeof fetch,
    });
    const result = await refusedAs(login, token());
    assert.match(result.ok ? "" : result.detail, /key set unavailable/);
  });

  it("uses an injected replay store", async () => {
    const claimed: [string, number][] = [];
    const { login, token } = setup({
      replayStore: {
        claim: async (jti, exp) => {
          claimed.push([jti, exp]);
          return claimed.length === 1;
        },
      },
    });
    assert.equal((await login.verify(token())).ok, true);
    await refusedAs(login, token());
    assert.equal(claimed.length, 2);
    assert.ok(claimed[0][1] >= T0 + 120_000, "kept at least until exp");
  });

  it("requires an audience", () => {
    assert.throws(() => createServiceLogin({ audience: "", issuer: ISSUER }), /audience/);
  });
});

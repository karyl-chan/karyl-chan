# Changelog

## [1.3.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v1.2.0...plugin-sdk-v1.3.0) (2026-12-29)


### Features

* **bot:** plugins can declare a cookie session an admin grants ([4f64ac9](https://github.com/karyl-chan/karyl-chan/commit/4f64ac9842b4044198c41000439709167e1670e0))
* **plugin-sdk:** accept login.access in karyl-service.json ([2beca2f](https://github.com/karyl-chan/karyl-chan/commit/2beca2f3ce80ddee408ae71da54855a0872dd463))
* **plugin-sdk:** createServiceLogin and the karyl-service.json schema ([a4ad47a](https://github.com/karyl-chan/karyl-chan/commit/a4ad47a37afae88858c164deb4e2e6cc4d0a19f5)), closes [#290](https://github.com/karyl-chan/karyl-chan/issues/290)
* provisioning channel, plugin cookie session, service login and shared DNS lookup (ADP Work [#8](https://github.com/karyl-chan/karyl-chan/issues/8)) ([61cc420](https://github.com/karyl-chan/karyl-chan/commit/61cc420f170c7bbfcc96fbf8e5953b89c86e759f))


### Bug Fixes

* make build and tests pass on Windows runners (ADP [#13](https://github.com/karyl-chan/karyl-chan/issues/13)) ([7b2831e](https://github.com/karyl-chan/karyl-chan/commit/7b2831e7e5646c4c947f79a14892c2c2a495efe8))
* plugin template login behind the bot proxy, onReady JSON bodies and SDK publish wait (ADP [#21](https://github.com/karyl-chan/karyl-chan/issues/21), [#22](https://github.com/karyl-chan/karyl-chan/issues/22), [#23](https://github.com/karyl-chan/karyl-chan/issues/23)) ([073ee1a](https://github.com/karyl-chan/karyl-chan/commit/073ee1aac84c88262b18d20baebae160f980102b))
* **plugin-sdk:** give onReady routes parsed JSON bodies ([92b9bd7](https://github.com/karyl-chan/karyl-chan/commit/92b9bd7f0e19bca01757ff4ac2aa6df1987e8a27))

## [1.2.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v1.1.0...plugin-sdk-v1.2.0) (2026-11-13)


### Features

* **bot:** behaviors answer later, attach files, DM others and run plugin actions ([5b17a05](https://github.com/karyl-chan/karyl-chan/commit/5b17a05958513760bfc74872209d23e0cd10dc43))
* **plugin-sdk:** let plugins define behavior actions ([4a99a35](https://github.com/karyl-chan/karyl-chan/commit/4a99a356dc87750f09cb09b04d6290c6e343cdaf)), closes [#201](https://github.com/karyl-chan/karyl-chan/issues/201)
* **plugin-sdk:** type a behavior reply's attachments ([8b9e02f](https://github.com/karyl-chan/karyl-chan/commit/8b9e02f3c37c1ef92f9e36194b241476ee62c5fa)), closes [#197](https://github.com/karyl-chan/karyl-chan/issues/197)
* **plugin-sdk:** type a behavior reply's direct messages ([0b91b9b](https://github.com/karyl-chan/karyl-chan/commit/0b91b9bbaab1fcfbd361b21ed4264f2e3aaffbae)), closes [#202](https://github.com/karyl-chan/karyl-chan/issues/202)
* **plugin-sdk:** type the behavior callback token and the defer reply ([f5d6d51](https://github.com/karyl-chan/karyl-chan/commit/f5d6d51e910a5e103c3a124e4720e4f425a16775)), closes [#198](https://github.com/karyl-chan/karyl-chan/issues/198)
* **plugin-sdk:** type the callback token on message-trigger payloads ([96659cb](https://github.com/karyl-chan/karyl-chan/commit/96659cb49c98da657a958a2ea33506f08a520ad7)), closes [#200](https://github.com/karyl-chan/karyl-chan/issues/200)


### Bug Fixes

* **bot:** register track-3 plugin commands for manifests without schema_version ([69a71cb](https://github.com/karyl-chan/karyl-chan/commit/69a71cb12c612dcf9aa9adfe98b6fa0563e1b282))
* **plugin-sdk:** keep the receiver declarations whole and harden behavior actions ([b659d72](https://github.com/karyl-chan/karyl-chan/commit/b659d7264b193d400cc86324a1844718b0ca7fdc)), closes [#201](https://github.com/karyl-chan/karyl-chan/issues/201)
* **plugin-sdk:** recognise a refused behavior action reply by the error itself ([9bd7d03](https://github.com/karyl-chan/karyl-chan/commit/9bd7d03dc11dd251805c67cb4e6665eaffb50949)), closes [#201](https://github.com/karyl-chan/karyl-chan/issues/201)

## [1.1.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v1.0.0...plugin-sdk-v1.1.0) (2026-11-06)


### Features

* **plugin-sdk:** add the behavior-receiver subpath for webhook receivers ([7fda298](https://github.com/karyl-chan/karyl-chan/commit/7fda29898ab51bbfba9eeac70c104d69200e18eb))


### Bug Fixes

* **plugin-wire:** refuse a name shared by a plugin command and a feature command ([75bbd62](https://github.com/karyl-chan/karyl-chan/commit/75bbd62a171b2acefcf3d98f4b6dcf53f8363d26)), closes [#142](https://github.com/karyl-chan/karyl-chan/issues/142)

## [1.0.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.16.0...plugin-sdk-v1.0.0) (2026-10-15)


### Features

* **plugin-sdk:** declare stable 1.0 public surface ([9a33fd8](https://github.com/karyl-chan/karyl-chan/commit/9a33fd864aedc2be74313f2e26f24fe311c734cc))
* **plugin-sdk:** declare stable 1.0 public surface ([08d4ed2](https://github.com/karyl-chan/karyl-chan/commit/08d4ed256e2d93096cbfd34a5d759def0580f5f0))

## [0.16.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.15.1...plugin-sdk-v0.16.0) (2026-10-15)


### Features

* **plugin-sdk:** gate releases on maintained consumers ([#82](https://github.com/karyl-chan/karyl-chan/issues/82)) ([078815e](https://github.com/karyl-chan/karyl-chan/commit/078815e56110f64599af8d6b19a660509edaaa39))

## [0.15.1](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.15.0...plugin-sdk-v0.15.1) (2026-10-14)


### Miscellaneous Chores

* **plugin-sdk:** Synchronize plugin-platform versions

## [0.15.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.14.0...plugin-sdk-v0.15.0) (2026-10-14)


### Features

* **create-karyl-plugin:** prove public golden path ([#77](https://github.com/karyl-chan/karyl-chan/issues/77)) ([3455a01](https://github.com/karyl-chan/karyl-chan/commit/3455a01c2e7a0ac1627f067b2a7da3ba7d0550d2))


### Bug Fixes

* **plugin-platform:** negotiate event transport ([#75](https://github.com/karyl-chan/karyl-chan/issues/75)) ([8d204cf](https://github.com/karyl-chan/karyl-chan/commit/8d204cfa60d143b97213d326696e72db0e6d6252))
* **plugin-sdk:** fail closed until plugin readiness ([#71](https://github.com/karyl-chan/karyl-chan/issues/71)) ([9d171f3](https://github.com/karyl-chan/karyl-chan/commit/9d171f3fef6d0cd8c8b0260d942e2e442d36bc1e))

## [0.14.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.13.0...plugin-sdk-v0.14.0) (2026-08-07)


### Features

* **plugin-sdk:** declare the payload fields the bot already sends ([0a2b996](https://github.com/karyl-chan/karyl-chan/commit/0a2b996585bb6e12cfad5ca43a2be29ed1fdfbcd))

## [0.13.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.12.1...plugin-sdk-v0.13.0) (2026-07-29)


### Features

* **plugin-sdk:** declare sub_command_group + member.permissions on dispatch payloads ([#33](https://github.com/karyl-chan/karyl-chan/issues/33)) ([997cc5f](https://github.com/karyl-chan/karyl-chan/commit/997cc5f8aa8c1e353dcfb65612a1dcf65b796e4c))
* **plugin-sdk:** stand up plugin-wire + vendor it into dist ([#34](https://github.com/karyl-chan/karyl-chan/issues/34)) ([03ec922](https://github.com/karyl-chan/karyl-chan/commit/03ec922a473df5724ede67aae55e4ee25891403e))

## [0.12.1](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.12.0...plugin-sdk-v0.12.1) (2026-06-18)


### Bug Fixes

* **plugin-sdk:** reject consecutive slashes in defineWebUI managePath ([e95a9d5](https://github.com/karyl-chan/karyl-chan/commit/e95a9d56d049ba636326548b0ee65d932a5e379e))

## [0.12.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.11.2...plugin-sdk-v0.12.0) (2026-06-18)


### Features

* **plugin-sdk:** add web_ui manifest field + defineWebUI helper ([471cf78](https://github.com/karyl-chan/karyl-chan/commit/471cf78eb4b18e25f1e91e2512d3363152d45212))

## [0.11.2](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.11.1...plugin-sdk-v0.11.2) (2026-06-17)


### Bug Fixes

* **plugin-sdk:** restore claims from stored bearer on tab reload ([8e6e382](https://github.com/karyl-chan/karyl-chan/commit/8e6e38260e4e62aa9336c14df66ecde6d8537715))

## [0.11.1](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.11.0...plugin-sdk-v0.11.1) (2026-06-14)


### Bug Fixes

* **plugin-sdk:** declare the 5 events the bot dispatches as canonical Events ([c553ed3](https://github.com/karyl-chan/karyl-chan/commit/c553ed324849a35b0d21fb3f2b2f5202540c0870))

## [0.11.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.10.1...plugin-sdk-v0.11.0) (2026-06-14)


### Features

* **bot,sdk:** guild-feature event reach enforcement + 3-tier RPC gate (PM-8) ([aa5ef2a](https://github.com/karyl-chan/karyl-chan/commit/aa5ef2a0d737dd956317531ba0b4304bac88db9c))

## [0.10.1](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.10.0...plugin-sdk-v0.10.1) (2026-06-11)


### Bug Fixes

* **bot,sdk:** dispatch-health streak semantics — probe isolation, breaker noise, 400 trust ([019a03f](https://github.com/karyl-chan/karyl-chan/commit/019a03f05d4d642c992edee3d84773769d0e1cff))
* **bot,sdk:** reply_to ping opt-out holes — snake_case, explicit allowlists, SDK types ([3f43a7e](https://github.com/karyl-chan/karyl-chan/commit/3f43a7eb1b4c9c9b769e4eb0cf92bc52dfcc96d1))

## [0.10.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.9.0...plugin-sdk-v0.10.0) (2026-06-10)


### Features

* **bot,plugin-sdk:** name the awaiting-register failure state everywhere (PM-7.6) ([d034865](https://github.com/karyl-chan/karyl-chan/commit/d03486539f12e542360a8f4ef4d45479bd00fe2c))
* **bot:** pr-3.1 plugin dynamic registration — address TTL + multi-endpoint + graceful deregister ([a4aa980](https://github.com/karyl-chan/karyl-chan/commit/a4aa9801fad91b4a621594294020d2fa373d34e9))
* **plugin-sdk:** add timeouts to lifecycle fetches (PM-7.2) ([92095f2](https://github.com/karyl-chan/karyl-chan/commit/92095f25b0d88dfe068eed6aef49f4942db94e61))
* **sdk:** create-karyl-plugin scaffold + SDK task guides (PM-5) ([bdac16e](https://github.com/karyl-chan/karyl-chan/commit/bdac16eeab308b923ef13e7f05eebbab0355507a))
* **sdk:** pr-1.1 redis-streams consumer (XREADGROUP) + DLQ ([8d5c75e](https://github.com/karyl-chan/karyl-chan/commit/8d5c75e1b5a54e40fdda1a5a3fd850a8e067638c))
* **sdk:** pr-1.3 surface consumer lag + DLQ rate through metrics ([20938e7](https://github.com/karyl-chan/karyl-chan/commit/20938e777a71d50834043c945674e3ff41cdaca8))
* **security:** add a nonce to the bot↔plugin/webhook HMAC scheme ([a9459df](https://github.com/karyl-chan/karyl-chan/commit/a9459dfb3b04b1b307c430988de6ee79a100f43d))


### Bug Fixes

* **plugin-sdk:** ctx.sendModal returns false on bot rejection instead of throwing ([0102848](https://github.com/karyl-chan/karyl-chan/commit/01028486562696683fa2c9aa368483952ffeeef8))
* **plugin-sdk:** gate callBotRpc network-error retry by idempotency ([7e5d3b5](https://github.com/karyl-chan/karyl-chan/commit/7e5d3b56565dc17e46a5e1fad9ae15cfcc1e0cb5))
* **plugin-sdk:** make verifyWebhookToken an exact compare (was NUL-blind) ([e8eb2c0](https://github.com/karyl-chan/karyl-chan/commit/e8eb2c0ebd2f55e0a5f1b0c58eb4eff70318a9d8))
* **plugin-sdk:** repair ctx.discord.members.get to match the bot's API ([04bd934](https://github.com/karyl-chan/karyl-chan/commit/04bd934c29c13ea4c2f0ddfe3d88187dd1a96ed4))

## [0.9.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.8.0...plugin-sdk-v0.9.0) (2026-05-28)


### Features

* **sdk:** me/kv/auth typed facades + auto-derived scopes + sub-reasons ([5c757e2](https://github.com/karyl-chan/karyl-chan/commit/5c757e28ea15272012d93930fbd4e1ab7eb10c5e))


### Bug Fixes

* **sdk, bot:** accept both snake_case + camelCase localization fields ([0e88ae1](https://github.com/karyl-chan/karyl-chan/commit/0e88ae1ad8ed41c9f0d615e6719551067431d9f8))

## [0.8.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.7.0...plugin-sdk-v0.8.0) (2026-05-28)


### Features

* **sdk, bot:** forward descriptionLocalizations / nameLocalizations end-to-end ([c151367](https://github.com/karyl-chan/karyl-chan/commit/c151367080fd501bd579d74539d0e1b37fa3d279))

## [0.7.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.6.1...plugin-sdk-v0.7.0) (2026-05-28)


### Features

* **bot/i18n, sdk:** convert voice/rcon/todo/picture-only + add ctx.locale ([8180df1](https://github.com/karyl-chan/karyl-chan/commit/8180df11cfc3a6e104399f1e9d3f2463a94655a8))

## [0.6.1](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.6.0...plugin-sdk-v0.6.1) (2026-05-26)


### Code Cleanup

* **plugin-sdk:** drop `GuildFeatureDefinition.overviewMetrics` and the matching manifest field. No real consumer ever declared it, the bot side never read it, and no admin UI surface displayed it — it was vestigial scaffolding from an early observability sketch.
* **plugin-sdk:** drop `PluginClientOptions.heartbeatIntervalMs`. The bot's `/api/plugins/register` response already carries the canonical cadence; no plugin ever needed to override it.

Both removals are non-breaking — the fields were optional and no callsite set them.

## [0.6.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.5.0...plugin-sdk-v0.6.0) (2026-05-26)


### ⚠ BREAKING CHANGES

* **plugin-sdk/web:** `bootstrapPluginSession` no longer reads `?surface=` from the URL or accepts `surfaces` / `surfaceFromClaims` options. Surface routing is the SPA's concern, not the SDK's — plugins that need surface routing should read the param (or any other signal) themselves and decide what to pass to bootstrap.
* **plugin-sdk/web:** `BootstrapOptions.surfaces` and `BootstrapOptions.surfaceFromClaims` are removed; replaced by a single boolean `exchangeJwt` knob. `exchangeJwt: true` triggers the `/api/manage/exchange` flow and uses the returned access + refresh pair; `false` (default) uses the boot JWT directly as a bearer with no refresh.
* **plugin-sdk/web:** `SessionHandle.mode` (`"session" | "manage" | "none"`) is replaced by `SessionHandle.isAuthenticated: boolean` + `SessionHandle.hasRefreshPair: boolean`. `requestedMode` and `surface` properties are gone — call sites that need a surface should track it themselves.
* **plugin-sdk/web:** `AuthState.setSessionToken` / `setManageTokens` / `getMode` / `getSessionToken` / `hasUsableRefresh` / `onModeChange` renamed to `setBearer` / `setBearerPair` / `isAuthenticated` / `getStoredBearer` / `hasRefreshPair` / `onAuthChange`. `AuthMode` type and `ManageTokens` interface dropped (`BearerPair` replaces the latter).
* **plugin-sdk/web:** Exported helper renamed `exchangeManageJwt` → `exchangeJwtForPair` and Sessionstorage key prefix changed from `<key>:session` / `<key>:manage` to `<key>:bearer` / `<key>:pair`. Existing tab sessions invalidate on upgrade (one-shot re-auth).

### Why

The 0.5 API conflated three orthogonal axes — token kind (single bearer vs access+refresh pair), auth-state vocabulary (whether to call the credential "session" or "manage"), and surface routing (where the SPA should mount) — into one `mode: 'session' | 'manage'` flag plus a `surfaces` map plus a `surfaceFromClaims` resolver. The bot-side vocabulary ("session" / "manage") leaked into the client API even though the SDK has no business knowing what authz role the plugin server attaches to its tokens. 0.6 decomposes the API into the single decision the SDK actually cares about: should the bootstrap call `/api/manage/exchange` or not?

## [0.5.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.4.0...plugin-sdk-v0.5.0) (2026-05-26)


### Features

* **plugin-sdk:** `bootstrapPluginSession` accepts `surfaceFromClaims` to derive the surface from the JWT instead of the URL `?surface=` param. Plugins whose link URLs only carry `?token=` (and embed the manage-vs-session distinction in the token's capabilities) can now drop their hand-rolled `decodeJwt` / `exchangeManageJwt` / `loadStored*` plumbing without forcing the bot side to also start emitting `?surface=` query params. URL `?surface=` still wins when present, so existing call sites keep working unchanged.

## [0.4.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.3.0...plugin-sdk-v0.4.0) (2026-05-26)


### ⚠ BREAKING CHANGES

* **plugin-sdk:** `manifest.sdk_version` is now auto-stamped from the SDK's own package.json — plugins that set it manually no longer need to.
* **plugin-sdk:** SDK now owns the `/events` route and `eventHandlers` is declared via plugin config; the previous hand-rolled `app.post('/events', ...)` route in plugins has been removed.
* **plugin-sdk:** typed RPC facade replaces raw `callBotRpc(...)`; plugins should migrate to `ctx.discord.*` and `ctx.voice.*` for compile-time-checked method names + payload shapes.

### Features

* **plugin-sdk:** auto-retry callBotRpc on 503/429/network ([5d6a4b0](https://github.com/karyl-chan/karyl-chan/commit/5d6a4b0))
* **plugin-sdk:** expose discord/voice on StartedPlugin too ([6532191](https://github.com/karyl-chan/karyl-chan/commit/6532191))
* **plugin-sdk:** export createPluginRpc + RpcCaller / PluginRpc types ([5fcef4f](https://github.com/karyl-chan/karyl-chan/commit/5fcef4f))
* **plugin-sdk:** SDK owns /events route + eventHandlers config ([7d7ed36](https://github.com/karyl-chan/karyl-chan/commit/7d7ed36))
* **plugin-sdk:** stamp sdk_version onto every manifest ([159ac9c](https://github.com/karyl-chan/karyl-chan/commit/159ac9c))
* **plugin-sdk:** typed RPC facade ctx.discord / ctx.voice ([8530d0a](https://github.com/karyl-chan/karyl-chan/commit/8530d0a))


### Documentation

* **plugin-sdk:** document L-1..L-4 lockdown surface ([beff6d4](https://github.com/karyl-chan/karyl-chan/commit/beff6d4))

## [0.3.0](https://github.com/karyl-chan/karyl-chan/compare/plugin-sdk-v0.2.0...plugin-sdk-v0.3.0) (2026-05-26)


### Features

* **bot, sdk, plugin-example:** users.get RPC for guildless user lookup ([e55362d](https://github.com/karyl-chan/karyl-chan/commit/e55362d10fc6d0e6056886e4868ed9d7cfa99404))
* **bot, sdk:** SDK audit cleanup — 8 outdated docs / questionable designs ([92dbef3](https://github.com/karyl-chan/karyl-chan/commit/92dbef3206894bc5ae33489ef7bba1b0004d43e9))
* **bot, sdk:** Workpack B-1 — bot RPC補完 (11 endpoints + voice listenerIds) ([96216e1](https://github.com/karyl-chan/karyl-chan/commit/96216e1e6c572d414aa70b09d35e2b42e54aa849))
* **bot,sdk:** defer reads default_ephemeral; mismatch via DELETE [@original](https://github.com/original) ([58e24cf](https://github.com/karyl-chan/karyl-chan/commit/58e24cfef1cee80513ff41e40b452c46ac17ee2b))
* **plugin-sdk:** add /web subpath with browser-side plugin SPA helpers ([51e2119](https://github.com/karyl-chan/karyl-chan/commit/51e2119c873fda2ee61abbb807e0bff40e4824ee))
* **sdk, bot:** Workpack A — discord-api-types + modal + select + autocomplete ([f805612](https://github.com/karyl-chan/karyl-chan/commit/f805612ca1bffe3ed589cbc32269175d4b56c3f6))
* **sdk, bot:** Workpack D — Web SDK bootstrap + config schema constraints + validator ([dda613f](https://github.com/karyl-chan/karyl-chan/commit/dda613f470199833a96c127f9e108880b92861a4))
* **sdk, plugin-example:** Workpack C — auto-inject me.log/me.metrics scopes + reference demo ([f473314](https://github.com/karyl-chan/karyl-chan/commit/f473314b613a8e78f59d3339b85f3061c175b7f4))
* **sdk:** Workpack C — lifecycle hooks + observability surface ([06d538c](https://github.com/karyl-chan/karyl-chan/commit/06d538cd486c74df507844e8a3b57a4cfadc8475))


### Bug Fixes

* build-verification fixups after UI extraction ([73e48e8](https://github.com/karyl-chan/karyl-chan/commit/73e48e808ca4009abd9a8baf00cc871c33e5e57c))
* **sdk, bot, plugin-example:** Workpack D review findings — timer leak + silent-denied + reserved-params + sentinel bypass ([c6e48f3](https://github.com/karyl-chan/karyl-chan/commit/c6e48f315bce08f57077bd96d143ff40f07a12a5))
* **sdk, bot:** address Workpack A review findings ([fdae6cc](https://github.com/karyl-chan/karyl-chan/commit/fdae6cc6ef68fdeaf750cf283ed962dc9c40e743))
* **sdk, bot:** Workpack A — round 2 review findings ([9c09cc2](https://github.com/karyl-chan/karyl-chan/commit/9c09cc2dccd41c9cb5781689a1e00ec77d65e6c9))
* **sdk, bot:** Workpack C review findings — histogram drain + lifecycle IIFE rejection ([dabc42b](https://github.com/karyl-chan/karyl-chan/commit/dabc42bf9c9896f2a4b7917f9b0fb54f7950484f))
* **sdk, plugin-example:** address Phase 6 review findings ([0d4d3ee](https://github.com/karyl-chan/karyl-chan/commit/0d4d3eecade3775ee09dccf349639db0ce13451a))

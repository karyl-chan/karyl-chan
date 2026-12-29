# Changelog

## [1.3.0](https://github.com/karyl-chan/karyl-chan/compare/create-karyl-plugin-v1.2.0...create-karyl-plugin-v1.3.0) (2026-12-29)


### Features

* **create-karyl-plugin:** scaffold services that follow the service contract ([0da6c3c](https://github.com/karyl-chan/karyl-chan/commit/0da6c3c234fe98c666a1bf07b9eeab0a0f1633ac)), closes [#290](https://github.com/karyl-chan/karyl-chan/issues/290)
* provisioning channel, plugin cookie session, service login and shared DNS lookup (ADP Work [#8](https://github.com/karyl-chan/karyl-chan/issues/8)) ([61cc420](https://github.com/karyl-chan/karyl-chan/commit/61cc420f170c7bbfcc96fbf8e5953b89c86e759f))


### Bug Fixes

* **create-karyl-plugin:** make the template's login work behind the bot proxy ([7224f39](https://github.com/karyl-chan/karyl-chan/commit/7224f393a5385c408272ebf1ce3a14ff76b39e01))
* plugin template login behind the bot proxy, onReady JSON bodies and SDK publish wait (ADP [#21](https://github.com/karyl-chan/karyl-chan/issues/21), [#22](https://github.com/karyl-chan/karyl-chan/issues/22), [#23](https://github.com/karyl-chan/karyl-chan/issues/23)) ([073ee1a](https://github.com/karyl-chan/karyl-chan/commit/073ee1aac84c88262b18d20baebae160f980102b))

## [1.2.0](https://github.com/karyl-chan/karyl-chan/compare/create-karyl-plugin-v1.1.0...create-karyl-plugin-v1.2.0) (2026-11-13)


### Miscellaneous Chores

* **create-karyl-plugin:** Synchronize plugin-platform versions

## [1.1.0](https://github.com/karyl-chan/karyl-chan/compare/create-karyl-plugin-v1.0.0...create-karyl-plugin-v1.1.0) (2026-11-06)


### Miscellaneous Chores

* **create-karyl-plugin:** Synchronize plugin-platform versions

## [1.0.0](https://github.com/karyl-chan/karyl-chan/compare/create-karyl-plugin-v0.16.0...create-karyl-plugin-v1.0.0) (2026-10-15)


### Miscellaneous Chores

* **create-karyl-plugin:** Synchronize plugin-platform versions

## [0.16.0](https://github.com/karyl-chan/karyl-chan/compare/create-karyl-plugin-v0.15.1...create-karyl-plugin-v0.16.0) (2026-10-15)


### Miscellaneous Chores

* **create-karyl-plugin:** Synchronize plugin-platform versions

## [0.15.1](https://github.com/karyl-chan/karyl-chan/compare/create-karyl-plugin-v0.15.0...create-karyl-plugin-v0.15.1) (2026-10-14)


### Bug Fixes

* **create-karyl-plugin:** add first-publish bootstrap ([#80](https://github.com/karyl-chan/karyl-chan/issues/80)) ([991022c](https://github.com/karyl-chan/karyl-chan/commit/991022cfd121ed84e338d82f54d50a9f64ddafc7))

## [0.15.0](https://github.com/karyl-chan/karyl-chan/compare/create-karyl-plugin-v0.14.0...create-karyl-plugin-v0.15.0) (2026-10-14)


### Features

* **create-karyl-plugin:** prove public golden path ([#77](https://github.com/karyl-chan/karyl-chan/issues/77)) ([3455a01](https://github.com/karyl-chan/karyl-chan/commit/3455a01c2e7a0ac1627f067b2a7da3ba7d0550d2))
* **create-karyl-plugin:** self-host compose + Dockerfile in the template (PM-7.7 follow-up) ([4f8b3b3](https://github.com/karyl-chan/karyl-chan/commit/4f8b3b31591b4eed7ae219bfcfa23e3fe2ca6906))
* **sdk:** create-karyl-plugin scaffold + SDK task guides (PM-5) ([bdac16e](https://github.com/karyl-chan/karyl-chan/commit/bdac16eeab308b923ef13e7f05eebbab0355507a))


### Bug Fixes

* **plugin-sdk:** fail closed until plugin readiness ([#71](https://github.com/karyl-chan/karyl-chan/issues/71)) ([9d171f3](https://github.com/karyl-chan/karyl-chan/commit/9d171f3fef6d0cd8c8b0260d942e2e442d36bc1e))

## 0.14.0 (2026-10-15)

### Features

- Bootstrap the TypeScript plugin scaffold at the matching plugin SDK version,
  with a command example, Docker assets, and setup-secret onboarding flow.

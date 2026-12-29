# Changelog

## [0.10.0](https://github.com/karyl-chan/karyl-chan/compare/ui-v0.9.0...ui-v0.10.0) (2026-12-29)


### Features

* **ui:** add AppCollapsible, a folding block with count and alert badges ([5ff88b5](https://github.com/karyl-chan/karyl-chan/commit/5ff88b574a38665e58900d6dbb74625c692ef569))
* **ui:** add AppContextMenu, a menu that opens at the pointer or an element ([b58272d](https://github.com/karyl-chan/karyl-chan/commit/b58272d1787855a07423faa9ce2a0a9145bd50d6))
* **ui:** add AppCopyButton, an icon-only copy button that says so beside it ([658d1f6](https://github.com/karyl-chan/karyl-chan/commit/658d1f674fddbe855d1b51e5ad2290ede400ffc6))
* **ui:** add AppDisabledReason to say why a button is disabled ([fe75edb](https://github.com/karyl-chan/karyl-chan/commit/fe75edb16b468dca770fb881a4c03d4eae6083ac))
* **ui:** add AppErrorNotice, an error that stays in place with a next step and folded details ([4982981](https://github.com/karyl-chan/karyl-chan/commit/498298177445b868f84a6beab388bec975c3aa2d))
* **ui:** add AppHelpTip, a ? button that opens an explanation ([fa29107](https://github.com/karyl-chan/karyl-chan/commit/fa29107448fb27956e2f5b36267b555d84930c17))
* **ui:** add AppHoverCard for hover and focus previews ([ecff8fe](https://github.com/karyl-chan/karyl-chan/commit/ecff8fe2b1972372fe49ad18fda762310f6ce5da))
* **ui:** add AppPendingFiles, AppAttachmentList and AppImageLightbox ([d8407bb](https://github.com/karyl-chan/karyl-chan/commit/d8407bbbbb130d5ea933d0c0e19e209951692699))
* **ui:** disabled reason, help tip, hover card, error notice, attachments, collapsible, copy button and context menu (ADP Work [#861](https://github.com/karyl-chan/karyl-chan/issues/861)) ([097a7f4](https://github.com/karyl-chan/karyl-chan/commit/097a7f4b22fbbf8dd999de6817c81d8c94695bc1))
* **ui:** let UserItem be the trigger of AppMenu and AppPopover ([0ac487c](https://github.com/karyl-chan/karyl-chan/commit/0ac487cccc3207aecbe6339023232f62c72f7aa4)), closes [#841](https://github.com/karyl-chan/karyl-chan/issues/841)

## [0.9.0](https://github.com/karyl-chan/karyl-chan/compare/ui-v0.8.0...ui-v0.9.0) (2026-12-27)


### Features

* **ui:** update Master UI to 2.6 and adapt the components ([d051c96](https://github.com/karyl-chan/karyl-chan/commit/d051c96c3827ae7d4785ddd7c0c32e6261292af0))

## [0.8.0](https://github.com/karyl-chan/karyl-chan/compare/ui-v0.7.0...ui-v0.8.0) (2026-12-27)


### Features

* **ui:** add an #append slot to the fields and notes to select options ([294ecef](https://github.com/karyl-chan/karyl-chan/commit/294ecefde76ed5a9ccd2626ba2f2e6b7a41b0ca6))
* **ui:** keep AppTabs as tabs on a phone ([315a96c](https://github.com/karyl-chan/karyl-chan/commit/315a96cb2ccd27e69dc0fa95fb20fa0e8e2934a2))
* **ui:** phone tabs, field #append slot, option notes and AppModal reopen fix (ADP [#20](https://github.com/karyl-chan/karyl-chan/issues/20)) ([b1a20ed](https://github.com/karyl-chan/karyl-chan/commit/b1a20edf87a359b9f4bf8ea30b92769c6b4ab9c7))


### Bug Fixes

* **ui:** keep AppModal open when it is shown again right after closing ([91c79ff](https://github.com/karyl-chan/karyl-chan/commit/91c79ff346334347960f175bed76ac52fd2ba53c))

## [0.7.0](https://github.com/karyl-chan/karyl-chan/compare/ui-v0.6.0...ui-v0.7.0) (2026-12-27)


### Features

* **ui:** use Master UI's own theme and design language ([ce779c0](https://github.com/karyl-chan/karyl-chan/commit/ce779c0e4ba847f83bd0e4ef3d1c9dfaef41f532))
* **ui:** use Master UI's own theme and lay out the gallery (ADP [#19](https://github.com/karyl-chan/karyl-chan/issues/19)) ([ba7bdf2](https://github.com/karyl-chan/karyl-chan/commit/ba7bdf2dff4ea1dcb63161754753ef8c9f1bb09c))


### Bug Fixes

* **deps:** bump vite to 6.4.6 for CVE-2026-140097 ([47c3888](https://github.com/karyl-chan/karyl-chan/commit/47c3888eb4d4c181f0b710c88d47274fa849380a))
* **deps:** bump vite to 6.4.6 for CVE-2026-140097 ([f89ec1b](https://github.com/karyl-chan/karyl-chan/commit/f89ec1b5701c468fe4d52e50839a91ab8cc91161))

## [0.6.0](https://github.com/karyl-chan/karyl-chan/compare/ui-v0.5.0...ui-v0.6.0) (2026-12-08)


### Features

* **ui:** rebuild @karyl-chan/ui on Master UI ([cda84ff](https://github.com/karyl-chan/karyl-chan/commit/cda84ff9987539d8e8466d4d25d29218f2a6b897))
* **ui:** rebuild @karyl-chan/ui on Master UI ([7938a59](https://github.com/karyl-chan/karyl-chan/commit/7938a59c657e75af013e9db898065cd6b96bccf8))
* **ui:** restore phone drawers and rebuild AppItemCard as a Master UI accordion ([0d9d3bb](https://github.com/karyl-chan/karyl-chan/commit/0d9d3bb3c492b6bdc2d3156dd1c5ba7c567ed166))
* **ui:** restore phone drawers and rebuild AppItemCard as a Master UI accordion ([9ddb9db](https://github.com/karyl-chan/karyl-chan/commit/9ddb9db939f507a690f55915af3ea4c7ffd90c4f))


### Bug Fixes

* **ui:** keep the phone sheet on screen when it opens ([6184bd9](https://github.com/karyl-chan/karyl-chan/commit/6184bd974c55a6ab0aaa7c5d1e1aeca309b59c2f))

## [0.5.0](https://github.com/karyl-chan/karyl-chan/compare/ui-v0.4.0...ui-v0.5.0) (2026-10-25)


### Features

* **ui:** accessibility fixes, AppProgress, toast types, virtual popover anchors ([6d8041d](https://github.com/karyl-chan/karyl-chan/commit/6d8041d66734cfb1cf34b94d164fd0a22a25db6f))
* **ui:** add AppProgress linear progress bar ([7a9c61b](https://github.com/karyl-chan/karyl-chan/commit/7a9c61b2718a314ea857b78c5344cb2e98b298b4))
* **ui:** keyboard-navigable AppTabs with tabpanel wiring ([64ee509](https://github.com/karyl-chan/karyl-chan/commit/64ee509bd9d0d754f10e7e0e2697d2b393097b8b))
* **ui:** success/warn toasts, per-toast duration and live-region roles ([2e77857](https://github.com/karyl-chan/karyl-chan/commit/2e77857683cf7db198133a0a0c30411d4ea0105a))


### Bug Fixes

* **ui:** define --font-mono and --unread-accent tokens ([2ae055a](https://github.com/karyl-chan/karyl-chan/commit/2ae055a1a80a90a0caa3f8de50b5254e94eb0efc))
* **ui:** make AppModal an accessible, stack-aware dialog ([aec4733](https://github.com/karyl-chan/karyl-chan/commit/aec473327ffbf20ae67d8fc7299d7050b1844679))
* **ui:** open uncontrolled AppPopover/AppSelect and accept virtual anchors ([b071674](https://github.com/karyl-chan/karyl-chan/commit/b0716743016b302cc8cf7a280ca66ba70638bd67))
* **ui:** settle a superseded confirm() with false ([d8b42fe](https://github.com/karyl-chan/karyl-chan/commit/d8b42fe713bb7be53a98a8f6af6d7bccbf6265d4))

## [0.4.0](https://github.com/karyl-chan/karyl-chan/compare/ui-v0.3.0...ui-v0.4.0) (2026-07-05)


### Features

* **ui:** AppTabs `variant="underline"` (aktest nav-strip style) ([99d9d34](https://github.com/karyl-chan/karyl-chan/commit/99d9d348ab815c4ba05c95bbf55cf4aee63387ea))
* **ui:** layout primitives — Stack, Cluster, Spacer + --space-* scale ([f7ff7dd](https://github.com/karyl-chan/karyl-chan/commit/f7ff7ddcda5fb671ead4bf38a67757d073d23306))

## [0.3.0](https://github.com/karyl-chan/karyl-chan/compare/ui-v0.2.0...ui-v0.3.0) (2026-06-11)


### ⚠ BREAKING CHANGES

* **ui:** AppModal now pads its body by default; slot content with its own outer padding will double-pad. Either remove the caller's wrapper padding or pass padding="0".

### Features

* **ui:** AppModal pads body by default via padding prop ([c6c0cdc](https://github.com/karyl-chan/karyl-chan/commit/c6c0cdc1d4a6eced05904f6858fbdf477697193f))

## [0.2.0](https://github.com/karyl-chan/karyl-chan/compare/ui-v0.1.0...ui-v0.2.0) (2026-05-27)


### Features

* **ui:** add AppBadge with dual tone/variant axes ([18783f1](https://github.com/karyl-chan/karyl-chan/commit/18783f121f9918be9f9ad9c7bccc1a813e5b287d))
* **ui:** add AppItemCard composite ([20a6e24](https://github.com/karyl-chan/karyl-chan/commit/20a6e244c8127c641b7e342af610cf016c8439a5))
* **ui:** add AppTextField and AppTextArea ([941e833](https://github.com/karyl-chan/karyl-chan/commit/941e833f6c0420ef739c486afce02ded06da4df2))
* **ui:** add AppToggle switch ([a269cd5](https://github.com/karyl-chan/karyl-chan/commit/a269cd56a919c86631825d803011faece9dd4a5a))
* **ui:** add useColorScheme composable with light/dark/system override ([694b2f2](https://github.com/karyl-chan/karyl-chan/commit/694b2f2cf73459a1e92a63f997ca07083f0f9128))
* **ui:** add UserAvatar / UserItem / UserCard with animated-asset support ([119a1d3](https://github.com/karyl-chan/karyl-chan/commit/119a1d39aab1717fc91344d2cf07fdc88c4d4230))
* **ui:** AppTextField honours v-model .number / .trim modifiers ([9c9705f](https://github.com/karyl-chan/karyl-chan/commit/9c9705fb7b169f7520213f0b53c70fd7d570b03f))
* **ui:** AppTextField/AppTextArea forward autofocus + required ([01479c7](https://github.com/karyl-chan/karyl-chan/commit/01479c783c2fbd95971195c280c5f32bd30338b4))
* **ui:** extract @karyl-chan/ui from bot frontend ([fce60e2](https://github.com/karyl-chan/karyl-chan/commit/fce60e288a331d4002fd53c6e89acaa9afd36f9f))


### Bug Fixes

* build-verification fixups after UI extraction ([73e48e8](https://github.com/karyl-chan/karyl-chan/commit/73e48e808ca4009abd9a8baf00cc871c33e5e57c))
* **sdk, plugin-example:** address Phase 6 review findings ([0d4d3ee](https://github.com/karyl-chan/karyl-chan/commit/0d4d3eecade3775ee09dccf349639db0ce13451a))
* **ui:** AppBadge icon sizing — drop unreliable :width ref, use 1em ([5268e4a](https://github.com/karyl-chan/karyl-chan/commit/5268e4a8beee6d8fc9b2245ca145b91149a9ac34))
* **ui:** AppButton drops empty label span for icon-only usage ([2342ba9](https://github.com/karyl-chan/karyl-chan/commit/2342ba9f3f5fab8b2808c567761485858b62185f))
* **ui:** AppTabs full-width root + suppress implicit vertical scroll ([ba5cfd2](https://github.com/karyl-chan/karyl-chan/commit/ba5cfd21b7569d799a6f4e6532638777d943ae3f))
* **ui:** move .npmignore under src so files-whitelist honors it ([8375130](https://github.com/karyl-chan/karyl-chan/commit/8375130110e5edcfdfc7ca0289dcb4c010e4ab90))

// @karyl-chan/ui — shared Vue UI for the karyl-chan bot frontend and plugin webuis, built on Master UI's
// native markup, CSS and default theme (https://github.com/master-co/ui).
//
// The styles are plain CSS, precompiled at build time; import them once near the app root, in this order:
//   import "@karyl-chan/ui/base.css"; // Master CSS preset base (reset, typography)
//   import "@karyl-chan/ui/ui.css";   // Master UI's theme and every component and layout
// Consumers do not need Master CSS themselves. Any page may also write any Master UI component's markup directly
// (`btn btn-primary`, `badge`, `switch`, `kanban` …); the ones that need a script take it from
// `@karyl-chan/ui/behaviors`, attached with `useBehavior`. See README.md.

// ── Layout primitives ────────────────────────────────────────────────────
// Own the space BETWEEN elements so views don't hand-author flex+gap or per-element margins. `gap` takes
// Master's spacing steps (see lib/space.ts).
export { default as Stack } from "./components/Stack.vue";
export { default as Cluster } from "./components/Cluster.vue";
export { default as Spacer } from "./components/Spacer.vue";
export {
  resolveSpace,
  SPACE_STEPS,
  type SpaceStep,
  type Align,
  type Justify,
} from "./lib/space";

// ── Components ───────────────────────────────────────────────────────────
export { default as AppAttachmentList } from "./components/AppAttachmentList.vue";
export type { AttachmentItem } from "./components/AppAttachmentList.vue";
export { default as AppCollapsible } from "./components/AppCollapsible.vue";
export { default as AppConfirmDialog } from "./components/AppConfirmDialog.vue";
export { default as AppContextMenu } from "./components/AppContextMenu.vue";
export { default as AppCopyButton } from "./components/AppCopyButton.vue";
export { default as AppDisabledReason } from "./components/AppDisabledReason.vue";
export { default as AppErrorNotice } from "./components/AppErrorNotice.vue";
export { default as AppHelpTip } from "./components/AppHelpTip.vue";
export { default as AppHoverCard } from "./components/AppHoverCard.vue";
export { default as AppImageLightbox } from "./components/AppImageLightbox.vue";
export { default as AppItemCard } from "./components/AppItemCard.vue";
export type { AccentBarTone } from "./components/AppItemCard.vue";
export { default as AppMenu } from "./components/AppMenu.vue";
export { default as AppModal } from "./components/AppModal.vue";
export { default as AppPendingFiles } from "./components/AppPendingFiles.vue";
export { default as AppPopover } from "./components/AppPopover.vue";
export { default as AppSelectField } from "./components/AppSelectField.vue";
export type { SelectOption } from "./components/AppSelectField.vue";
export { default as AppTabs } from "./components/AppTabs.vue";
export type { TabDef } from "./components/tab-types";
export { default as AppTextArea } from "./components/AppTextArea.vue";
export { default as AppTextField } from "./components/AppTextField.vue";
// AppTabsRouted carries a vue-router dependency. Importing it from a plugin SPA without vue-router fails at
// build time — that's the intended boundary. AppTabs has no such dependency.
export { default as AppTabsRouted } from "./components/AppTabsRouted.vue";
export { default as AppToast } from "./components/AppToast.vue";
export { default as Draggable } from "./components/Draggable.vue";
export { default as UnreadPill } from "./components/UnreadPill.vue";
export { default as UserAvatar } from "./components/UserAvatar.vue";
export { default as UserCard } from "./components/UserCard.vue";
export { default as UserItem } from "./components/UserItem.vue";

// ── Lib helpers ──────────────────────────────────────────────────────────
export {
  isAnimatedAvatar,
  isAnimatedBanner,
  animatedAvatarUrl,
} from "./lib/avatar";
export { copyRefusal, type CopyRefusal } from "./lib/copy";
export {
  formatFileSize,
  isPreviewableImage,
  PREVIEWABLE_IMAGE_TYPES,
} from "./lib/files";
export {
  createVirtualElement,
  createVirtualElementFromEvent,
  type Placement,
  type VirtualElement,
} from "./lib/anchor";

// ── Composables ──────────────────────────────────────────────────────────
export {
  useAppShell,
  provideAppShell,
  useFlushMain,
  useOverlayExtras,
} from "./composables/use-app-shell";
export type { AppShellContext, OverlayView } from "./composables/use-app-shell";
export { useBehavior } from "./composables/use-behavior";
export type { Behavior } from "./composables/use-behavior";
export { useBreakpoint } from "./composables/use-breakpoint";
export { useColorScheme } from "./composables/use-color-scheme";
export type { ColorScheme } from "./composables/use-color-scheme";
export { useConfirm } from "./composables/use-confirm";
export type { ConfirmOptions } from "./composables/use-confirm";
export { useFileDrop } from "./composables/use-file-drop";
export type { FileDropHandlers } from "./composables/use-file-drop";
export { useLongPress } from "./composables/use-long-press";
export { useShiftKey } from "./composables/use-shift-key";

// ── Stores ───────────────────────────────────────────────────────────────
export { useToastStore, DEFAULT_TOAST_DURATION } from "./stores/toastStore";
export type { ToastItem, ToastType, ToastOptions } from "./stores/toastStore";

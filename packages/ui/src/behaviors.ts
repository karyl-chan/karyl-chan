/**
 * `@karyl-chan/ui/behaviors`: Master UI's behaviors, the reference scripts of the patterns that have no native
 * element (a combobox, a command palette, a calendar, a kanban board, a tree …). Each takes the pattern's root
 * element and returns the function that detaches it; `attach(root)` finds every pattern under a root.
 *
 * Re-exported so a consumer reaches them through this package, without depending on @master/ui itself (pnpm does
 * not let a project import a package it did not list). They need no Master CSS: they move ARIA attributes and
 * custom properties that ui.css draws from.
 *
 * In a Vue component, attach one with `useBehavior` from `@karyl-chan/ui`.
 */
export * from '@master/ui/behaviors';

/*
 * Their types (a kanban's arrangement, a calendar's options, …), which @master/ui/behaviors itself does not
 * re-export. The chart's are its main module's; its forms re-declare the same ones.
 */
export type * from '@master/ui/behaviors/barcode.js';
export type * from '@master/ui/behaviors/calendar.js';
export type * from '@master/ui/behaviors/carousel.js';
export type * from '@master/ui/behaviors/cascader.js';
export type * from '@master/ui/behaviors/chart.js';
export type * from '@master/ui/behaviors/color-picker.js';
export type * from '@master/ui/behaviors/combobox.js';
export type * from '@master/ui/behaviors/copy.js';
export type * from '@master/ui/behaviors/cropper.js';
export type * from '@master/ui/behaviors/emoji.js';
export type * from '@master/ui/behaviors/gantt.js';
export type * from '@master/ui/behaviors/gradient.js';
export type * from '@master/ui/behaviors/kanban.js';
export type * from '@master/ui/behaviors/pan-zoom.js';
export type * from '@master/ui/behaviors/panel.js';
export type * from '@master/ui/behaviors/player.js';
export type * from '@master/ui/behaviors/qr.js';
export type * from '@master/ui/behaviors/schedule.js';
export type * from '@master/ui/behaviors/signature.js';
export type * from '@master/ui/behaviors/sortable.js';
export type * from '@master/ui/behaviors/stepper.js';
export type * from '@master/ui/behaviors/suggest.js';
export type * from '@master/ui/behaviors/tags.js';
export type * from '@master/ui/behaviors/tour.js';
export type * from '@master/ui/behaviors/transcript.js';
export type * from '@master/ui/behaviors/transfer.js';
export type * from '@master/ui/behaviors/tree.js';

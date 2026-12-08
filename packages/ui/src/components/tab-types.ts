import type { Component } from 'vue';

/** Single source of truth for the `TabDef` shape consumed by both
 *  `AppTabs` (button-only) and `AppTabsRouted` (vue-router-aware). */
export interface TabDef {
  key: string;
  label: string;
  /** Icon shown before the label: a Master Icons component (`@master/icons-vue/native/16/soft/<name>`). */
  icon?: Component;
  disabled?: boolean;
}

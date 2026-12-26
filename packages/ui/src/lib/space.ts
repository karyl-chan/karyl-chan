/**
 * Spacing for the layout primitives (Stack / Cluster / Spacer).
 *
 * `gap` takes a step of the Master CSS spacing scale (`4xs` … `5xl`, read from `--spacing-*`, which ui.css
 * registers) or a raw CSS length as an escape hatch. One scale for the whole app, and it is Master UI's.
 */

export const SPACE_STEPS = ['4xs', '3xs', '2xs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl'] as const;
export type SpaceStep = (typeof SPACE_STEPS)[number];

const STEPS = new Set<string>(SPACE_STEPS);

/** Resolve a gap prop to a CSS length: a scale step → `var(--spacing-<step>)`, anything else verbatim. */
export function resolveSpace(value: SpaceStep | (string & {}) | number | undefined, fallback = '0'): string {
  if (value === undefined || value === null || value === '') return fallback;
  const s = String(value);
  if (s === '0') return '0';
  return STEPS.has(s) ? `var(--spacing-${s})` : s;
}

export type Align = 'start' | 'center' | 'end' | 'stretch' | 'baseline';
export type Justify = 'start' | 'center' | 'end' | 'between' | 'around';

/** Friendly `align` prop → CSS `align-items` value. */
export const ALIGN_ITEMS: Record<Align, string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  stretch: 'stretch',
  baseline: 'baseline',
};

/** Friendly `justify` prop → CSS `justify-content` value. */
export const JUSTIFY_CONTENT: Record<Justify, string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  between: 'space-between',
  around: 'space-around',
};

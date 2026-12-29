/**
 * Why a value is not copied, or `null` to copy it. Language-neutral: the caller (AppCopyButton) turns the reason
 * into words.
 *
 * - `empty`: there is nothing to copy.
 * - `control-characters`: the value holds a C0/C1 control character (a newline, an escape sequence). Pasted into a
 *   terminal it could run something other than what the page showed, so it is not copied at all.
 */
export type CopyRefusal = 'empty' | 'control-characters';

// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/;

export function copyRefusal(value: string): CopyRefusal | null {
    if (!value) return 'empty';
    if (CONTROL_CHARACTERS.test(value)) return 'control-characters';
    return null;
}

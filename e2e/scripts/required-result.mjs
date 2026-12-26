/** Inspect one Node TAP transcript for the no-skip/no-noop CI contract. */
export function inspectRequiredTap(output, marker) {
  const failures = [];
  // Node's TAP reporter escapes `\` and `#` in test names (`(#289)` is
  // printed as `(\#289)`), so accept the marker in either form.
  const escapedMarker = marker.replace(/[\\#]/g, "\\$&");
  if (!output.includes(marker) && !output.includes(escapedMarker)) {
    failures.push(`required marker was absent: ${JSON.stringify(marker)}`);
  }
  if (/^(?:not )?ok\b.*\#\s*(?:SKIP|TODO)\b/im.test(output)) {
    failures.push("required test reported SKIP or TODO");
  }
  if (!/\# pass [1-9][0-9]*\b/.test(output)) {
    failures.push("no passing test was reported");
  }
  return failures;
}

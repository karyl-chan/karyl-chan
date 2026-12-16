/**
 * webhook-allowlist — 主機 / IP / CIDR 允許清單的解析與比對。
 * WEBHOOK_PRIVATE_ALLOWLIST 與 PROVISION_API_ALLOWED_CIDRS 共用；呼叫端
 * 傳入環境變數名稱，錯誤訊息才指得到是哪一個設定。
 *
 * 項目是主機名稱（完全比對，不含結尾點、不支援萬用字元）、單一 IP 或
 * CIDR。這裡只回答「目標是否在清單內」；哪些位址類別可以被清單放行
 * （只有 private）是 host-policy 的事。No logger / config imports so
 * config.ts can parse the list at boot.
 */

import { addressBytes, normalizeIpLiteral } from "./ip-address.js";
import { normalizeHostname } from "@karyl-chan/voice/net";

// One hostname normalisation for every policy (shared with voice, #158).
export { normalizeHostname };

export type AllowlistEntry =
  | { kind: "host"; source: string; host: string }
  | { kind: "cidr"; source: string; bytes: number[]; prefix: number };

const HOSTNAME_RE = /^[a-z0-9]([a-z0-9\-.]*[a-z0-9])?$/;

export interface AllowlistParseOptions {
  /** The env var the entries come from; named in the error message. */
  name: string;
  /** Whether hostnames are accepted (default true). A list matched
   *  against a client's address (no DNS) takes only IPs and CIDRs. */
  allowHostnames?: boolean;
}

/**
 * Parse allowlist entries — a hostname (exact match), a bare IP, or a
 * CIDR (`192.168.0.0/16`, `fd12::/16`). Throws on the first malformed
 * entry, naming the env var, so a typo fails at boot rather than
 * silently allowing nothing.
 */
export function parseAllowlistEntries(
  entries: readonly string[],
  options: AllowlistParseOptions,
): AllowlistEntry[] {
  const allowHostnames = options.allowHostnames ?? true;
  const expected = allowHostnames ? "a hostname, IP or CIDR" : "an IP or CIDR";
  return entries.map((raw) => {
    const entry = raw.trim();
    const fail = (): never => {
      throw new Error(
        `Config error: ${options.name} entry "${raw}" is not ${expected}`,
      );
    };
    const slash = entry.indexOf("/");
    const addrPart = slash === -1 ? entry : entry.slice(0, slash);
    const bytes = addressBytes(addrPart);
    if (bytes) {
      const max = bytes.length * 8;
      let prefix = max;
      if (slash !== -1) {
        const p = entry.slice(slash + 1);
        if (!/^\d{1,3}$/.test(p)) fail();
        prefix = Number(p);
        if (prefix > max) fail();
      }
      return { kind: "cidr", source: entry, bytes, prefix };
    }
    if (slash !== -1 || !allowHostnames) fail();
    const host = normalizeHostname(entry);
    if (!HOSTNAME_RE.test(host)) fail();
    return { kind: "host", source: entry, host };
  });
}

type CidrEntry = Extract<AllowlistEntry, { kind: "cidr" }>;

/** True when `bytes` (from `addressBytes`) falls inside the CIDR entry. */
export function cidrContains(cidr: CidrEntry, bytes: number[]): boolean {
  if (bytes.length !== cidr.bytes.length) return false;
  let bits = cidr.prefix;
  for (let i = 0; bits > 0; i++, bits -= 8) {
    const mask = bits >= 8 ? 0xff : (0xff << (8 - bits)) & 0xff;
    if ((bytes[i] & mask) !== (cidr.bytes[i] & mask)) return false;
  }
  return true;
}

/**
 * True when the target is allowlisted: its (normalised) hostname is
 * listed, or `address` falls inside a listed IP / CIDR. Whether the
 * address's class may be allowlisted at all is the caller's decision.
 */
export function allowlistMatches(
  entries: readonly AllowlistEntry[],
  host: string,
  address: string,
): boolean {
  const h = normalizeHostname(normalizeIpLiteral(host));
  const bytes = addressBytes(address);
  return entries.some((e) =>
    e.kind === "host" ? e.host === h : bytes !== null && cidrContains(e, bytes),
  );
}

/**
 * True when the IP literal `address` (e.g. `request.ip`; an IPv4-mapped
 * IPv6 address counts as its IPv4 form) falls inside one of the CIDR /
 * IP entries. Hostname entries never match: nothing is resolved here.
 */
export function addressInCidrs(
  entries: readonly AllowlistEntry[],
  address: string,
): boolean {
  const bytes = addressBytes(address);
  if (!bytes) return false;
  return entries.some((e) => e.kind === "cidr" && cidrContains(e, bytes));
}

/** First and last address bytes a CIDR entry covers. */
export function cidrBounds(cidr: CidrEntry): { first: number[]; last: number[] } {
  const first: number[] = [];
  const last: number[] = [];
  cidr.bytes.forEach((byte, i) => {
    const bits = Math.max(0, Math.min(8, cidr.prefix - i * 8));
    const mask = (0xff << (8 - bits)) & 0xff;
    first.push(byte & mask);
    last.push((byte & mask) | (~mask & 0xff));
  });
  return { first, last };
}

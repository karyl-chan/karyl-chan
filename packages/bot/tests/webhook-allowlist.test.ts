import { describe, expect, it } from "vitest";
import { addressInCidrs, parseAllowlistEntries } from "../src/utils/webhook-allowlist.js";
const WEBHOOK = { name: "WEBHOOK_PRIVATE_ALLOWLIST" };

describe("parseAllowlistEntries", () => {
  it("accepts hostnames, bare IPs and CIDRs", () => {
    expect(() =>
      parseAllowlistEntries(["nas.latte.lan", "192.168.2.40", "10.0.0.0/8", "fd12::/16"], WEBHOOK),
    ).not.toThrow();
  });

  it.each([
    "192.168.0.0/33",
    "fd12::/129",
    "10.0.0.0/",
    "not a host",
    "*.latte.lan",
    "http://nas.latte.lan",
    "192.168.0.0/16/1",
  ])("rejects malformed entry %s", (entry) => {
    expect(() => parseAllowlistEntries([entry], WEBHOOK)).toThrow(/WEBHOOK_PRIVATE_ALLOWLIST/);
  });
});

describe("parseAllowlistEntries without hostnames (PROVISION_API_ALLOWED_CIDRS)", () => {
  const PROVISION = { name: "PROVISION_API_ALLOWED_CIDRS", allowHostnames: false };

  it("names its own env var and refuses hostnames", () => {
    expect(() => parseAllowlistEntries(["10.0.0.0/8", "::1"], PROVISION)).not.toThrow();
    expect(() => parseAllowlistEntries(["ci.example"], PROVISION)).toThrow(
      /PROVISION_API_ALLOWED_CIDRS entry "ci.example" is not an IP or CIDR/,
    );
  });

  it("matches a client address, IPv4-mapped IPv6 included", () => {
    const entries = parseAllowlistEntries(["10.0.0.0/8", "fd12::/16"], PROVISION);
    expect(addressInCidrs(entries, "10.1.2.3")).toBe(true);
    expect(addressInCidrs(entries, "::ffff:10.1.2.3")).toBe(true);
    expect(addressInCidrs(entries, "fd12:1::1")).toBe(true);
    expect(addressInCidrs(entries, "192.168.1.1")).toBe(false);
    expect(addressInCidrs(entries, "not-an-ip")).toBe(false);
  });
});

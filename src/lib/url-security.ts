import dns from "dns/promises";
import net from "net";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata",
]);

const BLOCKED_HOSTNAME_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".home.arpa",
];

/**
 * Returns true if an IPv4 address belongs to a private, loopback, link-local,
 * carrier-grade NAT, broadcast, multicast, or unspecified range.
 */
export function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }

  const [a, b, c] = parts;

  if (a === 0) return true; // 0.0.0.0/8 (unspecified)
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmarking)
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // Multicast & reserved (224.0.0.0 - 255.255.255.255)

  return false;
}

/**
 * Returns true if an IPv6 address is loopback, unspecified, unique-local,
 * link-local, multicast, or an IPv4-mapped private address.
 */
export function isPrivateIPv6(rawIp: string): boolean {
  const ip = rawIp.toLowerCase().replace(/^\[|\]$/g, "");
  if (ip === "::" || ip === "::1") return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice("::ffff:".length);
    if (net.isIPv4(mapped)) {
      return isPrivateIPv4(mapped);
    }
    const hexParts = mapped.split(":");
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateIPv4(ipv4);
      }
    }
    return true;
  }

  // Unique local addresses (fc00::/7 -> fc.. or fd..)
  if (ip.startsWith("fc") || ip.startsWith("fd")) return true;
  // Link-local addresses (fe80::/10 -> fe8, fe9, fea, feb)
  if (/^fe[89ab]/.test(ip)) return true;
  // Multicast (ff00::/8)
  if (ip.startsWith("ff")) return true;
  // Documentation range (2001:db8::/32)
  if (ip.startsWith("2001:db8:")) return true;

  return false;
}

export function isPrivateIpAddress(ip: string): boolean {
  const normalized = ip.replace(/^\[|\]$/g, "");
  const version = net.isIP(normalized);
  if (version === 4) return isPrivateIPv4(normalized);
  if (version === 6) return isPrivateIPv6(normalized);
  return true;
}

/**
 * Synchronously validates an external webhook URL against SSRF patterns.
 */
export function validateExternalWebhookUrl(rawUrl: string): {
  valid: boolean;
  error?: string;
} {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { valid: false, error: "Please enter a valid URL." };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return {
      valid: false,
      error: "Webhook URL must use http:// or https://.",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      error: "Webhook URL must not include embedded credentials.",
    };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    return { valid: false, error: "Webhook URL must include a valid host." };
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    return {
      valid: false,
      error: "Webhook URL cannot target localhost or internal hostnames.",
    };
  }

  if (net.isIP(hostname) !== 0 && isPrivateIpAddress(hostname)) {
    return {
      valid: false,
      error: "Webhook URL cannot target private, loopback, or link-local IP addresses.",
    };
  }

  return { valid: true };
}

/**
 * Validates URL syntax and resolves DNS to ensure every target IP is public.
 * Protects server-side fetch calls against SSRF and DNS rebinding to internal IPs.
 */
export async function assertSafeOutboundUrl(rawUrl: string): Promise<void> {
  const check = validateExternalWebhookUrl(rawUrl);
  if (!check.valid) {
    throw new Error(check.error || "Blocked unsafe outbound URL.");
  }

  const parsed = new URL(rawUrl);
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");

  if (net.isIP(hostname) !== 0) {
    if (isPrivateIpAddress(hostname)) {
      throw new Error("Blocked outbound request to private IP address.");
    }
    return;
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error("Could not resolve webhook hostname.");
  }

  for (const record of records) {
    if (isPrivateIpAddress(record.address)) {
      throw new Error(
        "Blocked outbound request: hostname resolves to a private or internal IP address."
      );
    }
  }
}

/**
 * Strictly validates that a URL is an official Slack Incoming Webhook URL.
 */
export function isValidSlackWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname.toLowerCase() === "hooks.slack.com" &&
      !parsed.username &&
      !parsed.password &&
      parsed.pathname.startsWith("/services/")
    );
  } catch {
    return false;
  }
}

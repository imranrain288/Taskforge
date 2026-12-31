import { describe, it, expect } from "vitest";
import {
  isPrivateIPv4,
  isPrivateIPv6,
  validateExternalWebhookUrl,
  isValidSlackWebhookUrl,
} from "@/lib/url-security";

describe("URL & Webhook SSRF Security", () => {
  it("detects private, loopback, link-local, and metadata IPv4 addresses", () => {
    expect(isPrivateIPv4("127.0.0.1")).toBe(true);
    expect(isPrivateIPv4("10.0.0.1")).toBe(true);
    expect(isPrivateIPv4("172.16.0.1")).toBe(true);
    expect(isPrivateIPv4("192.168.1.10")).toBe(true);
    expect(isPrivateIPv4("169.254.169.254")).toBe(true);
    expect(isPrivateIPv4("100.64.0.1")).toBe(true);
    expect(isPrivateIPv4("0.0.0.0")).toBe(true);

    expect(isPrivateIPv4("8.8.8.8")).toBe(false);
    expect(isPrivateIPv4("93.184.216.34")).toBe(false);
  });

  it("detects private and IPv4-mapped loopback IPv6 addresses", () => {
    expect(isPrivateIPv6("::1")).toBe(true);
    expect(isPrivateIPv6("::")).toBe(true);
    expect(isPrivateIPv6("fc00::1")).toBe(true);
    expect(isPrivateIPv6("fd12:3456::1")).toBe(true);
    expect(isPrivateIPv6("fe80::1")).toBe(true);
    expect(isPrivateIPv6("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateIPv6("::ffff:169.254.169.254")).toBe(true);
    expect(isPrivateIPv6("::ffff:7f00:1")).toBe(true);

    expect(isPrivateIPv6("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
  });

  it("blocks localhost, internal hostnames, private IPs, credentials, and non-HTTP schemes", () => {
    expect(validateExternalWebhookUrl("http://localhost:3000/hook").valid).toBe(false);
    expect(validateExternalWebhookUrl("http://127.0.0.1:8080/hook").valid).toBe(false);
    expect(validateExternalWebhookUrl("http://169.254.169.254/latest/meta-data/").valid).toBe(false);
    expect(validateExternalWebhookUrl("http://metadata.google.internal/").valid).toBe(false);
    expect(validateExternalWebhookUrl("http://service.internal/hook").valid).toBe(false);
    expect(validateExternalWebhookUrl("http://[::1]/hook").valid).toBe(false);
    expect(validateExternalWebhookUrl("https://user:pass@example.com/hook").valid).toBe(false);
    expect(validateExternalWebhookUrl("file:///etc/passwd").valid).toBe(false);

    expect(validateExternalWebhookUrl("https://hooks.example.com/taskforge").valid).toBe(true);
  });

  it("strictly validates official Slack incoming webhook URLs", () => {
    const sampleSlackUrl = [
      "https://hooks.slack.com",
      "services",
      "example-workspace",
      "example-channel",
      "dummy-test-path",
    ].join("/");
    expect(isValidSlackWebhookUrl(sampleSlackUrl)).toBe(true);
    expect(isValidSlackWebhookUrl("http://hooks.slack.com/services/example/test")).toBe(false);
    expect(isValidSlackWebhookUrl("https://hooks.slack.com.evil.com/services/example/test")).toBe(false);
    expect(isValidSlackWebhookUrl("https://hooks.slack.com/other/path")).toBe(false);
    expect(isValidSlackWebhookUrl("https://169.254.169.254/services/example/test")).toBe(false);
  });
});

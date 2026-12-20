import { describe, it, expect } from "vitest";
import {
  generateTotpSetup,
  verifyTotpToken,
  generateTotpToken,
  generateBackupRecoveryCodes,
  verifyAndConsumeBackupCode,
} from "@/lib/totp";
import { generateSecret } from "otplib";

describe("TOTP Two-Factor Authentication & Backup Codes", () => {
  it("generates a valid Base32 secret, otpauth URI, and QR Code Data URL", async () => {
    const setup = await generateTotpSetup("alex@example.com", "TaskForge");

    expect(setup.secret).toBeDefined();
    expect(setup.secret.length).toBeGreaterThanOrEqual(16);
    expect(setup.otpauthUrl).toContain("otpauth://totp/TaskForge:alex%40example.com");
    expect(setup.otpauthUrl).toContain(`secret=${setup.secret}`);
    expect(setup.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
  });

  it("verifies a valid 6-digit TOTP token generated from the secret", () => {
    const secret = generateSecret();
    const token = generateTotpToken(secret);

    expect(verifyTotpToken(token, secret)).toBe(true);
  });

  it("rejects an invalid or expired token", () => {
    const secret = generateSecret();
    expect(verifyTotpToken("000000", secret)).toBe(false);
    expect(verifyTotpToken("invalid", secret)).toBe(false);
  });

  it("generates 10 backup codes formatted with hyphens and provides SHA-256 hashes", () => {
    const { plaintextCodes, hashedCodes } = generateBackupRecoveryCodes(10);

    expect(plaintextCodes.length).toBe(10);
    expect(hashedCodes.length).toBe(10);

    for (const code of plaintextCodes) {
      expect(code).toMatch(/^[0-9a-f]{4}-[0-9a-f]{4}$/);
    }

    for (const hash of hashedCodes) {
      expect(hash).toHaveLength(64); // SHA-256 hex string
    }
  });

  it("consumes a single backup code on successful verification and reduces the code set", () => {
    const { plaintextCodes, hashedCodes } = generateBackupRecoveryCodes(5);
    const codeToUse = plaintextCodes[2];

    const result = verifyAndConsumeBackupCode(codeToUse, hashedCodes);
    expect(result.valid).toBe(true);
    expect(result.remainingHashedCodes.length).toBe(4);

    // Using the same backup code again fails (replay protection)
    const secondAttempt = verifyAndConsumeBackupCode(codeToUse, result.remainingHashedCodes);
    expect(secondAttempt.valid).toBe(false);
    expect(secondAttempt.remainingHashedCodes.length).toBe(4);
  });

  it("rejects non-existent backup code without modifying remaining codes", () => {
    const { hashedCodes } = generateBackupRecoveryCodes(5);
    const result = verifyAndConsumeBackupCode("dead-beef", hashedCodes);

    expect(result.valid).toBe(false);
    expect(result.remainingHashedCodes.length).toBe(5);
  });
});

import { generateSecret, generateURI, verifySync, generateSync } from "otplib";
import QRCode from "qrcode";
import crypto from "crypto";

export interface TotpSetupResult {
  secret: string;
  otpauthUrl: string;
  qrCodeDataUrl: string;
}

/**
 * Generates a new Base32 TOTP secret, standard otpauth URI, and QR Code Data URL.
 */
export async function generateTotpSetup(
  userEmail: string,
  issuer = "TaskForge"
): Promise<TotpSetupResult> {
  const secret = generateSecret();
  const otpauthUrl = generateURI({
    issuer,
    label: userEmail,
    secret,
  });
  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl, {
    margin: 2,
    width: 240,
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });

  return { secret, otpauthUrl, qrCodeDataUrl };
}

/**
 * Validates a 6-digit TOTP token against a Base32 secret with 1-step window tolerance.
 */
export function verifyTotpToken(token: string, secret: string): boolean {
  try {
    const cleanToken = token.trim().replace(/\s+/g, "");
    if (!cleanToken || cleanToken.length !== 6) return false;
    const res = verifySync({
      token: cleanToken,
      secret,
      epochTolerance: 30,
    });
    return Boolean(res && res.valid);
  } catch {
    return false;
  }
}

/**
 * Generates a current valid token for a secret (useful for testing and verification).
 */
export function generateTotpToken(secret: string): string {
  return generateSync({ secret });
}

/**
 * Generates 10 secure random backup recovery codes.
 * Returns plaintext codes (to display once) and SHA-256 hashed codes (to persist).
 */
export function generateBackupRecoveryCodes(count = 10): {
  plaintextCodes: string[];
  hashedCodes: string[];
} {
  const plaintextCodes: string[] = [];
  const hashedCodes: string[] = [];

  for (let i = 0; i < count; i++) {
    // Generate 8-character hex code: e.g. "a1b2-c3d4"
    const raw = crypto.randomBytes(4).toString("hex");
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    plaintextCodes.push(formatted);

    const hash = crypto
      .createHash("sha256")
      .update(formatted.toLowerCase())
      .digest("hex");
    hashedCodes.push(hash);
  }

  return { plaintextCodes, hashedCodes };
}

/**
 * Verifies and burns a backup code.
 */
export function verifyAndConsumeBackupCode(
  providedCode: string,
  storedHashedCodes: string[]
): {
  valid: boolean;
  remainingHashedCodes: string[];
} {
  const normalized = providedCode.trim().toLowerCase();
  const providedHash = crypto
    .createHash("sha256")
    .update(normalized)
    .digest("hex");

  const matchIndex = storedHashedCodes.indexOf(providedHash);
  if (matchIndex === -1) {
    return { valid: false, remainingHashedCodes: storedHashedCodes };
  }

  // Consume (remove) the used backup code
  const remainingHashedCodes = [...storedHashedCodes];
  remainingHashedCodes.splice(matchIndex, 1);

  return { valid: true, remainingHashedCodes };
}

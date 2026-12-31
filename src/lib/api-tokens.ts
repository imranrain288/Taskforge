import crypto from "crypto";
import { db } from "@/lib/db";

export interface GeneratedTokenResult {
  token: string; // Plaintext token returned ONCE to the user e.g. "tf_live_..."
  tokenPrefix: string; // e.g. "tf_live_a1b2..."
  tokenHash: string; // SHA-256 hash stored in DB
}

/**
 * Generates a secure API key with prefix `tf_live_`.
 * The raw token is shown ONLY once to the user upon creation.
 */
export function generateApiToken(): GeneratedTokenResult {
  const randomBytes = crypto.randomBytes(24).toString("hex");
  const token = `tf_live_${randomBytes}`;
  const tokenPrefix = token.slice(0, 14);
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

  return { token, tokenPrefix, tokenHash };
}

/**
 * Verifies a Bearer token from an Authorization header.
 * Checks for token existence, revocation, and expiration.
 * Updates `lastUsedAt` timestamp upon successful validation.
 */
export async function authenticateApiToken(authHeader: string | null | undefined): Promise<{
  success: boolean;
  error?: string;
  user?: {
    id: string;
    email: string;
    name: string | null;
  };
  organization?: {
    id: string;
    name: string;
    slug: string;
  };
  scopes?: string[];
}> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { success: false, error: "Missing or invalid Authorization header. Expected 'Bearer <token>'" };
  }

  const rawToken = authHeader.replace("Bearer ", "").trim();
  if (!rawToken.startsWith("tf_live_")) {
    return { success: false, error: "Invalid token format." };
  }

  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

  const apiToken = await db.apiToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: { id: true, email: true, name: true },
      },
      organization: {
        select: { id: true, name: true, slug: true },
      },
    },
  });

  if (!apiToken) {
    return { success: false, error: "Invalid or nonexistent API token." };
  }

  if (apiToken.revokedAt) {
    return { success: false, error: "This API token has been revoked." };
  }

  if (apiToken.expiresAt && apiToken.expiresAt < new Date()) {
    return { success: false, error: "This API token has expired." };
  }

  // Update lastUsedAt asynchronously
  db.apiToken.update({
    where: { id: apiToken.id },
    data: { lastUsedAt: new Date() },
  }).catch((err) => console.error("[update lastUsedAt error]", err));

  return {
    success: true,
    user: apiToken.user,
    organization: apiToken.organization,
    scopes: apiToken.scopes,
  };
}


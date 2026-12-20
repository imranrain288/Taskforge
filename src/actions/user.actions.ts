"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAuthUser, AuthorizationError } from "@/lib/permissions";
import { updateProfileSchema } from "@/lib/validators";
import type { ActionResponse } from "./auth.actions";

export async function updateUserProfileAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const user = await requireAuthUser();

    const parsed = updateProfileSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid profile data.",
      };
    }

    const { name, image, timezone } = parsed.data;

    await db.user.update({
      where: { id: user.id },
      data: {
        name,
        image: image || null,
        timezone,
      },
    });

    revalidatePath("/", "layout");

    return {
      success: true,
      message: "Profile updated successfully.",
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[updateUserProfileAction]", error);
    return {
      success: false,
      error: "Failed to update user profile.",
    };
  }
}


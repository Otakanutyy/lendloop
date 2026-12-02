"use client";

import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { PhotoChange } from "@/components/ToolForm";

/**
 * Turns the form's photo choice into what tools.create/update expect: a
 * Convex storage id for a new file (uploaded straight to Convex storage),
 * null to remove, undefined to keep.
 */
export function usePhotoUpload() {
  const generateUploadUrl = useMutation(api.tools.generatePhotoUploadUrl);
  return async (change: PhotoChange): Promise<Id<"_storage"> | null | undefined> => {
    if (!(change instanceof File)) return change;
    const uploadUrl = await generateUploadUrl();
    const response = await fetch(uploadUrl, {
      method: "POST",
      headers: { "Content-Type": change.type },
      body: change,
    });
    if (!response.ok) throw new Error("The photo didn't upload. Check your connection and try again.");
    const { storageId } = (await response.json()) as { storageId: Id<"_storage"> };
    return storageId;
  };
}

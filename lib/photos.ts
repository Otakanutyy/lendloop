/**
 * Listing photos are shown in a fixed 4:3 frame with `object-fit: cover`, so
 * nothing is ever stretched. Unsplash photos are also cropped to 4:3 by
 * Unsplash's own image CDN, so the browser downloads only what fits the frame.
 */
import { LIMITS } from "@/convex/model/domain";

const UNSPLASH_IMAGES = "images.unsplash.com";
const WIDTHS = [400, 600, 800, 1200] as const;

export const PHOTO_ASPECT = { width: 4, height: 3 } as const;

/** Card width: one column on phones, two from `sm`, three from `lg` (see ToolGrid). */
export const CARD_PHOTO_SIZES = "(min-width: 1024px) 22rem, (min-width: 640px) 45vw, 92vw";

function unsplashAt(base: URL, width: number): string {
  const url = new URL(base);
  url.searchParams.set("w", String(width));
  url.searchParams.set("h", String(Math.round((width * PHOTO_ASPECT.height) / PHOTO_ASPECT.width)));
  url.searchParams.set("fit", "crop");
  url.searchParams.set("auto", "format");
  url.searchParams.set("q", "70");
  return url.toString();
}

/**
 * `src` and `srcSet` for a photo URL. Unsplash images are hotlinked, as their
 * guidelines require; uploads come straight from Convex storage.
 */
export function photoSources(url: string): { src: string; srcSet?: string } {
  if (!URL.canParse(url)) return { src: url };
  const parsed = new URL(url);
  if (parsed.hostname !== UNSPLASH_IMAGES) return { src: url };
  return {
    src: unsplashAt(parsed, 800),
    srcSet: WIDTHS.map((width) => `${unsplashAt(parsed, width)} ${width}w`).join(", "),
  };
}

/** Links back to Unsplash carry a referral tag, as their attribution guidelines ask. */
export function unsplashLink(url: string): string {
  if (!URL.canParse(url)) return url;
  const parsed = new URL(url);
  parsed.searchParams.set("utm_source", "lendloop");
  parsed.searchParams.set("utm_medium", "referral");
  return parsed.toString();
}

export const PHOTO_UPLOAD = {
  types: ["image/jpeg", "image/png", "image/webp"],
  accept: "image/jpeg,image/png,image/webp",
  maxBytes: LIMITS.photoMaxBytes,
} as const;

/** Why a picked file can't be used, or null when it's fine. Convex checks again on save. */
export function photoFileProblem(file: File): string | null {
  if (!(PHOTO_UPLOAD.types as readonly string[]).includes(file.type)) {
    return "Choose a JPEG, PNG or WebP photo.";
  }
  if (file.size > PHOTO_UPLOAD.maxBytes) {
    return `That photo is ${(file.size / 1024 / 1024).toFixed(1)} MB. Choose one under ${PHOTO_UPLOAD.maxBytes / 1024 / 1024} MB.`;
  }
  return null;
}

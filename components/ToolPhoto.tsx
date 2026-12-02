"use client";

import { useState } from "react";
import type { Category } from "@/convex/model/domain";
import type { PhotoView } from "@/convex/model/views";
import { CARD_PHOTO_SIZES, PHOTO_ASPECT, photoSources, unsplashLink } from "@/lib/photos";
import { CategoryIcon } from "./CategoryIcon";

/**
 * A listing photo in a fixed 4:3 frame. The image fills the frame with
 * `object-cover`, so any shape of photo is cropped, never stretched. With no
 * photo (or one that fails to load) the frame shows the tool's outline painted
 * on the board, like a shadow board. A tool that is out on loan is greyed.
 */
export function ToolPhoto({
  photo,
  category,
  out = false,
  sizes = CARD_PHOTO_SIZES,
  priority = false,
}: {
  photo: PhotoView;
  category: Category;
  out?: boolean;
  sizes?: string;
  priority?: boolean;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const shown = photo !== null && photo.url !== failedUrl ? photo : null;
  const sources = shown ? photoSources(shown.url) : null;

  return (
    <figure className="m-0">
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-chalk">
        {shown && sources ? (
          // A plain <img>: Unsplash photos must be hotlinked from Unsplash, not re-served by us.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={sources.src}
            srcSet={sources.srcSet}
            sizes={sources.srcSet ? sizes : undefined}
            alt={shown.alt}
            width={PHOTO_ASPECT.width * 200}
            height={PHOTO_ASPECT.height * 200}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            onError={() => setFailedUrl(shown.url)}
            className={`size-full object-cover transition-[filter,opacity] ${out ? "opacity-70 grayscale" : ""}`}
          />
        ) : (
          <div className="pegboard grid size-full place-items-center">
            <CategoryIcon
              category={category}
              className={`size-16 ${out ? "text-signal" : "text-chalk"}`}
              strokeWidth={1.75}
              strokeDasharray={out ? "4 3" : undefined}
            />
          </div>
        )}
      </div>
      {shown?.credit ? (
        <figcaption className="mt-1.5 truncate text-xs text-muted">
          Photo by{" "}
          <a
            href={unsplashLink(shown.credit.profileUrl)}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:text-ink"
          >
            {shown.credit.name}
          </a>{" "}
          on{" "}
          <a
            href={unsplashLink(shown.credit.photoUrl)}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:text-ink"
          >
            Unsplash
          </a>
        </figcaption>
      ) : null}
    </figure>
  );
}

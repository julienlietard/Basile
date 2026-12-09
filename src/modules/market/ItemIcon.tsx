import { useState } from "react";
import { Package } from "lucide-react";
import { cn } from "@/core/utils/cn";
import { iconUrl } from "./items";

/**
 * Official item icon, served by the backend from its disk cache (downloaded once from the
 * Albion render service). Decorative: the item name is always written next to it.
 * Falls back to a neutral glyph when the icon is unknown or cannot be fetched (offline).
 */
export function ItemIcon({
  itemId,
  quality = 1,
  size = 40,
  className,
}: {
  itemId: string;
  quality?: number;
  /** Displayed size in CSS pixels (the cached image is 128 px). */
  size?: number;
  className?: string;
}) {
  const src = iconUrl(itemId, quality);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const box = { width: size, height: size };

  if (failedSrc === src) {
    return (
      <span
        aria-hidden
        style={box}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-control bg-surface-hover/60 text-fg-muted",
          className,
        )}
      >
        <Package style={{ width: size * 0.45, height: size * 0.45 }} />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      style={box}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailedSrc(src)}
      className={cn("shrink-0 object-contain select-none", className)}
    />
  );
}

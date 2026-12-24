import { createImageUrlBuilder as imageUrlBuilder } from '@sanity/image-url';

const builder = imageUrlBuilder({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID || 'placeholder',
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET || 'production',
});

export function urlFor(source: { asset?: { _ref?: string } }) {
  return builder.image(source);
}

/**
 * Forces a resize + format on an already-resolved Sanity CDN URL (e.g. from
 * a `coverImage.asset->url` GROQ projection, which returns a plain string,
 * not an asset reference `urlFor()` can build from).
 *
 * Explicit `fm=` beats relying on the requester's Accept header: crawlers,
 * social-share bots, and most SEO tools never send `Accept: image/webp`, so
 * Next's own format negotiation falls back to the original — often a large
 * lossless PNG that `quality` can't shrink. Requesting the format directly
 * from Sanity's CDN guarantees every requester gets the same small file.
 */
export function sanityImageTransform(
  url: string | undefined | null,
  { width, height, format = 'webp', quality = 75 }: { width: number; height?: number; format?: 'webp' | 'jpg'; quality?: number }
): string | undefined {
  if (!url) return url ?? undefined;
  try {
    const u = new URL(url);
    u.searchParams.set('w', String(width));
    if (height) {
      u.searchParams.set('h', String(height));
      u.searchParams.set('fit', 'crop');
    }
    u.searchParams.set('fm', format);
    u.searchParams.set('q', String(quality));
    return u.toString();
  } catch {
    return url;
  }
}

/**
 * Картинка для мест, которые скачивают роботы, а не браузер: RSS-enclosure,
 * JSON-LD. Голый `asset->url` — это исходник (обложка 4800×2520 PNG весит
 * ~12,7 МБ), и каждый агрегатор лент тянул его целиком: к 24.12.2026 это
 * съело 80% месячного трафика Sanity. Сжатая копия ~43 КБ. Чужие адреса
 * (наш /opengraph-image, логотипы бирж) возвращаются как есть.
 */
export function crawlerImage(url: string | undefined | null, width = 1200, height?: number): string | undefined {
  if (!url) return url ?? undefined;
  if (!url.startsWith('https://cdn.sanity.io/images/')) return url;
  return sanityImageTransform(url, { width, height, format: 'jpg', quality: 75 });
}

/**
 * Builds a 1x/2x `srcSet` for retina screens from a single source asset.
 * Requests double the width for the 2x entry — no separate upload needed,
 * as long as the source was uploaded at (at least) 2x the base `width`.
 * Used on plain `<img>` tags, since Next's `<Image unoptimized>` strips any
 * manually-provided `srcSet` (see sanityImageTransform's format-negotiation
 * note above for why `unoptimized` is used here in the first place).
 */
export function sanityImageSrcSet(
  url: string | undefined | null,
  { width, format = 'webp', quality = 75 }: { width: number; format?: 'webp' | 'jpg'; quality?: number }
): string | undefined {
  const src1x = sanityImageTransform(url, { width, format, quality });
  const src2x = sanityImageTransform(url, { width: width * 2, format, quality });
  if (!src1x || !src2x) return undefined;
  return `${src1x} 1x, ${src2x} 2x`;
}

/**
 * Sanity CDN filenames encode the asset's real pixel dimensions
 * (`<assetId>-1200x630.png`), so the true aspect ratio can be read straight
 * off a resolved `coverImage.asset->url` without a separate metadata query.
 * Used to size hero images at their natural ratio instead of cropping them
 * into a fixed-height box.
 */
export function sanityImageDimensions(url: string | undefined | null): { width: number; height: number } | null {
  if (!url) return null;
  const match = url.match(/-(\d+)x(\d+)\.\w+(?:\?.*)?$/);
  if (!match) return null;
  return { width: Number(match[1]), height: Number(match[2]) };
}

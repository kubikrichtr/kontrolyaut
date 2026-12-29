/** Annonce's thumbnail suffix refers to a resized copy of the same attachment. */
export function annoncePreviewPhoto(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.hostname !== "static.annonce.cz" || url.port || url.username || url.password) return null;
    const path = /^(\/attachment\/(?:\d+\/){3})(\d+)(?:_\d+)?\.jpg$/.exec(url.pathname);
    if (!path) return null;
    return `${url.origin}${path[1]}${path[2]}.jpg`;
  } catch { return null; }
}

/** Prefer the original, retaining the stored thumbnail as a fallback. Other sources are unchanged. */
export function listingPreviewPhotos(raw: string | null): string[] {
  if (!raw) return [];
  return [...new Set([annoncePreviewPhoto(raw), raw].filter((url): url is string => url !== null))];
}
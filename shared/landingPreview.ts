export const LANDING_PREVIEW_LIMIT = 12;
export const LANDING_PREVIEW_REFRESH_MS = 60_000;

export type LandingPreviewPost = {
  id: number;
  excerpt: string;
  createdAt: string;
  author: { name: string; avatar: string | null; isVerified: boolean };
  image: { url: string; kind: "photo" | "video-poster" | "article" } | null;
};

// Display public images, article artwork and still posters only. Never make stored URLs into links,
// accept executable schemes, or autoplay the underlying video/audio.
export function safePreviewImageUrl(value: string | null | undefined): string | null {
  if (!value || value.length > 2048 || /[\\\u0000-\u0020\u007f]/.test(value)) return null;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

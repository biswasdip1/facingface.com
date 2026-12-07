export type YouTubeVideo = { id: string; isShort: boolean };

const YOUTUBE_HOSTS = new Set([
  "youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com",
]);
const YOUTUBE_EMBED_HOSTS = new Set([
  "youtube-nocookie.com", "www.youtube-nocookie.com",
]);

export function isYouTubeVideoId(value: string): boolean {
  return /^[A-Za-z0-9_-]{11}$/.test(value);
}

/** Recognize videos only on exact YouTube hosts; never navigate to a supplied URL. */
export function parseYouTubeUrl(value?: string | null): YouTubeVideo | null {
  if (!value || /[\u0000-\u001f\u007f\\]/.test(value)) return null;
  try {
    const url = new URL(value.trim());
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    let id: string | null = null;
    let isShort = false;
    if (host === "youtu.be" || host === "www.youtu.be") {
      id = url.pathname.match(/^\/([A-Za-z0-9_-]{11})\/?$/)?.[1] ?? null;
    } else if (YOUTUBE_HOSTS.has(host)) {
      if (/^\/watch\/?$/.test(url.pathname)) {
        id = url.searchParams.get("v");
      } else {
        const match = url.pathname.match(/^\/(shorts|embed|live)\/([A-Za-z0-9_-]{11})\/?$/);
        id = match?.[2] ?? null;
        isShort = match?.[1] === "shorts";
      }
    } else if (YOUTUBE_EMBED_HOSTS.has(host)) {
      id = url.pathname.match(/^\/embed\/([A-Za-z0-9_-]{11})\/?$/)?.[1] ?? null;
    }
    return id && isYouTubeVideoId(id) ? { id, isShort } : null;
  } catch {
    return null;
  }
}

export function youtubeWatchUrl(video: YouTubeVideo): string | null {
  if (!isYouTubeVideoId(video.id)) return null;
  return video.isShort
    ? `https://www.youtube.com/shorts/${video.id}`
    : `https://www.youtube.com/watch?v=${video.id}`;
}

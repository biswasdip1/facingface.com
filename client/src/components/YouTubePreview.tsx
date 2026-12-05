import { useState } from "react";
import { ExternalLink, Play } from "lucide-react";
import { youtubeWatchUrl, type YouTubeVideo } from "@/lib/youtube";

/** No iframe, player script or programmatic navigation, including after a tap. */
export default function YouTubePreview({
  video,
  title,
  description,
  className = "",
}: {
  video: YouTubeVideo;
  title?: string | null;
  description?: string | null;
  className?: string;
}) {
  const [failedThumbnailId, setFailedThumbnailId] = useState<string | null>(null);
  const watchUrl = youtubeWatchUrl(video);
  if (!watchUrl) return null;
  const label = video.isShort ? "YouTube Short" : "YouTube video";

  return (
    <a
      href={watchUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Watch ${label} on YouTube (opens externally)`}
      data-youtube-preview
      className={`group block w-full overflow-hidden rounded-lg border border-border bg-card text-card-foreground no-underline hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${video.isShort ? "mx-auto max-w-[420px]" : ""} ${className}`}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="relative flex items-center justify-center overflow-hidden bg-black" style={{ aspectRatio: video.isShort ? "9 / 16" : "16 / 9" }}>
        {failedThumbnailId !== video.id && (
          <img
            src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-contain"
            onError={() => setFailedThumbnailId(video.id)}
          />
        )}
        <span className="relative flex flex-col items-center gap-3 rounded-xl bg-black/65 px-4 py-3 text-white" aria-hidden="true">
          <span className="flex h-12 w-16 items-center justify-center rounded-xl bg-[#e62117]"><Play className="h-7 w-7 fill-white" /></span>
          <span className="text-sm font-bold">Watch on YouTube</span>
        </span>
      </div>
      <div className="space-y-1 p-3">
        <p className="line-clamp-2 text-sm font-semibold">{title || label}</p>
        {description && <p className="line-clamp-2 text-xs text-muted-foreground">{description}</p>}
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />Opens YouTube only when you tap</p>
      </div>
    </a>
  );
}

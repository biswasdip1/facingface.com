import { safePreviewImageUrl, type LandingPreviewPost } from "./landingPreview";
import { parseYouTubeUrl } from "./youtube";

type PreviewMediaSource = {
  imageUrl: string | null;
  mediaType: string | null;
  text: string | null;
  linkUrl?: string | null;
  linkImage?: string | null;
  mediaText?: string | null;
};

/** Pure display projection, called only after public/moderation eligibility.
 * No network fetch, iframe, media URL, external navigation or shared post cache.
 */
export function landingPreviewImage(source: PreviewMediaSource): LandingPreviewPost["image"] {
  const uploaded = safePreviewImageUrl(source.imageUrl);
  if (uploaded) {
    return { url: uploaded, kind: source.mediaType === "video" ? "video-poster" : "photo" };
  }

  // Legacy URL-only posts may have no saved metadata. Generate a still from an
  // exact-host, validated video ID; never interpolate arbitrary supplied URLs.
  const textUrls = (source.mediaText ?? source.text ?? "").slice(0, 8192).match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) ?? [];
  for (const url of [source.linkUrl, ...textUrls.slice(0, 12)]) {
    const video = parseYouTubeUrl(url);
    if (video) return { url: `https://img.youtube.com/vi/${video.id}/hqdefault.jpg`, kind: "video-poster" };
  }

  const article = safePreviewImageUrl(source.linkImage);
  return article ? { url: article, kind: "article" } : null;
}

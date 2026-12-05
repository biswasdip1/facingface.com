import { useEffect, useState } from "react";
import { Newspaper } from "lucide-react";

function usableImageUrl(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  const src = value.trim();
  if (src.startsWith("/") && !src.startsWith("//") && !src.includes("\\")) return src;
  try {
    const url = new URL(src);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export default function NewsThumbnail({ src }: { src?: string | null }) {
  const imageUrl = usableImageUrl(src);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [imageUrl]);
  return <span className="ff-news-thumbnail" aria-hidden="true">
    {imageUrl && !failed
      ? <img src={imageUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      : <Newspaper size={25} aria-hidden="true" />}
  </span>;
}

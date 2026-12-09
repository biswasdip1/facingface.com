export const DANCE_LIVE_MAX_DURATION = 31;
export const DANCE_LIVE_MAX_SOURCE_DURATION = 120;
export const DANCE_LIVE_MAX_INPUT_BYTES = 32 * 1024 * 1024;
export const DANCE_LIVE_MAX_OUTPUT_BYTES = 12 * 1024 * 1024;
export const DANCE_LIVE_EFFECTS = [
  "none",
  "warm",
  "vivid",
  "mono",
  "mirror",
] as const;
export const DANCE_LIVE_MUSIC_IDS = [
  "dl-ne-01",
  "dl-ne-02",
  "dl-ne-03",
  "dl-ne-04",
  "dl-ne-05",
  "dl-en-01",
  "dl-en-02",
  "dl-en-03",
] as const;
export const DANCE_LIVE_MIME_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-matroska",
  "video/ogg",
] as const;
export type DanceLiveEffect = (typeof DANCE_LIVE_EFFECTS)[number];
export type DanceLiveMusicId = (typeof DANCE_LIVE_MUSIC_IDS)[number];
export type DanceLiveAudience = "public" | "private";
export type DanceLiveStatus =
  | "draft"
  | "pending"
  | "approved"
  | "rejected"
  | "discarded";
export interface DanceLiveClipDTO {
  clipId: number;
  videoUrl: string;
  thumbnailUrl: string;
  caption: string;
  audience: DanceLiveAudience;
  status: DanceLiveStatus;
  duration: number;
  musicId: DanceLiveMusicId | null;
  author: { id: number; name: string | null; avatar: string | null };
  feedPostId: number | null;
  shareToFeed: boolean;
  createdAt: string;
  reviewReason: string | null;
}
export interface DanceLivePageDTO {
  items: DanceLiveClipDTO[];
  nextCursor: number | null;
}
export interface DanceLiveReportDTO {
  id: number;
  reason: string;
  createdAt: string;
}
export interface DanceLiveReviewClipDTO extends DanceLiveClipDTO {
  reports: DanceLiveReportDTO[];
}
export interface DanceLiveReviewPageDTO {
  items: DanceLiveReviewClipDTO[];
  nextCursor: number | null;
}
export interface DanceLivePrepareInput {
  videoBase64: string;
  mimeType: (typeof DANCE_LIVE_MIME_TYPES)[number];
  trimStart: number;
  duration: number;
  effect: DanceLiveEffect;
  musicId: DanceLiveMusicId | null;
  originalVolume: number;
  musicVolume: number;
}

// Deterministic prefilter, not a substitute for administrator video/audio review.
// Normalize common obfuscation, zero-width characters and Unicode variants.
const prohibited =
  /\b(?:f+(?:u+|a|\*)c+k+(?:er|ing|ed|s)?|shit(?:ty|head|s)?|bullshit|bitch(?:es)?|cunt(?:s)?|motherfucker|asshole(?:s)?|dick(?:s)?|cock(?:s)?|pussy|porn(?:ography|ographic|hub)?|xxx|nudes?|nudity|naked|sex(?:ual|ually|ting)?|sexy|blowjob|handjob|masturbat\w*|orgasm\w*|rape|rapist|onlyfans|striptease|slut(?:s)?|whore(?:s)?|fuckoff|muji|machikne|maderchod|madarchod|bhosdi|randi)\b/i;
const nepaliProhibited = /(?:मुजी|मादरचोद|भोसडी|चिक्ने|रन्डी|यौन|अश्लील|नग्न)/u;
export function normalizeDanceLiveText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .replace(/\r\n?/g, "\n")
    .trim();
}
export function validateDanceLiveText(
  text: unknown,
  maxLength = 500,
): { valid: boolean; text: string; reason?: string } {
  if (typeof text !== "string")
    return { valid: false, text: "", reason: "Text is required." };
  const normalized = normalizeDanceLiveText(text);
  if (normalized.length > maxLength)
    return {
      valid: false,
      text: normalized,
      reason: `Text must be at most ${maxLength} characters.`,
    };
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(normalized))
    return {
      valid: false,
      text: normalized,
      reason: "Unsupported text characters.",
    };
  const folded = normalized
    .toLowerCase()
    .replace(
      /[013457@$!]/g,
      (c) =>
        ({
          "0": "o",
          "1": "i",
          "3": "e",
          "4": "a",
          "5": "s",
          "7": "t",
          "@": "a",
          $: "s",
          "!": "i",
        })[c]!,
    );
  const separated = folded.replace(
    /\b(?:[a-z][\s._*\-]+){2,}[a-z]\b/g,
    (word) => word.replace(/[\s._*\-]/g, ""),
  );
  if (
    prohibited.test(folded) ||
    prohibited.test(separated) ||
    nepaliProhibited.test(normalized)
  )
    return {
      valid: false,
      text: normalized,
      reason: "Use family-friendly language without obscene or sexual content.",
    };
  return { valid: true, text: normalized };
}
export function isDanceLiveTextSafe(text: unknown, maxLength = 500): boolean {
  return validateDanceLiveText(text, maxLength).valid;
}

/** The eight supplied original tracks; filenames are never renamed or duplicated. */
export const DANCE_LIVE_MUSIC = [
  {
    id: "dl-ne-01",
    file: "01-nepali-nachau-sathi.mp3",
    title: "Nachau Sathi",
    nativeTitle: "नाचौँ साथी",
    language: "Nepali",
    duration: 31,
    src: "/dance-live/music/01-nepali-nachau-sathi.mp3",
  },
  {
    id: "dl-ne-02",
    file: "02-nepali-ghamko-taal.mp3",
    title: "Ghamko Taal",
    nativeTitle: "घामको ताल",
    language: "Nepali",
    duration: 31,
    src: "/dance-live/music/02-nepali-ghamko-taal.mp3",
  },
  {
    id: "dl-ne-03",
    file: "03-nepali-sahar-ko-chaal.mp3",
    title: "Sahar Ko Chaal",
    nativeTitle: "शहरको चाल",
    language: "Nepali",
    duration: 31,
    src: "/dance-live/music/03-nepali-sahar-ko-chaal.mp3",
  },
  {
    id: "dl-ne-04",
    file: "04-nepali-rangilo-din.mp3",
    title: "Rangilo Din",
    nativeTitle: "रङ्गिलो दिन",
    language: "Nepali",
    duration: 31,
    src: "/dance-live/music/04-nepali-rangilo-din.mp3",
  },
  {
    id: "dl-ne-05",
    file: "05-nepali-himal-ko-hawa.mp3",
    title: "Himal Ko Hawa",
    nativeTitle: "हिमालको हावा",
    language: "Nepali",
    duration: 31,
    src: "/dance-live/music/05-nepali-himal-ko-hawa.mp3",
  },
  {
    id: "dl-en-01",
    file: "06-english-move-together.mp3",
    title: "Move Together",
    nativeTitle: "",
    language: "English",
    duration: 31,
    src: "/dance-live/music/06-english-move-together.mp3",
  },
  {
    id: "dl-en-02",
    file: "07-english-bright-little-steps.mp3",
    title: "Bright Little Steps",
    nativeTitle: "",
    language: "English",
    duration: 31,
    src: "/dance-live/music/07-english-bright-little-steps.mp3",
  },
  {
    id: "dl-en-03",
    file: "08-english-here-we-shine.mp3",
    title: "Here We Shine",
    nativeTitle: "",
    language: "English",
    duration: 31,
    src: "/dance-live/music/08-english-here-we-shine.mp3",
  },
] as const;

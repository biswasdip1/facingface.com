# FacingFace Dance & Live implementation

## Approved scope

Build D&L into the complete cumulative website source from the Copy URL and article-preview update of 9 December 2026. Keep all existing features and external Render/PostgreSQL infrastructure. Deliver one website ZIP with source at its root. Do not deploy or change Apple or Android releases.

Dance supports camera recordings and uploaded videos, trimmed to at most 31 seconds. Users choose basic effects and one of eight original tracks, preview the actual exported video, then explicitly publish. Also post to my Feed starts off. The audience defaults to the saved Public/Private preference; Private means the owner and accepted friends, with block checks. Drafts remain owner-only and unpublished.

Group Live supports a host, viewers and moderated text chat. D&L sessions end after ten minutes; existing ordinary Live remains five minutes. There is no co-host camera, replay, automatic recording or automatic Feed publication.

Family-friendly rules prohibit nudity, explicit sexual content and obscene language. New dance submissions require administrator review before appearing to other people or creating an optional Feed post. This provides a working moderation path without trusting the existing disabled/fail-open external AI service. Administrators review the exported video including its audio, approve or reject, and handle reports. Chat uses server-side text filtering and reports. Live video and voice cannot be guaranteed violation-free; hosts and administrators can end a reported session.

## Implementation

Add a separate protected D&L tRPC router and additive D&L tables, leaving the existing schema and global migration history intact. Bootstrap only the new tables on startup. Use existing PostgreSQL transactions to approve a clip and create its optional personal Feed post together, referencing the same video file. Store D&L media outside the public media tree and serve it through authenticated access checks, with private/no-store caching and range playback.

Use the bundled ffmpeg executable to decode/validate input, trim, render effects, mix optional original music with original audio, export MP4 and derive thumbnails. Reject invalid files and finished videos over 31 seconds. Preview is the exported result, not just CSS. Bound input size, render concurrency and processing time. Music is a static local asset bundle, loaded only in D&L.

Persist ten-minute Live policy in a separate D&L Live table. Extend existing signaling and client components through an optional scoped policy, without extending ordinary Live. Protect both legacy list/get APIs and signaling from private D&L room exposure. Use database-backed moderated chat with bounded polling and host/admin controls.

## Project structure

- `server/danceLive/`: additive tables, media processing/storage/access, review, clip publication and protected API.
- `server/danceLiveLive.ts`: persisted group Live policy, access and chat API.
- `shared/danceLive.ts`: limits, effect/music IDs and safe text rules shared with the client.
- `client/src/components/danceLive/`: recording/upload studio and Live room controls.
- `client/src/pages/DanceLive.tsx`: Watch/Create/Live area and administrator review.
- `client/public/dance-live/music/`: eight final original MP3s and catalog.
- Existing App/navigation/server startup/router: narrow integration hooks only.

## Design

Reuse FacingFace's existing Option 2 design, typography and all six themes. D&L is a visible compact entry before desktop Search and replaces the mobile Reels dock slot without removing the old Reels route. The page spells out Dance & Live, with Watch, Create and Live tabs. Use theme-aware surfaces, readable labels and compact vertical video cards. Controls distinguish recording, rendering, preview and publishing. Camera and microphone stop on cancellation or leaving. Do not add unrelated hero images, change Page/Public Group headers or redesign Feed/Profile.

## Dancer logo and navigation amendment — 9 December 2026

Use the supplied `d3.jpg` simple dancer silhouette for D&L because it remains recognizable at navigation size. Preserve its pose, remove only empty white background/margins and downscale to a small transparent local asset. A shared `DanceLiveIcon` component uses the asset as a current-color mask, so it follows existing theme/active/focus colors rather than displaying a white square in dark themes.

Move D&L from beside the brand/search area into the desktop main navigation immediately after Home. Keep it visible at all desktop breakpoints. On mobile, replace only the Calls dock slot with D&L and restore Reels as the last original dock destination. Calls remains available through the existing account menu, including its missed-call badge. Preserve navigation behaviors and all Dance & Live/backend/music features. Accumulate this amendment in the latest complete Website ZIP without deployment or native release changes.

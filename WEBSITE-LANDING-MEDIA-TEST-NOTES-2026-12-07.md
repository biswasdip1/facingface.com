# Landing preview media and motion — verification notes

## Diagnosis and repair

The unauthenticated scrolling preview selected uploaded images and video posters but omitted saved article `linkImage` data and did not derive thumbnails from YouTube links. Its public selection, moderation and privacy restrictions were already correct and remain unchanged.

The bounded read query now obtains optional saved link metadata through legacy-compatible JSON-key lookups; older databases without these physical columns return null rather than failing all previews. Only a sanitized still-image URL and image kind are added to the existing minimal display projection. The public DTO remains exactly id/excerpt/date/author/image; raw source link metadata, full post rows, contact/auth fields and video/audio URLs are not exposed. The query still caps at 12 ordinary eligible public posts, with Page/Group, private, flagged, reported, scheduled, reshared and removed/deleted/suspended content excluded as before.

Read-only review identified a legacy edge case: a YouTube link after or split across the 280-character excerpt could not be found when saved link metadata was absent. A separate server-only scan of at most 8192 text characters now covers that case. The public excerpt remains capped at 280; the detection text never leaves the DTO projector. Added contracts cover positions 270, 281 and 1000 and assert the actual short/long SQL projections and absence of detection-only sentinel text from the response.

Still-image priority is uploaded public photo/poster, then a fixed-host thumbnail derived from an exact-host valid YouTube video ID, then a safe saved article featured image. No metadata fetch, arbitrary server-side URL request, new cache, database write, schema migration or external player is introduced. The existing strict client YouTube parser was moved byte-for-byte to `shared/youtube.ts`; the client module re-exports the same API. Existing signed-in YouTube behavior is retained.

The animation multiplier changes from 1.5 to 1.8: a 20% speed increase over the delivered version, with 27 CSS pixels/second for taller sequences and the original timing-floor logic preserved (now a 25-second minimum loop). The one-minute query refresh and existing pause/reduced-motion conditions are unchanged.

## Verification

Final TypeScript, 654 regression tests passed (18 skipped, 0 failed), and frontend/backend production build passed in the workspace. A newly extracted, secret-free corrected candidate independently passed `npm ci`, TypeScript, the same 654 tests/18 skips/0 failures, and production build at 12:21 UTC. That fresh verification records the exact non-document payload hashes, which final packaging must preserve. The earlier candidate with 653 passing tests was superseded by the reviewed long-link correction; neither candidate is the final delivery archive.

All ten guarded Chromium fixture groups passed in one run. The actual guest landing route, providers, component and CSS were used, with API reads and synthetic images fulfilled in the test browser. The six themes each passed at 320, 390 and 1536 pixels: article artwork, YouTube still poster/badge and uploaded photo decoded and displayed within the clipped preview; no page/preview horizontal overflow, player or direct preview link was introduced. Loading, single/static, empty, failure/retry, deliberate broken-image fallback and same-post refreshed-URL recovery passed.

Computed and measured motion passed at approximately 27 CSS pixels/second for taller lists, and the actual two-post short-list floor was 25 seconds. Pause/Resume, hover, post focus, auth-field focus, synthetic touch start, native wheel and reduced-motion static scrolling passed. Clicking a preview card still opened the unchanged sign-in prompt without entering credentials or submitting authentication. There were zero uncaught page errors, unexpected console errors, browser API forwarding, external requests forwarded, mutations, uploads, forbidden attempts or authentication submissions. Deliberate fixture 404/query errors and blocked optional-resource console errors are retained transparently in the evidence; real publisher images/fonts were not requested.

Source contracts verify the optional legacy-safe SQL keys and bounded short/long text projections, exact public projection, sanitized image priorities, exact-host YouTube recognition, no metadata fetch, retained one-minute refresh and byte-identical cumulative Page/Group/Profile/Feed/composer/auth/backend/config/dependency files. The parser extraction is byte-identical to the previous client parser. The independent read-only review’s concrete long-post gap was fixed and covered; no unrestricted fallback query was added.

Local evidence: `qa/results/landing-media-2026-12-07/`, with the final source check logs in `long-link-recheck/`. Fresh corrected package receipt: `/home/ubuntu/facingface-deploy/landing-media-reviewed-clean-verification-2026-12-07/verification.json`. Bulky browser QA evidence is excluded from the slim delivery ZIP, while source tests, this note and all functional source/assets remain included. ZIP integrity, path/root layout, previous payload retention and final clean-verified source-hash equality are enforced by packaging. No live-service success is claimed.

## Limits and unchanged behavior

All previous source/assets and cumulative changes are retained, including the Page-only banner fix, unchanged Public Groups/personal Profile/Feed and all six themes/authentication. Publisher images or YouTube thumbnails can be missing or blocked. Articles with no safe saved featured image stay text-only; failures show Image unavailable. No automatic backfill or re-scraping was performed. Physical-device WebKit/native, real authentication/authorization, uploads and database persistence are not verified by sample fixtures.

No production account/database/media mutations, live deployment, native build or Apple/Google Play action occurred; the supplied screenshot was not reopened. Existing production dependency advisories remain 16 (7 low, 3 moderate, 6 high, 0 critical); no dependency updates or security-clearance claim.

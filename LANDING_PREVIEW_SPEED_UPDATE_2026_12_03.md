# Faster public previews — 3 December 2026

## Included in this website package

The signed-out landing page's public status/post preview now moves upward **50% faster** than the previously delivered 26 November layout/theme version. For each measured sequence, the previous duration `max(45 seconds, height / 15)` is divided by 1.5. Short lists retain a 30-second minimum loop duration; taller sequences move at 22.5 CSS pixels per second rather than 15. The initial premeasurement duration is also divided by 1.5.

Only visual timing has changed. This does not speed up manual page scrolling, the signed-in feed or API polling, and does not add fake posts. Previews still use the existing privacy-filtered endpoint.

Preserved without changes: desktop previews on the LEFT and sign-in on the RIGHT; phone sign-in first; five saved themes alongside Pause; persistent Pause/Resume; hover/focus/touch/wheel/hidden-tab/offscreen pausing; reduced-motion mode; one-post static display; sign-in requirement for interactions; 13+ declaration; login/passkey/2FA handlers; YouTube tap-to-watch safeguards; report-schema compatibility and moderation fail-closed behavior; all signed-in features, server/schema/storage configuration, dependency versions and lockfiles.

## Validation

- TypeScript: passed.
- Production frontend/backend bundle build: passed; application server not started or deployed.
- Full unit/regression suite: 490 passed, 18 skipped. Database/integration gates were not enabled; no claim of production database testing for this visual-only change.
- Isolated built-frontend Chromium checks: measured 1.5x speed, persistent Pause/Resume, reduced motion, sign-in gating, no media autoplay, empty/error states, 13+ sign-up gate, 2FA/back, verification resend/passkey errors, phone/tablet sizes, short-list loop coverage, hidden/offscreen/touch/wheel pause and ResizeObserver fallback. All API calls mocked and external requests blocked; no production activity.
- Archive verification retains every entry from the 336-file cumulative baseline. Only the preview component differs among those entries. Adds this note, a pure timing helper and 14 focused tests. No secrets, dependencies, compiled output, native binaries or QA fixtures included.

## Deploying

This is a **complete website source** package, not a patch-only archive or an iOS/Android upload. Deploy through the same GitHub-to-Render process used for the last website ZIP. Preserve the existing Render environment variables and persistent media disk. This adjustment adds no database fields or manual migration steps. Do not upload this ZIP to TestFlight or Play Console.

The live website is unchanged until the owner deploys. This website adjustment does not require a native rebuild. The separately saved iOS momentum candidate **does** require a new iOS build when authorized.

## Proposed Option 2 redesign — not implemented in this archive

Recommended before the next TestFlight round: retain FacingFace's name/logo and all existing functionality, while developing a coherent identity through navigation, feed-card design, profile hierarchy, typography and controls. Give existing community groups/pages/events prominence, consistent with the Nepalese-community purpose and access for everyone. Keep authentication on the landing page and retain the current desktop/phone column order. Avoid copying another platform's original artwork or distinctive presentation. A redesign is not legal clearance of a name/logo.

Review desktop and phone layouts in a separate staging copy before merging. Preserve routes, API contracts, privacy/moderation and billing policies; do not change data models for visual reasons. Regression-test authentication, posts/comments/reactions, groups/pages, messages, foreground calls, media, account deletion and native free-mobile rules before deployment. Then test the deployed website with the separately saved iOS momentum change in a new TestFlight build. No native build/upload or Apple review submission is authorized by this website adjustment.

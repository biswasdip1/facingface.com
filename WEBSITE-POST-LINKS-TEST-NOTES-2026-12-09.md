# Page and Feed post-link verification

## Delivered behavior

Existing numeric post IDs provide unique stable `/post/:id` addresses. Share now offers separate Share post, Copy link and Open post options. The timestamp opens the same post. Copy remains available on devices with native sharing and has a manual-selection fallback when clipboard permission is unavailable.

Public Page posts open directly for visitors. Their detail view uses the Page name/logo and Back to Page, while account IDs retain management permissions. The full text opens expanded. Signed-in readers retain the existing comments, reactions, media, editing and other post tools.

Feed links retain sign-in. Password login returns to the exact local post path and optional focused-media index. Existing two-factor/passkey same-page reloads remain unchanged. Query-supplied redirect URLs are ignored.

Guest Page details use read-only post controls. Protected text/caption translation controls are hidden and their callbacks are guarded. They do not mount member-only poll, edit-history, comment or reaction widgets, or issue protected share/reshare/bookmark count queries. Sign in to react or comment opens the existing login at the same post address. Copy/share works without recording an unauthenticated mutation.

## Automated checks

The workspace and a fresh secret-free extracted candidate passed TypeScript, 705 tests / 18 skipped / 0 failed and frontend/backend production build. The final archive's integrity manifest includes the fresh extracted-source installation, TypeScript, full-suite and build receipt with exact test totals and file hashes.

New tests execute the real detail-query callback and actual Share/Copy callbacks with synthetic injected dependencies. They cover Page-only guest filtering, modern/legacy Page identity, durable IDs/counts, denied/missing posts, inaccessible reshare originals, native sharing, cancellation, clipboard success and manual fallback.

Dependency-injected visibility tests cover public and private Feed audiences; public Page visitors; private Page approved followers, administrators and owners; pending/stranger/anonymous denial; author-only private-Page denial; blocks in both directions; flagged, missing and suspended records; scheduled records; and malformed/unsafe IDs and legacy markers. No backend import, database call, network request or credential is needed by those tests.

Source contracts cover timestamp and identity links, full text/comments/focused media, safe password destinations, unchanged two-factor/passkey handlers, guest query/widget gates and the existing route manifest. Sample-only HTTP checks returned HTML 200 for two synthetic post URLs, including focused media, and JSON 200 for the route manifest containing `/post/:id`. These checks confirm deep-link serving, not real production post content.

## Cumulative preservation

Seven existing application files have narrowly reviewed changes. Exact reversible edit regions recover every previous byte outside those changes under the original hashes. Earlier Page-banner, landing-media and profile/composer preservation tests retain their original baseline hashes after removing only those authorized regions.

The personal Feed, GroupView, personal Profile, Page banner stylesheet, all six theme palettes, composer, landing thumbnail selection/scroll speed, schema, dependency manifests and Render configuration remain byte-identical. No application file or functional asset is removed from the preceding small complete ZIP.

The first regression run exposed one stale Page-banner hash assertion after the authorized Page identity link was added. Its normalization now removes that exact link change before the existing banner normalization; the original hash remains enforced. The full final run passes. Independent review also caught member-only widgets in the new guest detail; the read-only guest mode fixes that integration issue without making any mutations public.

## Visibility tightening

The shared post resolver now verifies the actual Page for dedicated and canonical legacy markers. Private Page content requires approved membership or Page administration. Missing/suspended Pages and malformed Page markers fail closed. The same guard also applies to existing interaction and reshare endpoints using that resolver.

A non-null scheduledAt remains unpublished to other readers until the existing publication process clears it, including overdue scheduled jobs. Authors retain access subject to moderation and Page permissions. No schedule, audience or Page visibility is rewritten.

## Release limits and deployment status

No live production account, database, uploaded media, API mutation or native release was used. No browser or physical-device testing was performed for this feature. Production session cookies, actual Page articles, publisher media availability, mobile-native sharing and Safari behavior should be checked after the owner deploys the source.

The source is saved unpublished. No GitHub/Render production deployment, Apple review change or Android release action occurred. The archive's manifest identifies the saved checkpoint and records deploymentPerformed as false.

Dependencies are unchanged. The previously disclosed production audit has 16 findings, including 6 high; this interface/permission amendment is not a dependency-security update.

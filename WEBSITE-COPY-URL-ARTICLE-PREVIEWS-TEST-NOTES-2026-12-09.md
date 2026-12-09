# Copy URL and Page article preview test notes

## Final verification

The workspace and a fresh, secret-free extracted source ZIP passed dependency installation, TypeScript, the full regression suite and the frontend/backend production build. Final tests: **855 passed, 18 skipped, zero failed**. The build emits the existing FacingFace branded share image and the Node production entry point.

Five focused UI tests check the rendered copy icon/label, default Share trigger/count, common Page/Feed post-header placement, manual clipboard fallback wiring and exact cumulative preservation. Existing actual copy/share callback fixtures also pass. A classic-JSX issue in the Node-only test harness was corrected without adding a runtime workaround.

The backend has 145 tests using injected read-only data and a real ephemeral loopback Express HTTP fixture. They cover saved-photo priority and branded fallback, normal/crawler/HEAD requests, unsafe URLs, escaped article content, duplicate metadata removal, preserved scripts/React root, fixed canonical URLs, malicious Host/cookies, database failure and visibility changes. The tested middleware is the same exported handler wired before production static serving.

Initial fixture-only failures were corrected. Read-only review found one runtime compatibility issue: restored legacy uploaded photos were over-rejected. A narrowly allowed production-origin `/manus-storage/media/<numeric-owner>/<image-key>` path now uses the existing anonymous restored-media proxy. The final full suite and fresh package verification include this correction.

## Privacy and images

Private Pages, personal Feed content, moderated/unpublished posts, missing/suspended Pages and inaccessible records do not enter public preview text or photos. Page reshares and deletion-scheduled records deliberately receive generic previews rather than inheriting another post's media. Private originals are not fetched for preview inheritance.

The server selects a suitable saved uploaded photo, additional photo or article link image. Raw video/audio URLs, credential-bearing URLs, arbitrary API/private/storage paths and unsafe image locations are rejected. Supported restored public post-photo paths are retained. No network fetch, DNS probe or new media signing is performed while rendering a preview.

If no suitable saved image exists, the preview uses FacingFace's existing branded share image. Remote image availability is not verified; a publisher can later remove an external image. Sharing services may cache an older preview.

## Preservation and packaging

Only three existing runtime files change: PostCard, PostLinkActions and the Vite/static HTML-serving module. The new preview module is added separately. Exact reversible regions restore the preceding permalink checkpoint and retain every older baseline hash assertion.

PageView, GroupView, Feed, Profile, database queries, routers, schema, dependencies, home branding, themes, landing media/scroll behavior, Render configuration and media storage are unchanged. The complete candidate contains 401 files and retains every file from the preceding 394-file slim ZIP. No functional source or asset is removed. Archive CRC, path, duplicate, root-layout and source-hash checks passed.

Fresh verification is recorded outside the source tree at `facingface-deploy/post-sharing-clean-verification-2026-12-09/verification.json`. The final named ZIP must match every clean-verified non-document source hash and be generated from the saved unpublished checkpoint. Historical archives remain intact.

## Limits and release status

No live Render deployment, real published Page article, sharing-platform cache refresh, external publisher-image check, physical iPhone/Android or browser layout test is claimed. HTTP fixtures verify backend output without production startup or live database access. Vite/production serving placement is source-checked. The separate sample-only preview status endpoint returned HTTP 200.

No production account/database/media operation or native-store action occurred. D&L is not implemented and the separate original music pack is not installed. Existing dependency advisories remain outside this scoped update; no security-clearance claim or force upgrade is made. Deployment remains with the user's existing GitHub/Render workflow.

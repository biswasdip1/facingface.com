# FacingFace — landing article and YouTube images, 7 December 2026

This is the complete cumulative website source, not a patch-only ZIP. All previous refinements, including the Page-only full-banner/mobile-details repair, are included. Public Groups and personal Profile behavior remain unchanged.

## What is repaired

The scrolling **Happening on FacingFace** landing preview now includes available saved article featured images. Valid YouTube links, including URL-only posts without saved thumbnail metadata, receive a still thumbnail. Uploaded photos/video posters retain priority. No YouTube player, embed, autoplay or direct video navigation is added: visitors still sign in to open posts, watch videos, react and comment.

The automatic roll is **20% faster than the previous delivered version**. Pause/Resume, hover/focus, typing, touch/wheel, visibility and reduced-motion handling are preserved. This does not change the signed-in Feed's manual scrolling or the one-minute preview refresh interval.

Images are dependent on the publisher/YouTube allowing them to load. An article with no saved image remains text-only, and failed image requests show a clear unavailable fallback. The anonymous preview does not fetch arbitrary article pages, backfill the database, or bypass publisher restrictions. Previously cropped uploaded artwork cannot be reconstructed.

## Deploy the whole source

Extract this ZIP. Project files and folders are directly at the archive root. Copy **all extracted files and folders** into your existing GitHub Desktop repository working folder, replacing matching source files; preserve `.git`, private environment files and local data. Review, commit and push using the branch your existing Render service deploys. Start with this dated guide; older included guides and test notes are historical.

Keep production build `npm ci && npm run build`; start `node dist/_core/index.js`; health `/api/health`; existing PostgreSQL connection, secrets and `/var/data` media disk. Keep global startup migrations disabled. No new migration, dependency installation choice, database reset, native IPA/AAB or App Store/Play Console step is required.

Do not deploy `node qa/preview.mjs`: that is a disconnected sample-only preview. Only its small file and warning README remain in the slim ZIP for a source regression; its bulky sample assets/screenshots/browser scripts are intentionally omitted. All application code, functional assets, tests, migrations and existing settings are retained. The earlier full QA-rich backup and prior delivered ZIPs are preserved separately.

## Verification and status

Current results and limits are in `WEBSITE-LANDING-MEDIA-TEST-NOTES-2026-12-07.md`; the package manifest records the source checkpoint and payload hashes. Manus saves this source unpublished and does **not** deploy it to your live website. This is source, not a production database/media backup.

Existing dependency advisories remain unchanged (16 production findings including six high severity, none critical). A layout/media-preview repair is not security clearance. Real account/database/upload persistence, publisher availability and physical Safari/native-shell behavior remain deployment/release checks.

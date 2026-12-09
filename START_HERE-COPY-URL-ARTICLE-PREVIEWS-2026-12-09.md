# FacingFace: Copy URL and Page article sharing previews

This complete source ZIP makes each Page and Feed post easier to link to. A visible **Copy URL** button sits beside the post timestamp. It copies the existing unique `/post/:id` address without requiring the Share menu. The existing Share menu and Open post action remain available.

When a published public Page article URL is shared, its initial HTML supplies article-specific preview metadata. A usable article photo is selected from the post's saved image fields. If no suitable photo is saved, the preview uses FacingFace's existing branded share image.

Public Page articles still open directly for visitors. Feed links keep their sign-in requirement and return to the specific post after sign-in. Private or restricted content is not put into public preview text or images. Page and Public Group inline URL-preview restrictions remain unchanged.

## Deploy when you are ready

Extract the ZIP. The website source files and folders are at its root, not inside another project folder. Use your existing GitHub Desktop workflow to update the repository's source files, then commit and push when you are ready for the combined update.

Keep your existing Render service, database, persistent media, environment variables and saved secrets. Do not delete `/var/data` or reset the database. No new database migration or music-service configuration is required for this update.

Use the existing Node/Express production service. Per-article preview metadata is served by the backend; uploading only static frontend files will not provide these dynamic previews. The existing production commands remain `npm ci && npm run build` and `npm start`.

After deployment, open a public Page article, use its Copy URL button and share that exact address. An article with a photo should expose that image; an article without a photo should expose the FacingFace share image. Sharing services decide how they display previews and may keep a cached older preview.

If the clipboard is unavailable or denied, the app opens a selectable URL for manual copying. No permission change or clipboard workaround is needed.

## Scope of this ZIP

All previous website amendments are retained, including the distinct design, fonts, six themes, compact Feed entry, profile cover controls, Page banners, landing media previews, faster landing roll and privacy-aware unique post links. The ZIP excludes dependencies, builds, credentials and large non-production QA assets.

D&L remains a planned feature. The separate original music pack is not installed by this ZIP. No Apple or Android release is changed, and no deployment has been performed on your behalf.

The accompanying `WEBSITE-COPY-URL-ARTICLE-PREVIEWS-TEST-NOTES-2026-12-09.md` records the final verification and its limits. Keep the earlier deployment archives as backups.

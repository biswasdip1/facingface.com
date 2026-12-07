# FacingFace — Page banner fix, 6 December 2026

This is the complete cumulative website source, not a patch-only download. Start with this guide for the new package; the older dated guides describe earlier completed refinements and their historical evidence.

## What changed

Pages now show the whole uploaded banner rather than cropping it to fill a fixed-height box. The existing Change Cover control is below the artwork, so it does not cover its lettering. On mobile, the Page logo is followed by a full-width, left-aligned name, handle, metadata, clickable website and description. Long text wraps instead of being squeezed beside the logo. The Page editor’s cover preview also shows the whole image.

**Public Groups are unchanged**, as requested. The personal Profile, Feed, posting editor, all six themes, landing page, stories and news refinements remain included. Page handlers, uploads, permissions, follow controls, administration, posts, media, comments/reactions and Page-to-Feed isolation are preserved. No backend, dependency, database schema, Render configuration or native app changes are needed.

## Use the complete source

Extract the ZIP. It contains `client/`, `server/`, `shared/`, `drizzle/`, package files and the other project files directly at its root—there is no extra enclosing project folder.

Using the GitHub Desktop working copy that you successfully used previously, copy **all extracted contents, including the folders**, into the existing FacingFace repository folder and replace matching source files. Keep your repository’s `.git` folder, private environment files and local data; do not delete them. Review the changes, commit and push to the branch your Render service already deploys. These steps are for your deployment; Manus has not pushed to your personal GitHub deployment branch or deployed the website.

Keep the current production settings: build `npm ci && npm run build`; start `node dist/_core/index.js`; health check `/api/health`; existing PostgreSQL connection, secrets and `/var/data` media disk. Keep global startup migrations disabled. Do not reset the database, run new migrations, or deploy `node qa/preview.mjs`.

## Why the ZIP stays small

Every previous application source file and functional asset is retained. Only bulky non-production QA screenshots, browser scripts, reports and sample media are omitted, as in the previous slim package. `qa/preview.mjs` and `qa/README.md` remain because a source regression reads the preview fixture. Its missing visual QA assets are intentional; it is not a production command. The earlier full QA-rich backup is preserved separately.

## Verification and limits

See `WEBSITE-PAGE-BANNER-TEST-NOTES-2026-12-06.md` and `PACKAGE-MANIFEST.json` for the current verification record. The saved version remains unpublished. This ZIP is source, not an IPA/AAB or a backup of your production database/uploaded media. No Apple or Google Play action was performed in this repair.

Existing production dependency advisories remain unchanged: 16 findings, including 6 high severity and no critical findings. This layout repair is not security clearance. Physical-device Safari/native-shell behavior and real account/database/upload persistence remain release checks.

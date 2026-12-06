# FacingFace — smaller complete deployment package

This is the same saved website version as `FacingFace-Website-Complete-Compact-Entry-2026-12-05.zip`, with every application source file and functional asset preserved byte-for-byte. All prior cumulative refinements remain included. The original full ZIP is retained as the backup containing complete test evidence.

## Why this ZIP is smaller

Only bulky non-production QA screenshots, logs, reports, sample images/media and browser-check scripts are excluded. The tiny `qa/preview.mjs` file remains because one source regression reads it, along with its README warning. Do not start or deploy this preview harness. Its visual/browser fixture assets are intentionally not included.

The Red-theme background image, all fonts, permanent brand icons/share images, client/server/shared code, schema/migrations, dependencies/lockfiles, source tests and Render/build settings remain unchanged. No application image was resized, recompressed or removed. ZIP size is not the amount downloaded on every website visit.

## Deploying

Use `START_HERE-DEPLOY-2026-12-05.md` for the existing GitHub Desktop and Render procedure. Source is at the archive root. Keep `npm ci && npm run build`, `node dist/_core/index.js`, the existing database, media disk, environment variables and disabled global startup migrations. No new migration, database reset or native build is introduced.

Copying this ZIP over an existing checkout does not automatically delete old QA files already in that checkout. To reduce repository size as well, after keeping the full backup you can remove `qa/results/`, `qa/screenshots/`, `qa/assets/` and the excluded QA browser-check scripts from your local checkout, retaining `qa/preview.mjs` and `qa/README.md`. Review and commit those removals normally. Never remove application assets, `brand-assets/`, schema/backend files, credentials, database data or the Render `/var/data` media disk to reduce this ZIP.

## Checks and limits

All retained original payload files match the complete archive byte-for-byte. ZIP CRC, duplicate/path checks and application retention are verified. The final receipt/manifest records the clean-install, TypeScript, 609-passed/18-skipped regression and production-build checks for the slim payload when supplied. Earlier nine-case sample UI evidence remains in the full backup; no new browser pass is needed or claimed for unchanged application source. Historical QA paths in older documents refer to that full backup.

Existing production dependency advisories, including six high-severity findings, remain unchanged; this is not security clearance. No live deployment, account/database/media operation or native/Apple action occurred. This package is website source, not a database/media backup.

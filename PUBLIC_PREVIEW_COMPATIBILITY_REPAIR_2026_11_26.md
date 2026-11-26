# Public landing-preview compatibility repair — 26 November 2026

This is the complete cumulative FacingFace website source, based on `FacingFace-Website-Clean-Landing-and-Preview-Complete-2026-11-26.zip`. It is a website package for the existing GitHub/Render project, not an Android or iOS release. All 332 baseline files are retained. Only `server/landingPreview.ts` has a runtime-source change; this note and four isolated PostgreSQL regression tests are added.

## What was found

The live anonymous `landing.preview` endpoint returned HTTP 500 during read-only checks on 26 November. The public health endpoint reported that the database was connected. The right-hand panel therefore showed its unavailable/error state instead of receiving posts to animate. The existing scrolling animation was present in the latest source.

A separate, reproducible compatibility defect was identified using synthetic data in a local PostgreSQL 16 fixture. The preview query referenced the optional physical `posts.videoPosterUrl` column. If that newer display-only column was missing, PostgreSQL rejected the whole query with SQLSTATE `42703`, including requests for text-only posts.

The production response does not disclose its underlying SQL error. The owner has been asked for the Render service log immediately after pressing “Try again.” Until that log identifies the production cause, the missing-poster defect is a verified local finding, not a confirmed explanation of the live HTTP 500. This archive is build-verified source; it is not a claim that the currently deployed endpoint has recovered.

## The narrow correction

For a video preview, the query now uses `to_jsonb(posts) ->> 'videoPosterUrl'` rather than directly referencing the optional column. With the column present, the existing poster URL is preserved. Without it, the value is null and an eligible video with text can still supply a text-only preview. Image posts continue using their image URL. No video/audio playback is introduced. Only the selected display value is returned, never the complete JSON row.

No new migration, schema change, dependency, environment variable for application operation, or database fallback is introduced. Existing deployment scripts and startup/bootstrap behavior are unchanged. This particular optional-column fix does not require a manual migration. Missing privacy or moderation storage is deliberately not bypassed; if another required field/table is the cause of the production failure, that needs a separate diagnosis from the Render log.

All audience, moderation, suspension, deletion, scheduled-post, reshare and Page/group-context exclusions remain unchanged. Unknown or unresolved report statuses continue blocking public preview. The bounded response and minimal author/post fields remain unchanged. There is no unrestricted feed fallback and no fabricated public content.

## Features retained

The clean responsive landing page, rolling anonymous public previews, sign-in gate, pause/resume and reduced-motion behavior are retained byte-for-byte. The age-13-or-older signup declaration and existing YouTube no-autoplay protections are retained. Birthday privacy, Public/Private behavior, separate Page/group features, profile-photo storage, website subscriptions, messaging, calls, and all other baseline website source are retained. Native app binaries and native source are not part of this ZIP and were not changed.

## Verification completed

- Complete website suite: **480 passed, 11 skipped** across 30 passed test files and 2 skipped files, with the explicit isolated local fixture enabled.
- Four actual PostgreSQL regressions cover the full preview query with moderation enum columns, image and existing video-poster extraction, privacy/moderation exclusions, missing-poster text/image/video behavior, and fail-closed rejection with SQLSTATE `42P01` when moderation storage is missing.
- TypeScript: passed `tsc --noEmit`.
- Production compilation: passed the existing Vite/esbuild build. Existing non-blocking chunk-size warnings remain.
- Built-frontend Chromium checks: upward movement, persistent pause/resume, sign-in gating, empty/error/retry behavior, no media playback, age declaration, short-feed loop coverage, single-post static behavior, reduced motion, hidden-tab/offscreen/touch/wheel pause, ResizeObserver fallback, and responsive widths from 320 to 1366 pixels passed. Existing two-factor, email-verification and passkey error handling checks also passed.

Browser API responses were intercepted using synthetic fixtures and external requests blocked. These checks prove frontend behavior with supplied data; they do not prove that the production database query now succeeds. SQL fixtures used only an explicitly supplied loopback database, never the live `DATABASE_URL`. The PostgreSQL test file skips unless `LANDING_PREVIEW_TEST_DATABASE_URL` is explicitly supplied for an isolated local fixture; that variable is not required for normal website operation or deployment.

No live deployment, production database/media changes, app rebuild, or store submission was performed. The application Express entry was not started during QA. The original website archive/workspace and separate mobile backups remain unchanged.

## Archive preservation

The archive contains the full flat-root website project with `package.json`, the original lockfiles, frontend, backend, schema, patches, assets and all prior project documents. Packaging verifies all baseline paths, exact bytes for every unchanged baseline file, unchanged package/lockfiles, workspace-to-archive equality and ZIP integrity. Dependencies, generated build output, QA logs, local fixture data, signing material and private environment files are excluded.

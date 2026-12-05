# Clean landing and public-preview update — 26 November 2026

This complete website package starts from `FacingFace-Website-YouTube-Tap-to-Watch-Complete-2026-11-26.zip`. It accumulates the earlier profile-photo, mobile-layout, account-deletion, age/child-safety, rolling-preview and YouTube tap-to-watch work. It is website source, not an iOS or Android build.

## Cleaner visitor layout

The duplicate top-left header has been removed. There is one FacingFace identity in the authentication column, a calm white background, a compact unboxed form and consistent controls in FacingFace's own red accent. Desktop keeps sign-in beside the community preview; phone layouts put sign-in first. Preview headings and legal text are less repetitive, and empty/error states no longer occupy a large dashed box. These changes use scoped CSS modules; signed-in pages are unchanged.

Password login, session readback, verification resend, passkeys, two-factor authentication, account registration, the unchecked 13+ declaration and guardian wording retain their existing contracts and payloads. Browser testing caught one click-default issue: React can reuse the two-factor Back button as the password-submit button during the view change. That Back click now prevents the browser default action, so it cannot accidentally submit another password login. No birth year is collected. Existing Child Safety, Privacy and Terms links remain available.

## Rolling behavior

The loop now moves by the measured height of one real post sequence. A short set of two eligible posts can be shorter than the preview window, so enough decorative copies fill the loop instead of leaving a blank gap. Copies are inert and hidden from assistive technology; they are not fabricated posts and do not require extra API requests. A single post stays static. Pause/Resume, hover/focus reading pause, touch/wheel pause, reduced motion, hidden-tab, offscreen and auth-form suspension remain in place. A measurement fallback handles browsers without ResizeObserver.

The public preview still exposes only a minimal display DTO. Opening posts, profiles, reactions and comments requires sign-in. No YouTube iframe, automatic media playback or external navigation has been introduced.

## Public-preview server error: what is and is not confirmed

An anonymous read of `https://www.facingface.com/api/trpc/landing.preview?batch=1` returned HTTP 500 with a sanitized server-error response and `Cache-Control: no-store` during this task. This confirms that the screenshot represents a failed preview request, not a successful empty feed or merely a CSS animation issue.

The owner-provided Render log shows a successful startup and normal “already exists, skipping” notices. It does not include the underlying preview exception. The precise production cause therefore remains unconfirmed; no production database or credentials were accessed.

The preview query now uses Drizzle's report-table/column references and compares report/media enum values as text. This removes a compatibility failure where an older database enum lacks a newer literal. Unknown or null report statuses remain excluded. This does **not** provision missing report tables or safety columns, and it is not a guarantee that the current live HTTP 500 is resolved.

Preview-only server logs now record a bounded PostgreSQL error code, without SQL, post data, email addresses, credentials or error stacks. If the preview still fails after deployment, look for `[LandingPreview] Public preview unavailable (database code: ...)` and send that line. `42P01` indicates an unavailable relation; `42703` indicates an unavailable column; `22P02` can indicate an invalid enum/input value. Any database schema repair requires a separate, specifically identified change; do not replay the global migration journal or disable moderation filters to make cards appear.

All original exclusions are preserved: exact Public audience, no Page/Group-context or reshare content, no flagged or non-dismissed reported posts, no scheduled/future/due-for-deletion posts, and no deleted or currently suspended authors. There is no protected-feed fallback and no stale shared cache.

## Owner deployment and live check

1. Extract this ZIP. `package.json`, `client`, `server`, `shared` and `drizzle` are at the root; there is no extra wrapper folder.
2. Update the existing website repository in GitHub with the complete package. Keep the existing Render environment variables, database connection, persistent media disk and subscription configuration. Do not use this ZIP to replace the native app project.
3. Use the existing GitHub/Render build and start workflow. This update adds no migration, no dependency or lockfile change, and no data/media transfer. Existing startup behavior is retained unchanged.
4. After Render finishes, open the website in a signed-out browser and refresh once. Confirm the single brand, login/signup controls and phone scrolling. If eligible public posts load, confirm that two or more roll and that Pause/Resume and sign-in gating work. Reduced-motion settings intentionally disable rolling.
5. If the preview still reports unavailable, send the new `[LandingPreview]` code line rather than treating “service is live” as proof that the preview query works. Do not send secrets.
6. Test ordinary sign-in and the YouTube links on a real TestFlight device. YouTube must open only after a deliberate tap. No native rebuild is included or performed in this task.

No deployment, production database mutation, media modification, payment/subscription change or native build was performed. Local browser QA uses clearly labelled test posts and mocked APIs only; those fixtures, screenshots, scripts, dependencies, build output and logs are excluded from this ZIP.

## Validation

TypeScript and production build passed with real database, SMTP and Stripe connections disabled. The final full Vitest suite passed: **476 passed, 11 skipped**. New tests compile the complete preview SELECT and WHERE without a database, assert every privacy/moderation exclusion, cover sanitized missing-relation/column/enum/connection errors, and verify that no less restrictive fallback runs.

Mocked desktop/phone browser tests passed for actual rolling transforms, persistent Pause/Resume, sign-in gating, reduced motion, empty/error/retry states and the unchecked 13+ declaration. Edge tests passed for short-feed loop coverage, hidden/offscreen/touch/wheel pause, one-post static behavior, 320/360/768/1024-pixel small-height viewports, manual page scrolling, legal links, 2FA error/Back behavior without an extra login request, verification resend, passkey-error handling and the ResizeObserver fallback. YouTube regression tests passed at desktop/phone widths for ordinary posts, automatic notices, Group posts and chat, keyboard/tap canonical links, failed thumbnails, click isolation and preserved Vimeo/uploaded-file controls. All API calls were intercepted and all external network was blocked. These checks are not a production database test or real-device certification.

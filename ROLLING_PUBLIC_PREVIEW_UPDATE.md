# FacingFace — rolling public-post landing preview

Prepared 26 November 2026 from the complete previously delivered child-safety and 13+ website ZIP. All earlier changes are included. This is website source, not a new Android AAB or iOS IPA. Nothing was deployed or submitted to an app store, and no production database, subscription or media was changed.

## What changed

The visitor sign-in page now uses FacingFace's existing red branding, a login/sign-up column on the left and **Happening on FacingFace** public previews on the right. On phones, login/sign-up comes first and a compact preview follows below. Existing password, verification, passkey and two-factor handlers are preserved byte-for-byte.

Eligible public posts scroll gently upward. An explicit Pause/Resume control stops automatic movement and periodic updates. Hover, keyboard focus, touching/scrolling the preview, form focus and sign-up also stop movement. Reduced-motion users receive a static, scrollable list. Offscreen and hidden-tab preview work is suspended. Normal updates are requested at most once per minute while the preview is visible and running; it is not a live-stream or instant-delivery guarantee.

Clicking a preview card opens a sign-in prompt instead of a profile, post detail or external website. The prompt can focus the existing login form or open sign-up. No reactions, comments, shares, external link previews, autoplay audio or video are implemented on the landing preview. Uploaded photos and video posters may appear, but raw video/audio and document URLs are not returned by the preview API. Empty and error states are honest and do not substitute invented posts or prevent access to the sign-in form.

## Public-only boundaries

A new dedicated read-only `landing.preview` tRPC query returns at most 12 recent eligible ordinary Public posts. It is independent of the protected personal feed and makes no changes to Page or Public Group content or their interactions. No new tables, migrations, dependencies, media files or privacy choices were added. Public remains the ordinary composer default, with only Public and Private choices as before.

The preview excludes Private/unknown audiences, Page/Group records and markers, reshares, flagged posts, unpublished scheduled posts, future-dated posts, posts due for deletion, deleted/suspended authors and posts with a non-dismissed moderation report. Exclusion from this preview does not remove a post from its existing signed-in context. Operators can review reported content using the existing moderation tools.

Only a short text excerpt, display name, profile photo, date, actual existing verification flag and uploaded image/video-poster URL are returned. No email, phone, birthday, authentication secrets, location/tag metadata, document/audio URLs, comments or member lists are returned. No shared server cache is introduced and responses use `Cache-Control: no-store`. Eligibility is checked again on subsequent requests.

A Public-post notice was added to the ordinary composer and Privacy Policy. Public preview content is visible without login and can be copied or captured. A sign-in prompt is not a privacy barrier. Changing a post to Private or removing it prevents later preview responses from including it, but cannot recall already displayed or copied snapshots. Text intentionally written inside a Public post may itself contain personal information; the preview does not claim to automatically detect or redact it.

## Validation

TypeScript and the production build passed. The database-free regression suite passed: 408 tests passed, 11 skipped. The new preview suite covers 37 cases, including private/scheduled/flagged/reshared/Page exclusions, safe URL handling, minimal data projection, bounded SQL, non-caching behavior and anonymous read-only routing.

Browser checks at 1366 px desktop and 360 px phone width verified actual upward movement, persistent Pause/Resume, reading/form-focus pauses, sign-in prompts, mobile ordering, reduced motion, empty/error recovery and the existing 13+ sign-up/email-verification navigation. No browser page errors or horizontal overflow were observed. All browser APIs and registration calls were mocked. No real accounts, emails or public posts were created; harmless QA examples and screenshots are not included in the website ZIP. The existing non-blocking large-bundle build warning remains.

## Your next step

Replace the website source through your usual GitHub/Render workflow, preserving your existing environment settings. Do not run database migrations for this feature. After deployment, check the signed-out page and the same page inside the current native apps. Use harmless test content to check Public appears, Private does not, and preview clicks ask for sign-in. Check login, sign-up and `/child-safety` still work. Existing account/subscription/media data must remain in its current database/storage.

This feature improves the visitor landing experience; it does not guarantee Apple or Google approval. The child-safety operator responsibilities in `CHILD_SAFETY_UPDATE.md` still apply.

Accessibility reference consulted: https://www.w3.org/WAI/WCAG21/Understanding/pause-stop-hide.html . The preview includes a persistent pause control rather than relying only on hover/focus.

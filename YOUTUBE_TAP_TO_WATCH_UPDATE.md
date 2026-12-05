# YouTube tap-to-watch website update

Date: 26 November 2026

## What this complete package contains

This is the complete accumulated website source, based on `FacingFace-Website-Rolling-Public-Preview-Complete-2026-11-26.zip`. It retains every source file from that package, including the rolling public landing preview, required unchecked 13+ sign-up declaration, under-18 guardian wording, public child-safety standards, child-safety reporting, profile-photo storage and earlier website amendments.

Only YouTube presentation and its related tests/help text are changed. No deployment was performed. No production database, media, subscriptions or native app files were touched. No native build or store submission was made.

## Correction

Ordinary Feed/profile/Page posts, Public Group post cards, website notices (including the automatic member notice and admin preview), and chat messages now show a thumbnail and an explicit **Watch on YouTube** link. These YouTube previews never mount a YouTube iframe, load a player script, autoplay or programmatically open another site—not even after a tap. The deliberate watch link opens YouTube externally using the existing browser/app navigation behavior.

The previous eager YouTube iframe could be interpreted as an external navigation by the existing native WebView handler. Removing that iframe addresses the suspected website-side trigger without requiring a new IPA/AAB. The precise TestFlight behavior has not been confirmed on a real device.

Video recognition uses exact approved YouTube hosts and validated 11-character video IDs. Destinations are canonical HTTPS watch or Shorts links; supplied autoplay, tracking, timestamp and playlist parameters are not copied. Shorts retain a vertical preview. Failed thumbnails leave a usable watch link. Click propagation is stopped so watching does not activate the surrounding post.

The preview image is lazy-loaded from `i.ytimg.com` with no referrer. It is an external static-image request, not a player or navigation; the thumbnail provider can still receive that image request. No new video/media files are downloaded or stored by this correction.

Existing Vimeo and uploaded video/audio/document behavior is preserved. Original reshared-link and profile channel links remain deliberate-tap links. The anonymous rolling preview remains sign-in-gated and does not expose external-watch links. Public/Private choices and Public defaults, authentication, interactions, moderation, databases, media storage and subscription logic are unchanged.

## Validation

- TypeScript: `npm run check` passed.
- Production source build: `NODE_ENV=production npm run build` passed. Existing non-blocking bundle-size/dependency warnings remain.
- Full automated suite: **464 passed; 11 skipped**. Skipped database integration tests were not run against production.
- Focused YouTube/chat tests: **72 passed**, including 56 new parser/component regressions.
- Mocked production-build browser checks at 1366 px and 360 px: sign-in and automatic notice, scrolling, zero YouTube frames before/after taps, canonical keyboard/click navigation, Group/chat/notice surfaces, thumbnail failure, click isolation and Vimeo/file chat controls passed. The mobile case included the website's iOS-native flags, not a real WKWebView.
- Rolling landing preview and 13+ sign-up browser regression passed, including pause/resume, reduced motion, mobile ordering, sign-in gating, empty/error handling and unchecked age-declaration blocking.

Tests used local-only previews, intercepted API responses and blocked external network requests. Express production startup, schema/seed operations, real accounts, email and payments were not used.

## Deploy using your existing GitHub/Render workflow

1. Extract this ZIP. Its contents are at the flat root, not inside an extra folder.
2. Update your website repository with the complete extracted source using your existing workflow. Preserve your Render environment variables; do not upload private `.env` files.
3. Let Render build/deploy the website through the existing configuration. This YouTube correction requires no new dependency, environment variable, schema change or data migration.
4. After deployment, force-close and reopen the existing TestFlight app, then sign in. Confirm that the latest YouTube post and any YouTube notice show a thumbnail and do not switch to YouTube automatically.
5. Scroll past standard YouTube and Shorts posts. Open a Public Group and a chat with a YouTube link. None should open YouTube until you tap **Watch on YouTube**.
6. Tap Watch, return to FacingFace, and confirm normal posts, reactions/comments, notice dismissal, public landing preview and sign-up still work. Test on the actual iPhone/iPad and Android devices you support.

If automatic external opening persists after the updated website is definitely loaded, report which screen/provider triggers it. Native top-frame/user-navigation defensive hardening is separate work and would require a new native build; it is not included here. Do not treat the mocked browser checks as real-device certification or a guarantee of store approval.

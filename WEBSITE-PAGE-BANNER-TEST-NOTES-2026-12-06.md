# Page-only banner repair — verification notes

## Scope and implementation

The owner clarified that Public Group looks OK and only Pages should be changed. The existing Page component gains one scoped CSS import and thirteen class prefixes; all other source text in that component is unchanged. Removing exactly those additions recovers its previous SHA-256, `3926203e95c89adbc881d26148a0caed73c552c2c1b1fffb8903a8669fe21698`. The new stylesheet has no unscoped/global selectors: it targets Page markup and the unique Page editor cover-preview class.

The banner uses `object-fit: contain`, automatic height and a maximum image-box height of 280px on mobile / 420px on larger screens. Thus wide images show their whole width, while tall artwork fits without distortion or crop-to-fill. The Page identity and cover upload action no longer overlap the photo. Mobile identity uses a column layout and full-width left-aligned details; long text and URLs wrap. The editor preview uses the same complete-image fitting, capped at 200px.

## Completed source verification

TypeScript, 616 passed regression tests (18 skipped, 0 failed), and the production build passed on 6 December 2026. This includes seven Page-specific source/CSS contracts. The source contracts recover the exact prior Page behavior and verify that GroupView, personal Profile, composer, shared community/theme styles, index.css and main.tsx remain byte-identical. The previous functional-preservation contract was extended with this exact allowlist rather than replacing the old Page baseline hash.

A fresh slim candidate was extracted into a new isolated checkout without inherited backend/application secrets. `npm ci`, TypeScript, all 616 regression tests (18 skipped, 0 failed), and the production build passed again at 15:04 UTC. The verifier recorded hashes for the checked non-document payload, and final packaging must match them exactly. It also verified ZIP CRC, root layout, path safety and retention of all prior slim-package files. Documentation completion and package metadata are excluded from code-hash equality, not application source.

## Responsive fixture checks

The real PageView route was rendered with synthetic Page data, the real providers and CSS, and browser-fulfilled read fixtures. Seventy-two geometry cells passed: wide, portrait and absent banners; White, Light Blue, Beige, Light Dark, Dark Blue and Red themes; widths 320, 390, 768 and 1536 CSS pixels. Measurements confirm complete-image fitting, visible four-corner pixel markers, no overlap by the header/logo/Change Cover control, left-aligned full-width mobile identity and safe wrapping of long Latin/Nepali names, handles, descriptions and clickable URLs. There was no horizontal page overflow. Twenty additional cases passed for admin/member/follower/visitor, private request/pending/approved/admin/visitor and suspended states at 320 and 1536 pixels. Follow/upload/save mutations were not triggered; private views did not fetch posts.

All six editor open/draft/Cancel/reopen/media-preview cases passed in a targeted rerun. The first run had one pixel-check false alarm after closing the editor: focus restoration scrolled the artwork partly behind the fixed navigation. The QA helper was corrected to check at the normal page-start scroll position; the application source was not changed. The other five initial editor cases and all 72+20 initial layout/state cases had already passed. Original and targeted reports remain separate rather than rewriting or hiding the initial failure.

Both runs had zero uncaught page errors, actual mutation clicks, uploads, forbidden request attempts, browser API forwarding and forwarded mutations. Optional images/fonts/media and sockets were deliberately blocked; their expected console resource errors are retained in the local evidence, not represented as application errors. Production fonts, physical Safari/WebKit and real account behavior are not claimed as verified. New screenshots were reviewed using synthetic fixtures only; the user-supplied screenshot was not reopened.

The full local evidence remains under `qa/results/page-banner-2026-12-06/`, with `editor-scroll-recheck/` for the targeted rerun. The fresh-install receipt is `/home/ubuntu/facingface-deploy/page-banner-clean-verification-2026-12-06/verification.json`. These bulky QA/browser assets are deliberately omitted from the slim deployment ZIP; this note and its source regression tests remain included.

## Safety and remaining limits

Checks use local source and the clearly labelled sample-only preview. No production authentication, database/media upload, follow/post/admin mutation, deployment, new native build, Apple reply/resubmission or Google Play change was performed. Earlier archives remain intact. Production dependency advisories remain 16 (7 low, 3 moderate, 6 high, 0 critical); no dependencies were changed, and this is not security clearance.

Physical Safari/native-shell checks and real authentication, authorization, database persistence, uploads, video processing, push and calls remain staging/physical-device release checks. CSS fitting does not recover parts of an image already cropped before upload; the unchanged stored source image is displayed in full.

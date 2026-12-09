# FacingFace website: Like label, recording notice and song dropdown

This complete website update keeps the Like/reaction word together, adds a recording notice and replaces the long song-button list with one dropdown. It includes all earlier website changes and the working Dance & Live feature.

The dancer logo remains immediately after Home on desktop. The mobile dock remains Home, Friends, Messages, Saved, D&L, Reels; Calls is available through the account menu. The screenshots supplied for this request were not reopened.

## Recording notice

Choose Record with camera to open Before you record. The notice explains that the camera and microphone start only after Start recording, and recording stops after 31 seconds. It repeats the family-friendly rules and explains that nothing is posted automatically.

Choose Start recording to continue. Cancel, the close button or Escape dismisses the notice without requesting camera access or replacing your current source/exported preview. Once recording starts, the existing timer, Stop recording and Cancel controls still apply. Camera/microphone cleanup on finish, cancel, leaving and late permission responses is retained. You can still upload a video without recording.

The notice is an accessible, theme-aware dialog using the website's existing dialog component. It scrolls within short phone screens and returns focus to Record with camera when dismissed. It does not introduce a second acknowledgement requirement for publication; the existing exported-preview/rules review remains.

The live preview now keeps a stable camera ref instead of reattaching its stream on every elapsed-timer update. Its viewport has a reserved height, and the timer uses fixed-width digits. This addresses UI flicker/layout shaking during recording; it does not add optical stabilization or remove movement from a physically moving camera. The recording status no longer shows a continuously spinning loading indicator after the camera has started.

## Songs in one dropdown

In Original music and sound, open Song to choose one of the eight original tracks or No added music. The selected song has one audio player directly below the dropdown. Tap Play to hear it; there is no autoplay. The duplicate eight-button sample list is removed.

Changing the song pauses the old sample and updates the selected music used by the actual export. No added music stops/removes the sample. Original voice/music volume controls, effects/trim, preview invalidation, explicit Publish, optional Feed sharing and mandatory administrator review are unchanged.

## Like label

A small post-action-only stylesheet counteracts the card's inherited anywhere wrapping and reserves space for the reaction label/controls. It does not change ordinary article/body wrapping or reaction/post handlers. The original compact accessible reaction behavior for very narrow screens remains available.

## Install this complete website source

Extract the ZIP separately. Copy its full contents into your existing website repository with folders preserved, then use the same successful GitHub Desktop and Render workflow. Source files are at the ZIP root with no enclosing folder.

Keep the existing Render service, environment settings, PostgreSQL database and persistent media disk. Commands remain `npm ci && npm run build` and `npm start`. This interface amendment adds no dependency, migration or environment variable. It has not been deployed; Apple/Android releases were not changed.

Use `START_HERE-WEBSITE-DANCE-AND-LIVE-2026-12-09.md` for D&L private storage, administrator moderation and first-release Live requirements. Dance processing, private access, deletion cleanup, eight MP3 assets, ten-minute group Live, Copy URL and Page sharing previews remain included. Profile, Pages/Public Groups, themes, landing and the latest navigation are preserved.

## Verification and limits

Actual studio lifecycle fixtures verify that opening/cancelling the notice never requests the camera, dismissing it preserves a prepared draft and explicit Start recording is required. Repeated Start cannot create duplicate pending requests. Existing late-permission/page-hide/unmount cleanup checks now go through the new confirmation step. Dropdown fixtures cover all eight options, no eager audio/autoplay, selected-track playback output, old-sample pausing and No added music.

Both the workspace and a fresh secret-free ZIP extraction passed TypeScript, 1,121 regression tests / 18 skipped / 0 failed and the frontend/backend production build. The fresh extraction also passed `npm ci`, all eight source/built music hashes and the built D&L route check. The camera fixture drives repeated recording-timer updates and verifies one stable ref and one stream assignment before cancel cleanup. Thirteen Like CSS/actual reaction JSX fixtures check the cascade, wrapping, flex sizing and accessible labels; these are contract/render tests rather than browser pixel or font measurements.

The final 453-file package retains every file from the previous 450-file complete dancer-navigation ZIP. Only six baseline files are amended, and three files are added; all other baseline payload bytes are preserved. The manifest records the saved unpublished checkpoint, fresh verification receipt and file hashes. The final archive repeats CRC, path/root-layout and exact clean-verified non-document source checks. Historical archives remain intact.

No attached screenshot was reopened. No real production database/account/media operation, physical camera/Safari test or two-device Live test was performed for this interface amendment. The original D&L physical-device, TURN and production-persistence checks remain needed before broad public use.

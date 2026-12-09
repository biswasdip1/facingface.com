# FacingFace website: Dance & Live is included

This complete website source includes the working D&L feature and all previous website amendments. The earlier Copy URL/article-preview guide described a version without D&L. That historical scope is superseded by this guide.

The archive has source files directly at its root. It is a website update, not an iOS or Android release. It has not been deployed.

## Install on the existing website

Use the same GitHub Desktop workflow that successfully uploaded your previous complete source. Extract this ZIP to a separate folder first. Copy its complete contents into your existing website repository, keeping the folder structure. Review the changes, commit and push to the branch Render already deploys.

Keep your existing Render service, PostgreSQL database, environment variables, persistent disk and deployment settings. Do not replace or delete the database or media. No global migration replay is required for this update. The application creates only the new D&L tables during startup, alongside the existing safe startup checks.

The existing commands remain:

```sh
npm ci && npm run build
npm start
```

The current Render persistent disk must remain mounted at `/var/data`. With the existing `MEDIA_STORAGE_PATH=/var/data/media`, D&L exports use `/var/data/dance-live-private`. That sibling folder is deliberately outside the public media directory. It must not be exposed through an Express static route, public bucket, CDN or reverse-proxy alias. An optional `DANCE_LIVE_STORAGE_PATH` can select another persistent private directory; it must stay outside public media and website asset trees.

The eight original music files are included under `client/public/dance-live/music/` and copied into the build. Keep both the source assets and build output produced by the normal command. The server reads the local allowlisted files when exporting a dance. No remote music service or new music key is required.

## Find D&L after deployment

A dancer-logo D&L shortcut appears immediately after Home in the desktop top navigation. On mobile, D&L replaces the Calls dock slot and Reels stays in its original last position. Calls remains available in the account menu. This placement supersedes the first D&L package's pre-Search shortcut and Reels-slot replacement. The page spells out Dance & Live and provides Watch, Create and Live sections; original Reels URLs remain unchanged.

For dance, choose a camera recording or uploaded video, set the trim, effect and music/audio options, then choose Prepare preview. The returned MP4 contains the rendered effect and mixed audio. Play it before choosing Publish. The finished clip is limited to 31 seconds; small codec headroom can make the result slightly shorter. Source uploads are limited to 32 MiB and two minutes.

Set the caption, audience, optional Feed checkbox and rules acknowledgement before preparing. Changing an option invalidates the previous preview and requires a new export. Also post to my Feed starts off. Camera and microphone are released when recording finishes, you cancel or leave.

Public clips are visible to signed-in members after approval. Private clips are limited to you and accepted friends, subject to blocks. The chosen Public/Private preference is saved for that account in the browser. Drafts and pending submissions stay owner-only, apart from administrator review. Copy URL opens the specific D&L clip for signed-in members. An optional approved Feed post also retains its existing unique post URL and Copy URL control.

## Approve dance submissions

Every dance submission enters a family-friendly administrator review queue. This avoids relying on the existing external AI moderation service, which remains disabled. Pending clips are not visible to other members and do not create Feed posts.

Sign in with an existing administrator or super-administrator account. Open D&L, then Review. Play the exported video with audio, inspect the caption and confirm that you reviewed it. Approve only content without nudity, explicit adult content or obscene language. Reject violations with a reason. The server requires the administrator to have opened the exported video after submission before approving.

Approval creates the optional Feed post and updates the clip in one transaction. It reuses the same video and audience, rather than uploading a second copy. Reported approved clips return to the queue. Rejection or owner deletion hides the clip media and linked Feed post. Account-deletion cleanup includes the new private exports and group Live data.

The original tracks were generated for FacingFace. The supplied lyric briefs are family-friendly, but generated singing can differ from them. Review the actual sung audio in submitted clips, especially Nepali pronunciation and wording. No claim of exclusive copyright or established popularity is made.

## Group Live

D&L group Live supports one broadcasting host, viewers and moderated text chat. Each session expires after ten minutes from server creation, including camera setup time. Existing ordinary Live remains limited to five minutes. There is no co-host camera, recording, replay or automatic Feed publication.

Private rooms enforce the same owner/accepted-friend and block restrictions through list/get APIs and signaling. Hosts can end their session and remove chat messages. Members can report a Live; administrators can review reports and end violating sessions. Chat has length and rate limits with server-side obscene-language filtering.

Administrators find the Live report queue in the Live tab. They can end a reported private room without gaining permission to watch its video or read its chat.

Live voice and video cannot be guaranteed free of violations. Rules, text filtering, reports and host/administrator controls reduce risk. The existing peer-to-peer broadcasting architecture remains in use; large-audience/SFU scaling is not part of this release. Use one running website process/instance for Live in this first release because signaling rooms remain process-local. Your existing TURN relay configuration is still needed for reliable connections across restrictive networks.

## Checks before public use

The included test notes and package manifest record automated checks and exact source hashes. Test an actual camera recording, export/audio playback, private account/friend access, administrator approval, optional Feed sharing and a two-device Live session on your deployed staging or website service before inviting members. Physical Safari/phone permissions, real network relay behavior and production database persistence were not exercised in the isolated build environment.

All earlier website changes remain included: readable fonts and six themes, landing previews and faster roll, Page banners, tidy profiles, the compact Feed entry, unique post URLs, visible Copy URL controls and privacy-safe Page article sharing images. Apple and Android release workflows were not changed.

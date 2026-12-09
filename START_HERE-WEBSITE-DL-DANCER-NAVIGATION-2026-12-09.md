# FacingFace website: dancer logo and D&L navigation

This complete website source uses the simple dancer silhouette from your attached `d3.jpg` for D&L. On desktop, D&L is immediately after Home in the top navigation. On mobile, D&L replaces the Calls bottom slot and Reels is restored to its original last position.

The mobile order is Home, Friends, Messages, Saved, D&L, Reels. Calls is still available from the account/settings menu, with its existing missed-call badge. The FacingFace brand logo is unchanged.

## Apply the complete website update

Use the same GitHub Desktop and existing Render deployment workflow as before. Extract this ZIP separately, then copy its full contents into your website repository while preserving folders. Source files are directly at the ZIP root; there is no enclosing folder to remove.

Keep the existing PostgreSQL database, Render service/environment settings and persistent media disk. The commands remain `npm ci && npm run build` and `npm start`. There are no new dependencies, new database changes or additional environment variables for this navigation amendment. This ZIP has not been deployed, and no Apple or Android release was changed.

All D&L code, eight original music tracks, 31-second dance limit, administrator review and ten-minute group Live remain included. Follow `START_HERE-WEBSITE-DANCE-AND-LIVE-2026-12-09.md` for those feature settings and moderation instructions. This guide supersedes the first D&L ZIP's earlier navigation placement only.

## Dancer asset and preserved behavior

The attached silhouette's pose is preserved. Empty white background/margins were removed, and the complete figure was resized into a transparent 192-pixel asset. It adds about 5 KB. The shared icon inherits the navigation's current color through standard and WebKit CSS masks, including active states and dark themes; it has no white image box.

The desktop shortcut stays visible at desktop breakpoints and keeps its full accessible Dance & Live label. Its compact stacked icon/label avoids widening the header unnecessarily. The mobile dock retains Home's scroll-to-top action, unread-message and pending-friend badges, scroll-hide behavior and full-screen direct conversations. Reels URLs and existing Calls functionality are unchanged.

Only the two navigation components, the narrow placement test and exact preservation data change in existing executable/test files. The new shared icon and local asset are added. All dance recording/processing/publication/privacy/Live/backend/music code, Page/Feed Copy URL and sharing previews, Profile, Public Groups, six themes, landing and prior amendments are preserved.

## Verification

Seventeen focused tests render the actual desktop/mobile navigation and dancer component with isolated hooks. They check desktop order and guest gating, the exact mobile order, D&L/Reels active states, badges, hidden conversations and theme-inherited mask output. These are component fixtures, not physical-device or browser screenshots. Local HTTP checks returned 200 for the PNG asset and JSON route manifest.

The final package manifest records the fresh extracted ZIP's clean installation, TypeScript, full regression and production build results, with source hashes. The strict packager retains every file from the preceding complete 446-file D&L ZIP, allows only this amendment and checks root layout, paths, duplicate entries, CRC and verified non-document hashes. Earlier archives are kept intact.

The fresh credential-free 450-file candidate passed `npm ci`, TypeScript, all 1,103 regression tests with zero failures and the frontend/backend production build. Eighteen environment-dependent tests were skipped. All eight source/built music hashes matched, the built D&L route remained present and the source/built dancer PNG matched. Verification completed on 9 December 2026 at 02:31 UTC. The final archive is generated from the saved unpublished checkpoint with the same verified non-document hashes.

The original D&L physical-camera/Safari/two-device TURN/production-persistence checks remain as described in its test notes. This navigation update does not claim those checks were performed.

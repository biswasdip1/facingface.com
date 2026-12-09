# Unique links for Page articles and Feed posts

Each post has a stable address in the form `https://www.facingface.com/post/POST_ID`. Existing posts already have IDs, so they need no migration or republication. The link stays the same when the article text or Page handle changes.

## Share or open one post

1. Open your Page or Feed and find the post.
2. Select Share, then Copy link to copy its exact address. Share post opens the device's sharing options where supported.
3. Send that link. The reader opens that post rather than searching through the Page or Feed.

The post's date/time and the Share menu's Open post option also open its individual address. If the browser denies clipboard access, Copy link displays a selectable link for manual copying.

The individual view opens the full article text, with the existing media, comments and reactions. Page posts show the Page name/logo and Back to Page. Account IDs remain unchanged for post-management permissions.

## Reader access

Public Page articles open directly without sign-in. Feed post links retain the site's sign-in requirement. Password sign-in now returns to the specific linked post instead of the general Feed. Two-factor and passkey sign-in keep their existing same-address reload behavior.

Private Page posts require an approved follower or Page administrator. Private Feed posts remain available only to the author and accepted friends. Links do not override blocking, moderation, removed/missing Pages or Page suspension. Scheduled posts remain unpublished to other readers until publication clears their schedule; authors retain access subject to the other permissions.

Creating or sharing a URL does not automatically publish Page or Group content to the personal Feed. Page/Group link-content presentation and the earlier banner, theme, profile, composer and landing repairs are retained.

## Deploy through your existing GitHub and Render setup

This ZIP is the complete cumulative website source, not a patch. Source folders are at the ZIP root. Extract it and copy its contents into your existing local website repository, replacing matching files while retaining the folder structure. Do not delete the repository, its `.git` folder, local secrets, production database or uploaded media.

Review the changes in GitHub Desktop, commit and push to your existing Render-connected branch. If generated `PACKAGE-MANIFEST.json` or `SLIM-PACKAGE-EXCLUSIONS.json` conflicts with an older ZIP, use the complete versions from this new extracted ZIP for those two metadata files. Resolve any application-source conflict separately; do not discard unrelated local work.

Keep Render's current settings:

- Build: `npm ci && npm run build`
- Start: `node dist/_core/index.js`
- Health: `/api/health`

Keep the existing environment variables, PostgreSQL connection and `/var/data` media disk. This update adds no dependencies or schema migration. Do not run `db:push` for it.

After deployment, copy an actual public Page article's link and open it in a signed-out window. Check a Feed link through sign-in. Private content should remain inaccessible to an unapproved account.

## Delivery status

The source is saved as an unpublished Manus checkpoint. This task has not deployed to your GitHub/Render site, changed production accounts/data/media, or taken Apple/Android release actions. The new behavior becomes live after you deploy this ZIP.

The archive retains all earlier functional files and assets and omits bulky non-production QA captures, dependencies, build output, Git data and real credentials. `WEBSITE-POST-LINKS-TEST-NOTES-2026-12-09.md` records the checks and limits. The integrity manifest identifies this guide as the current starting point.

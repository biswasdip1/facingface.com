#!/usr/bin/env python3
"""Bounded sample-only QA for cumulative feed/profile refinements.

AUTHORING DOES NOT RUN A BROWSER. Parent commands after implementation is ready:
    python3 qa/feed_profile_refinement_checks.py --self-check
    python3 qa/feed_profile_refinement_checks.py --list
    timeout --signal=TERM --kill-after=10s 340s python3 qa/feed_profile_refinement_checks.py
    timeout --signal=TERM --kill-after=10s 340s python3 qa/feed_profile_refinement_checks.py masthead-320
An additional run requires separate parent GO and --evidence-label LABEL;
existing browser-results.json is never overwritten by this script.

Requires the EXISTING node qa/preview.mjs on http://127.0.0.1:3000, Python
Playwright/Pillow and /usr/bin/chromium. This script never starts a server.
Preflight requires sampleOnly:true, liveBackendConnected:false, fake member 101,
other cover profile 102, blank profile 103 and the existing licensed local QA JPG.
Existing memory-only users.updateProfile changes only users[101].coverCropY.
DB/schema remain hash-locked. Router sections outside verified Home News Feed
boundaries remain byte-identical to clean d8a2820, excluding its one new import.

Only local GET/HEAD and the exact sample POST /api/trpc/users.updateProfile
with batch=1 and body {"0":{"json":{"coverCropY":integer 0..100}}} may be
forwarded. Ambient dm.updatePresence and users.recordProfileView are fulfilled
IN THE BROWSER, never forwarded. All other mutations/auth actions, external
requests, originals and non-fixture image reads are blocked. Websockets are
mocked without connect_to_server or synchronous socket.close. No uploads,
login/logout, downloads, sharing, live accounts or production URL overrides.
The file-picker case assigns ONLY qa/assets/phewa-lake-jean-marie-hullot.jpg
(Jean-Marie Hullot, CC BY 2.0) and Cancels; it never submits that file.

Locator timeout 8s; navigation 20s; suite budget 300s plus shell hard timeout.
Retains/adapts all 16 prior cover cases plus grouped responsive Home checks.
Never publish, view stories, execute quick actions, or click news links.
Exact broken-news image fixture is fulfilled 404 in browser, never forwarded.
Runtime evidence only, created after parent GO:
qa/results/feed-profile-refinements-2026-12-05/browser-results.json
qa/results/feed-profile-refinements-2026-12-05/screenshots/*.png
No old reports are read, edited, merged or represented as fresh evidence.
"""

import argparse
import hashlib
import io
import json
import math
import re
import signal
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlencode, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parent
PROJECT = ROOT.parent
BASE = 'http://127.0.0.1:3000'
OUT = ROOT / 'results' / 'feed-profile-refinements-2026-12-05'
SHOTS = OUT / 'screenshots'
PHOTO_PATH = '/__preview__/assets/phewa-lake-jean-marie-hullot.jpg'
PHOTO_FILE = ROOT / 'assets' / 'phewa-lake-jean-marie-hullot.jpg'
BROKEN_NEWS_PATH = '/__preview__/assets/missing-news-thumbnail.jpg'
THEMES = ('white', 'lightblue', 'beige', 'lightdark', 'darkblue', 'red')
WIDTHS = (1536, 1280, 1024, 390, 320)
CASES = (
    'sample-harness-and-default-white',
    'masthead-1536', 'masthead-1280', 'masthead-1024', 'masthead-390', 'masthead-320',
    'identity-six-member-themes', 'owner-and-other-controls',
    'blank-no-cover-controls', 'editor-slider-presets-cancel',
    'editor-pointer-capture-drag-cancel', 'editor-mobile-masthead-ratio',
    'existing-cover-pending-locked', 'existing-cover-save17-reload-fields-intact',
    'new-file-picker-editor-cancel-no-upload', 'view-lightbox-open-close',
    'profile-edit-cancel-retains-data',
    'home-exact-copy-and-retained-controls', 'home-inline-full-editor-cancel-continuity',
    'home-draft-autosave-reload', 'home-latest-for-you-tabs',
    'news-thumbnail-success-missing-error', 'home-six-themes-five-widths-fields',
    'home-rectangular-story-geometry', 'network-no-other-mutations',
)
# Queries required by the existing shell, profile and sample posts. Unknown local
# GET queries are blocked rather than expanding privileges to mutation endpoints.
READ_PROCEDURES = {
    'auth.me', 'users.getProfile', 'users.profileViewerSummary', 'users.search',
    'posts.feed', 'posts.getByUser', 'posts.getById', 'posts.getLikedPostIds',
    'posts.getEditHistory', 'posts.getReshareCount', 'follows.status',
    'friends.status', 'friends.pendingCount', 'blocks.check',
    'photos.getGalleryDocs', 'photos.getGalleryPhotos', 'photos.getGalleryVideos',
    'photos.listCoverPhotos', 'photos.listProfilePhotos',
    'stories.feed', 'stories.hasActive', 'stories.getHighlights',
    'stories.getHighlightItems', 'stories.getReactionCounts',
    'postReactions.getCounts', 'reactions.getCounts', 'bookmarks.getSaved',
    'bookmarks.isBookmarked', 'bookmarks.getCounts', 'shares.getCounts',
    'comments.list', 'polls.getForPost', 'events.getMy', 'events.birthdays',
    'recommendations.feed', 'recommendations.settings', 'notifications.unreadCount',
    'notifications.list', 'dm.unreadCount', 'dm.listConversations',
    'dm.getConversations', 'dm.getPresence', 'callHistory.missedCount',
    'websiteNotice.getActive', 'push.getVapidPublicKey', 'newsFeed.headlines',
    'feedNews.list', 'landing.preview',
    # Read-only queries actually used by Home/full-composer UI, never mutations.
    'admin.getMediaLimits', 'posts.myDailyQuota', 'friends.listEnriched',
    'stories.hasActiveFeed', 'suggestions.people', 'pages.suggested',
    'feedAds.getActive', 'reels.feed', 'live.listActive',
}
MOCKED_AMBIENT = {'dm.updatePresence', 'users.recordProfileView'}
BACKEND_BASELINES = {
    'server/db.ts': 'cf10a8f3601319c0e4a11ff53969006081ad23ec014214afa702eeeb72837bc2',
    'drizzle/schema.ts': 'd08f4a66c5fc79206e493be4e61c323fe44cb85cc91ef2b220ccdec56e6fff4b',
}
ROUTER_BASELINE_SHA = '05666bda0df6a65cd7caac55f8d039defa2db31b2be6c8cb8328d8eec79d8b13'
BASELINE_COMMIT = 'd8a2820b8340efb6ffd8b7bdd038cd2732076d1d'
NEWS_START = '// ─── Home News Feed Router ──────────────────────────────────────────────────\n'
NEWS_END = '// ─── Suggestions Router ───────────────────────────────────────────────────────\n'
NEWS_IMPORT = 'import { parseRssItems } from "./newsFeed";\n'
checks, errors, blocked, forbidden, allowed_updates, forwarded, screenshots = [], [], [], [], [], [], []
mocked_image_errors = []


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def normalized_path(path):
    for _ in range(4):
        decoded = unquote(path)
        if decoded == path:
            break
        path = decoded
    return path.replace('\\', '/')


def is_local_url(url):
    parsed = urlparse(url)
    return (parsed.scheme == 'http' and parsed.netloc == '127.0.0.1:3000'
            and parsed.username is None and parsed.password is None)


def is_original_path(path):
    path = normalized_path(path)
    return (bool(re.search(r'/(?:uploads|attached_assets|manus-storage|theme-assets)(?:/|$)', path))
            or '..' in path.split('/') or path.startswith('/@fs/'))


def is_vite_dependency_script(path, method, resource_type):
    """Vite serves dependencies/shared frontend modules through @fs, not originals."""
    path = normalized_path(path)
    prefix = '/@fs' + str(PROJECT) + '/node_modules/'
    shared = '/@fs' + str(PROJECT) + '/shared/'
    return (method in ('GET', 'HEAD') and resource_type == 'script'
            and ((path.startswith(prefix) and path.endswith(('.js', '.mjs', '.json', '.css')))
                 or (path.startswith(shared) and path.endswith(('.ts', '.js', '.mjs'))))
            and '..' not in path.split('/')
            and not re.search(r'/(?:uploads|attached_assets|manus-storage|theme-assets)(?:/|$)', path))


def no_duplicate_keys(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, 'Duplicate JSON key in mutation input')
        result[key] = value
    return result


def crop_payload(url, method, body):
    """Pure contract: accept exactly one batched integer crop-field update."""
    parsed = urlparse(url)
    require(is_local_url(url), 'Crop update is not exact loopback origin')
    require(method == 'POST' and parsed.path == '/api/trpc/users.updateProfile', 'Not exact crop procedure')
    require(parse_qs(parsed.query, keep_blank_values=True) == {'batch': ['1']} and not parsed.fragment,
            'Crop update must have only the single-item batch query')
    raw = json.loads(body or '', object_pairs_hook=no_duplicate_keys)
    require(isinstance(raw, dict) and set(raw) == {'0'}, 'Crop batch must have only index 0')
    envelope = raw['0']
    require(isinstance(envelope, dict) and set(envelope) == {'json'}, 'Unexpected crop serialization fields')
    payload = envelope['json']
    require(isinstance(payload, dict) and set(payload) == {'coverCropY'}, 'Only coverCropY may be written')
    value = payload['coverCropY']
    require(type(value) is int and 0 <= value <= 100, 'coverCropY must be integer 0..100')
    return value


class LocalRedirectsOnly(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        require(is_local_url(newurl), 'Refusing unsafe preflight redirect BEFORE following it')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch_json(path, guest=False):
    require(path.startswith('/') and not path.startswith('//'), 'Unsafe preflight path')
    require(not is_original_path(path), 'Original path forbidden in preflight')
    headers = {'Cookie': 'ff_preview_guest=1'} if guest else {}
    opener = build_opener(LocalRedirectsOnly())
    with opener.open(Request(BASE + path, headers=headers), timeout=8) as response:
        require(is_local_url(response.geturl()), 'Unsafe preflight response URL')
        return json.load(response)


def fixture(name, input_value=None, guest=False):
    require(name in READ_PROCEDURES, 'Unsafe fixture query')
    query = '?' + urlencode({'input': json.dumps({'json': input_value})}) if input_value is not None else ''
    result = fetch_json('/api/trpc/' + name + query, guest)
    require('error' not in result, 'Fixture procedure failed: ' + name)
    return result['result']['data']['json']


def profile_record(user_id=101):
    return fixture('users.getProfile', {'userId': user_id})['user']


def other_fields(user):
    return {key: value for key, value in user.items() if key != 'coverCropY'}


def split_router_sections(source):
    require(source.count(NEWS_START) == 1 and source.count(NEWS_END) == 1,
            'Router boundary markers missing/duplicated; refuse broad exclusion')
    start, end = source.index(NEWS_START), source.index(NEWS_END)
    require(start < end, 'Home News Feed boundaries are out of order')
    news = source[start:end]
    require(news.count('const newsFeedRouter = router({') == 1,
            'Expected one newsFeedRouter inside verified section')
    require(not re.search(r'const\s+\w+Router\s*=\s*router\(',
                          news.replace('const newsFeedRouter = router({', '')),
            'Another router lies inside the news exclusion')
    require(source[end:].startswith(NEWS_END + 'const suggestionsRouter = router({'),
            'Suggestions boundary no longer encloses the next router')
    return source[:start], news, source[end:]


def compare_router_sections(clean, current):
    before, old_news, after = split_router_sections(clean)
    now_before, new_news, now_after = split_router_sections(current)
    require(before.count(NEWS_IMPORT) == 0 and now_before.count(NEWS_IMPORT) == 1,
            'Exactly one pure RSS-helper import expected outside news section')
    require(now_before.replace(NEWS_IMPORT, '', 1) == before and now_after == after,
            'A non-news router/import/auth section changed from clean d8a2820')
    # The intended change is headlines parsing only, not news-source admin writes.
    marker = '  sources: protectedProcedure.query'
    require(old_news.count(marker) == new_news.count(marker) == 1,
            'News-source admin boundary missing/duplicated')
    require(old_news[old_news.index(marker):] == new_news[new_news.index(marker):],
            'News-source admin procedure definitions changed')
    return {'baselineCommit': BASELINE_COMMIT, 'boundaryMarkersVerified': True,
            'outsideNewsByteIdentical': True, 'newsSourceAdminUnchanged': True,
            'onlyNewImport': NEWS_IMPORT.strip()}


def source_guard():
    for file, baseline in BACKEND_BASELINES.items():
        require(hashlib.sha256((PROJECT / file).read_bytes()).hexdigest() == baseline,
                'Production persistence changed: ' + file)
    # Read-only Git object access, never checkout/reset/add/commit/deploy.
    clean_bytes = subprocess.run(['git', 'show', BASELINE_COMMIT + ':server/routers.ts'],
                                 cwd=PROJECT, check=True, capture_output=True, timeout=8).stdout
    require(hashlib.sha256(clean_bytes).hexdigest() == ROUTER_BASELINE_SHA,
            'Clean router baseline does not match the prior protected hash')
    return compare_router_sections(clean_bytes.decode(), (PROJECT / 'server/routers.ts').read_text())


def preflight():
    status = fetch_json('/__preview__/status')
    require(status.get('sampleOnly') is True, 'Refusing non-sample preview')
    require(status.get('liveBackendConnected') is False, 'Refusing connected backend')
    # Check only source files, never import backend or open originals.
    persistence_guard = source_guard()
    harness = (ROOT / 'preview.mjs').read_text()
    require(re.search(r"if\s*\(\s*name\s*===\s*['\"]users\.updateProfile['\"]\s*\)", harness),
            'Parent must add ONLY the memory-only users.updateProfile coverCropY fixture before browser launch')
    member = fixture('auth.me')
    require(member and member['id'] == 101 and member['email'] == 'aarav@example.invalid', 'Not fake member 101')
    require(fixture('auth.me', guest=True) is None, 'Visitor cookie must yield null auth.me')
    samples = {user_id: profile_record(user_id) for user_id in (101, 102, 103)}
    for user_id, user in samples.items():
        require(user['id'] == user_id and user['email'].endswith('@example.invalid'), 'Not an invented sample profile')
        require(user.get('avatar') is None, 'Do not load an original profile-photo asset')
        require(user.get('coverPhoto') == (None if user_id == 103 else PHOTO_PATH), 'Unexpected/original cover asset')
    require(PHOTO_FILE.resolve() == ROOT / 'assets' / PHOTO_FILE.name and PHOTO_FILE.is_file(), 'Need exact licensed QA JPG, not a symlink/original')
    news = fixture('newsFeed.headlines', {'perSource': 4})
    require(len(news) == 3 and [item.get('imageUrl') for item in news] == [PHOTO_PATH, None, BROKEN_NEWS_PATH],
            'Need exact success/missing/broken local news fixtures')
    require(all(urlparse(item['link']).hostname == 'example.invalid' for item in news),
            'News fixtures must use invented example.invalid links')
    return {'status': status, 'profiles': list(samples), 'beforeUser101': samples[101],
            'writePolicy': 'only batched users.updateProfile {coverCropY:int0..100}; memory-only fixture',
            'licensedPickerFile': str(PHOTO_FILE), 'backendImported': False, 'originalImagesRead': False,
            'persistenceGuard': persistence_guard, 'newsFixtureImageUrls': [item.get('imageUrl') for item in news]}


def color_rgb(value):
    match = re.fullmatch(r'rgba?\(([^)]+)\)', value.strip())
    require(match is not None, 'Unsupported computed identity color: ' + value)
    parts = [float(piece) for piece in re.split(r'[,\s/]+', match.group(1)) if piece]
    require(len(parts) in (3, 4) and (len(parts) == 3 or parts[3] == 1), 'Identity foreground must be opaque sRGB')
    return tuple(parts[:3])


def luminance(rgb):
    channels = [channel / 255 for channel in rgb]
    return sum((channel / 12.92 if channel <= .04045 else ((channel + .055) / 1.055) ** 2.4) * weight
               for channel, weight in zip(channels, (.2126, .7152, .0722)))


def contrast(a, b):
    low, high = sorted((luminance(a), luminance(b)))
    return (high + .05) / (low + .05)


def self_check():
    url = BASE + '/api/trpc/users.updateProfile?batch=1'
    accepted = [crop_payload(url, 'POST', json.dumps({'0': {'json': {'coverCropY': y}}})) for y in (0, 17, 100)]
    rejected = 0
    bad = [True, False, -1, 101, 17.5, '17', None]
    samples = [(url, 'POST', json.dumps({'0': {'json': {'coverCropY': value}}})) for value in bad]
    samples += [(url, 'POST', json.dumps({'0': {'json': {'coverCropY': 17, 'name': 'changed'}}})),
                (url, 'POST', json.dumps({'0': {'json': {'coverCropY': 17}}, '1': {'json': {}}})),
                (url, 'POST', '{"0":{"json":{"coverCropY":17,"coverCropY":50}}}'),
                (url.replace('127.0.0.1', 'localhost'), 'POST', '{"0":{"json":{"coverCropY":17}}}'),
                (url.replace('http:', 'https:'), 'POST', '{"0":{"json":{"coverCropY":17}}}'),
                (url.replace('users.updateProfile', 'photos.uploadCoverPhoto'), 'POST', '{}'),
                (url, 'GET', '{}'), (url.replace('?batch=1', ''), 'POST', '{}'),
                (url, 'POST', json.dumps({'0': {'json': {'coverCropY': 17}, 'meta': {}}})),
                (url + '&extra=1', 'POST', '{"0":{"json":{"coverCropY":17}}}'),
                (url + '&batch=1', 'POST', '{"0":{"json":{"coverCropY":17}}}'),
                (url + '#fragment', 'POST', '{"0":{"json":{"coverCropY":17}}}')]
    for test_url, method, body in samples:
        try:
            crop_payload(test_url, method, body)
        except (AssertionError, ValueError, TypeError):
            rejected += 1
        else:
            raise AssertionError('Unsafe crop write accepted: ' + body)
    require(not is_local_url('http://127.0.0.1:3000@example.invalid/x'), 'Credential origin bypass')
    require(all(is_original_path(path) for path in ('/uploads/a.jpg', '/%75ploads/a.jpg', '/@fs/etc/a.jpg', '/theme-assets/a.png', '/x/../a')), 'Original-path bypass')
    dependency = '/@fs' + str(PROJECT) + '/node_modules/.vite/deps/react.js'
    require(is_vite_dependency_script(dependency, 'GET', 'script'), 'Installed Vite dependency must load')
    require(is_vite_dependency_script('/@fs' + str(PROJECT) + '/shared/registration.ts', 'GET', 'script'), 'Shared frontend module must load')
    require(is_vite_dependency_script('/@fs' + str(PROJECT) + '/node_modules/@emoji-mart/data/sets/15/native.json', 'GET', 'script'), 'Installed JSON module must load')
    require(not any(is_vite_dependency_script(path, method, kind) for path, method, kind in (
        (dependency, 'POST', 'script'), (dependency, 'GET', 'image'),
        ('/@fs/etc/passwd.js', 'GET', 'script'), (dependency.replace('/node_modules/', '/upload/'), 'GET', 'script'),
        (dependency.replace('react.js', '../secret.js'), 'GET', 'script'),
        (dependency.replace('react.js', 'photo.jpg'), 'GET', 'image'))), 'Vite exception permits unsafe file read')
    require(math.isclose(contrast((0, 0, 0), (255, 255, 255)), 21), 'Contrast helper failed')
    sample = 'unchanged-prefix\n' + NEWS_START + 'const newsFeedRouter = router({\n  sources: protectedProcedure.query unchanged\n});\n' + NEWS_END + 'const suggestionsRouter = router({ unchanged });\n'
    compare_router_sections(sample, NEWS_IMPORT + sample)
    invalid_sections = [sample, NEWS_IMPORT + sample.replace('unchanged-prefix', 'altered-prefix'),
                        NEWS_IMPORT + sample.replace('unchanged });', 'altered });'),
                        NEWS_IMPORT + sample.replace(NEWS_END, ''),
                        NEWS_IMPORT + sample.replace(NEWS_START, NEWS_START + NEWS_START),
                        NEWS_IMPORT + sample.replace('query unchanged', 'query altered')]
    for candidate in invalid_sections:
        try:
            compare_router_sections(sample, candidate)
        except AssertionError:
            pass
        else:
            raise AssertionError('Router exclusion accepted an unsafe synthetic change')
    persistence_guard = source_guard()  # Local source/Git reads only, never HTTP.
    print(json.dumps({'offlineSafetyContracts': 'PASS', 'acceptedCropPositions': accepted,
                      'rejectedMutationShapes': rejected, 'browserLaunched': False,
                      'networkRequests': 0, 'caseCount': len(CASES),
                      'rejectedSyntheticRouterChanges': len(invalid_sections),
                      'persistenceGuard': persistence_guard}, indent=2))


def main(expected_cases):
    started = time.monotonic()
    guard = preflight()  # Must finish BEFORE importing/launching Playwright.
    from playwright.sync_api import expect, sync_playwright
    from PIL import Image
    expect.set_options(timeout=8000)
    state = {'hold': False, 'deferred': []}

    def budget():
        require(time.monotonic() - started < 300, 'Five-minute suite budget exhausted')

    def record(name, action):
        if name not in expected_cases:
            return
        budget()
        began = time.monotonic()
        try:
            details = action()
            checks.append({'case': name, 'pass': True, 'details': details,
                           'durationSeconds': round(time.monotonic() - began, 3)})
        except Exception as exc:
            checks.append({'case': name, 'pass': False, 'details': str(exc)[:4000],
                           'durationSeconds': round(time.monotonic() - began, 3)})
            try:
                checks[-1]['failureScreenshot'] = shot('FAIL-' + name)
            except Exception as screenshot_error:
                checks[-1]['failureScreenshotError'] = str(screenshot_error)[:500]
        print(name, 'PASS' if checks[-1]['pass'] else 'FAIL', flush=True)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
        context = browser.new_context(viewport={'width': 1536, 'height': 1050},
                                      device_scale_factor=1, service_workers='block', accept_downloads=False)

        def safe_route(route):
            request = route.request
            parsed = urlparse(request.url)
            entry = {'url': request.url, 'method': request.method}
            if parsed.scheme == 'blob' and request.resource_type == 'image' and is_local_url(request.url.removeprefix('blob:')):
                route.continue_()  # In-memory licensed picker preview, not a server/original read.
                return
            if not is_local_url(request.url):
                blocked.append({**entry, 'reason': 'external/non-loopback request blocked'})
                route.abort()
                return
            if (parsed.path == BROKEN_NEWS_PATH and not parsed.query and request.method in ('GET', 'HEAD')
                    and request.resource_type == 'image'):
                mocked_image_errors.append({**entry, 'fixtureOnly': True, 'forwarded': False, 'status': 404})
                route.fulfill(status=404, content_type='text/plain', body='Invented missing news fixture')
                return
            vite_script = is_vite_dependency_script(parsed.path, request.method, request.resource_type)
            if (is_original_path(parsed.path) and not vite_script) or (request.resource_type == 'image' and parsed.path != PHOTO_PATH):
                blocked.append({**entry, 'reason': 'original/non-fixture image read blocked before forwarding'})
                route.abort()
                return
            procedures = parsed.path.removeprefix('/api/trpc/').split(',') if parsed.path.startswith('/api/trpc/') else []
            if request.method == 'POST' and procedures and set(procedures).issubset(MOCKED_AMBIENT):
                blocked.append({**entry, 'reason': 'ambient presence/profile view mocked in browser; no server write'})
                results = [{'result': {'data': {'json': {'success': True}}}} for _ in procedures]
                route.fulfill(status=200, content_type='application/json',
                              body=json.dumps(results if parse_qs(parsed.query).get('batch') == ['1'] else results[0]))
                return
            if request.method not in ('GET', 'HEAD'):
                try:
                    require(guard['status']['sampleOnly'] is True and guard['status']['liveBackendConnected'] is False, 'Fixture guard lost')
                    value = crop_payload(request.url, request.method, request.post_data)
                except Exception as exc:
                    forbidden.append({**entry, 'reason': 'mutation/auth/upload blocked: ' + str(exc)})
                    route.abort()
                    return
                allowed_updates.append({**entry, 'input': {'coverCropY': value}, 'fixtureOnly': True})
                if state['hold']:
                    state['deferred'].append(route)
                    return
            elif parsed.path.startswith('/api/') and (not procedures or not set(procedures).issubset(READ_PROCEDURES)):
                blocked.append({**entry, 'reason': 'unapproved query/auth beyond auth.me blocked'})
                route.abort()
                return
            forwarded.append(entry)
            route.continue_()

        context.route('**/*', safe_route)
        # Never connect_to_server and never synchronous socket.close (known deadlock).
        require(hasattr(context, 'route_web_socket'), 'Playwright websocket guard is required')
        context.route_web_socket('**/*', lambda socket: None)
        page = context.new_page()
        page.set_default_timeout(8000)
        page.set_default_navigation_timeout(20000)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('dialog', lambda dialog: dialog.dismiss())
        page.on('download', lambda download: forbidden.append({'reason': 'Unexpected download attempt'}))

        def go(path):
            budget()
            page.goto(BASE + path, wait_until='domcontentloaded')

        def viewport(width):
            page.set_viewport_size({'width': width, 'height': 1050 if width >= 640 else 950})

        def member(theme='white', user_id=101, width=1536, clear=False):
            viewport(width)
            go('/__preview__/member')  # Fixture cookie only, never login/logout.
            page.evaluate('''({theme,clear}) => {
              if(clear) localStorage.removeItem('facingface-theme');
              else localStorage.setItem('facingface-theme',theme);
            }''', {'theme': theme, 'clear': clear})
            go('/profile/' + str(user_id))
            expect(page.locator('.ff-profile-name')).to_be_visible()
            page.wait_for_function('''theme => document.documentElement.dataset.ffExperience==='member' &&
              document.documentElement.classList.contains('theme-'+theme)''', arg='white' if clear else theme)

        def shot(name):
            SHOTS.mkdir(parents=True, exist_ok=True)
            path = SHOTS / (name + '.png')
            page.screenshot(path=str(path), full_page=False)
            screenshots.append(str(path))
            return str(path)

        def geometry():
            header = page.locator('.ff-profile-masthead')
            expect(header).to_have_class(re.compile(r'\bhas-cover\b'))
            header.scroll_into_view_if_needed()
            image = header.locator(':scope > .ff-profile-cover .ff-profile-cover-image')
            expect(image).to_be_visible()
            page.wait_for_function('''() => {const img=document.querySelector('.ff-profile-cover-image');
              return img && img.complete && img.naturalWidth>0;}''')
            data = header.evaluate('''head => {
              const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};
              const cover=head.querySelector(':scope > .ff-profile-cover'),img=cover?.querySelector('.ff-profile-cover-image'),
                identity=head.querySelector('.ff-profile-identity'),tools=head.querySelector('.ff-profile-cover-tools'),
                info=head.querySelector(':scope > .ff-profile-information'),portrait=head.querySelector('.ff-profile-portrait'),
                intro=head.querySelector('.ff-profile-introduction'),actions=head.querySelector('.ff-profile-actions'),stats=head.querySelector('.ff-profile-stats');
              return {head:rect(head),cover:cover?rect(cover):null,image:img?rect(img):null,identity:rect(identity),
                tools:tools?rect(tools):null,information:info?rect(info):null,portrait:portrait?rect(portrait):null,
                introduction:intro?rect(intro):null,actions:actions?rect(actions):null,stats:stats?rect(stats):null,
                toolsInInformation:!!info?.contains(tools),position:cover?getComputedStyle(cover).position:null,
                identityPosition:getComputedStyle(identity).position,infoPosition:info?getComputedStyle(info).position:null,
                filter:img?getComputedStyle(img).filter:null,imageOpacity:img?getComputedStyle(img).opacity:null,
                coverPseudo:['::before','::after'].map(p=>({content:getComputedStyle(cover,p).content,background:getComputedStyle(cover,p).backgroundImage})),
                overlayCount:cover?cover.querySelectorAll('.ff-profile-cover-scrim,.ff-profile-scrim').length:0,
                fit:img?getComputedStyle(img).objectFit:null,objectPosition:img?getComputedStyle(img).objectPosition:null,
                src:img?.currentSrc,documentWidth:document.documentElement.scrollWidth,viewport:innerWidth};
            }''')
            require(all(data[key] for key in ('cover', 'tools', 'information', 'portrait', 'introduction', 'actions', 'stats')),
                    'Short cover/information/portrait/tools/actions/stats missing')
            require(abs(data['cover']['x'] - data['head']['x']) <= 2.1 and abs(data['cover']['y'] - data['head']['y']) <= 2.1,
                    'Photo stage does not start at masthead top')
            require(abs(data['cover']['width'] - data['head']['width']) <= 2.1, 'Photo stage does not span card width')
            for key in ('x', 'y', 'width', 'height'):
                require(abs(data['image'][key] - data['cover'][key]) <= 2.1, 'Image does not fill actual photo stage')
            expected_height = 180 if data['viewport'] <= 640 else 230
            require(abs(data['cover']['height'] - expected_height) <= 2.1, 'Cover stage is not dedicated 230/180 height')
            require(data['head']['height'] > data['cover']['height'] + 100, 'Cover accidentally consumes full information masthead')
            require(data['position'] in ('relative', 'static') and data['fit'] == 'cover', 'Photo stage not normal-flow/object-fit cover')
            edge = data['cover']['y'] + data['cover']['height']
            require(data['information']['y'] >= edge - 1 and data['toolsInInformation'], 'Information/tools not below photo stage')
            for key in ('introduction', 'tools', 'actions', 'stats'):
                require(data[key]['y'] >= edge - 1, key + ' overlaps the cover image')
            require(data['identityPosition'] not in ('absolute', 'fixed') and data['infoPosition'] not in ('absolute', 'fixed'),
                    'Identity or information is out of normal document flow')
            require(data['portrait']['y'] < edge - 8 and data['portrait']['y'] + data['portrait']['height'] > edge + 8,
                    'Avatar does not overlap the lower photo-stage edge')
            require(data['filter'] == 'none' and data['imageOpacity'] == '1' and data['overlayCount'] == 0,
                    'Clear cover image is filtered/faded/scrimmed')
            require(all(p['content'] in ('none', 'normal') for p in data['coverPseudo']), 'Photo stage has a pseudo-element scrim')
            require(urlparse(data['src']).path == PHOTO_PATH, 'Non-fixture cover image')
            require(data['documentWidth'] <= data['viewport'] + 1, 'Profile causes horizontal page overflow')
            for element in page.locator('.ff-profile-cover-tools button').all():
                expect(element).to_be_visible()
                box = element.bounding_box()
                require(box and box['x'] >= -1 and box['x'] + box['width'] <= data['viewport'] + 1, 'Cover control outside viewport')
                require(element.evaluate("el=>!el.parentElement.closest('button,[role=button]')"), 'Nested interactive cover controls')
            return data

        def image_position():
            return page.locator('.ff-profile-cover-image').evaluate('el=>getComputedStyle(el).objectPosition')

        def editor():
            page.get_by_role('button', name='Adjust cover photo', exact=True).click()
            dialog = page.get_by_role('dialog', name='Adjust cover photo', exact=True)
            expect(dialog).to_be_visible()
            expect(dialog.get_by_test_id('profile-cover-preview')).to_be_visible()
            expect(dialog.get_by_role('img', name='Cover preview', exact=True)).to_be_visible()
            expect(page.get_by_role('dialog', name='Image lightbox', exact=True)).to_have_count(0)
            expect(dialog.get_by_role('button', name='Save Cover', exact=True)).to_be_enabled()
            return dialog

        def slider(dialog):
            control = dialog.get_by_role('slider', name='Vertical photo position', exact=True)
            expect(control).to_be_visible()
            return control

        def read_y(control):
            return float(control.input_value() if control.evaluate('el=>el.tagName') == 'INPUT' else control.get_attribute('aria-valuenow'))

        def set_y(dialog, value):
            control = slider(dialog)
            control.focus()
            control.press('Home')
            for _ in range(value):
                control.press('ArrowRight')
            require(read_y(control) == value, 'Accessible slider did not reach expected integer position')
            expect(dialog.get_by_role('img', name='Cover preview', exact=True)).to_have_css('object-position', f'50% {value}%')
            return control

        def cancel(dialog):
            dialog.get_by_role('button', name='Cancel', exact=True).click()
            expect(dialog).to_have_count(0)

        def initial():
            member(clear=True)
            require(page.evaluate('localStorage.getItem("facingface-theme")') is None, 'Default White was newly persisted')
            geometry()
            return {**guard, 'memberDefault': 'white', 'preferenceUnchanged': True}

        def geometry_case(width):
            member(width=width)
            result = geometry()
            result['screenshot'] = shot(f'masthead-white-{width}')
            ratio = result['cover']['width'] / result['cover']['height']
            count = len(allowed_updates)
            dialog = editor()
            preview = dialog.get_by_test_id('profile-cover-preview').bounding_box()
            require(preview and abs((preview['width'] / preview['height']) / ratio - 1) <= .035,
                    'Editor framing differs from actual photo stage')
            cancel(dialog)
            require(len(allowed_updates) == count, 'Geometry editor Cancel sent a mutation')
            result['photoStageRatio'] = ratio
            result['editorPreviewRatio'] = preview['width'] / preview['height']
            return result

        def identity_readability():
            member()
            results = {}
            for theme in THEMES:
                budget()
                page.evaluate('theme=>localStorage.setItem("facingface-theme",theme)', theme)
                page.reload(wait_until='domcontentloaded')
                expect(page.locator('.ff-profile-name')).to_have_text('Aarav Sharma')
                geometry()
                # Measure rendered BACKING pixels with only text color hidden, not
                # images re-read from disk. Identity now sits on themed information.
                selectors = '.ff-profile-name,.ff-profile-bio,.ff-profile-meta > span'
                targets = page.locator(selectors).evaluate_all('''els=>els.map(el=>{
                  const r=el.getBoundingClientRect(),s=getComputedStyle(el);
                  return {text:el.innerText,rect:{x:r.x,y:r.y,width:r.width,height:r.height},color:s.color,
                    fontSize:parseFloat(s.fontSize),fontWeight:parseFloat(s.fontWeight)};})''')
                require(targets and all(target['text'].strip() for target in targets), 'Identity text missing')
                # DOM references cannot cross Python. Keep restoration records in
                # this temporary page-local slot and remove it immediately after.
                page.evaluate('''selectors=>{window.__ffCoverQaStyles=[...document.querySelectorAll(selectors)]
                  .flatMap(el=>[el,...el.querySelectorAll('*')]).map(el=>({el,old:el.getAttribute('style')}));
                  for(const {el} of window.__ffCoverQaStyles){el.style.setProperty('color','transparent','important');el.style.setProperty('text-shadow','none','important');}}''', selectors)
                try:
                    backing = Image.open(io.BytesIO(page.screenshot())).convert('RGB')
                finally:
                    page.evaluate('''()=>{for(const {el,old} of window.__ffCoverQaStyles){if(old===null)el.removeAttribute('style');else el.setAttribute('style',old);}delete window.__ffCoverQaStyles;}''')
                ratios = []
                for target in targets:
                    box = target['rect']
                    require(box['width'] > 0 and box['height'] > 0 and box['x'] >= 0 and box['y'] >= 0,
                            'Identity text clipped/invisible')
                    samples = []
                    for ix in range(1, 10):
                        for iy in range(1, 5):
                            x = min(backing.width - 1, round(box['x'] + box['width'] * ix / 10))
                            y = min(backing.height - 1, round(box['y'] + box['height'] * iy / 5))
                            samples.append(contrast(color_rgb(target['color']), backing.getpixel((x, y))))
                    threshold = 3 if target['fontSize'] >= 24 or (target['fontSize'] >= 18.66 and target['fontWeight'] >= 700) else 4.5
                    require(min(samples) >= threshold, f'{theme}: identity backing contrast below {threshold}: {target["text"]}: {min(samples):.3f}')
                    ratios.append({'text': target['text'], 'minimumSampleContrast': round(min(samples), 3), 'threshold': threshold})
                results[theme] = {'identityBackingPixelSamples': ratios, 'screenshot': shot(f'identity-{theme}-1536')}
            return {'sixMemberThemes': results, 'fullAccessibilityAudit': False}

        def controls():
            member()
            for name in ('Open cover photo viewer', 'Adjust cover photo'):
                expect(page.get_by_role('button', name=name, exact=True)).to_be_visible()
            expect(page.locator('.ff-profile-cover-tools').get_by_role('button', name=re.compile(r'^Change (?:Cover|cover photo)$'))).to_be_visible()
            member(user_id=102)
            expect(page.get_by_role('button', name='Open cover photo viewer', exact=True)).to_be_visible()
            expect(page.get_by_role('button', name='Adjust cover photo', exact=True)).to_have_count(0)
            expect(page.locator('.ff-profile-cover-tools').get_by_role('button', name=re.compile(r'^(?:Change|Add) ', re.I))).to_have_count(0)
            return {'owner101': 'View/Adjust/Change', 'other102': 'View only', 'relationshipActionsNotClicked': True}

        def blank():
            member(user_id=103)
            expect(page.locator('.ff-profile-cover-image')).to_have_count(0)
            expect(page.locator('.ff-profile-masthead')).not_to_have_class(re.compile(r'\bhas-cover\b'))
            empty = page.locator('.ff-profile-cover-blank')
            expect(empty).to_have_attribute('aria-hidden', 'true')
            require(empty.get_attribute('role') is None and empty.get_attribute('tabindex') is None, 'Blank cover remains interactive')
            empty_box = empty.bounding_box()
            require(empty_box and abs(empty_box['height'] - 112) <= 2.1, 'Empty desktop profile stage is not compact 112px')
            viewport(390)
            empty_box_mobile = empty.bounding_box()
            require(empty_box_mobile and abs(empty_box_mobile['height'] - 96) <= 2.1, 'Empty mobile profile stage is not compact 96px')
            for name in ('View cover photo', 'Open cover photo viewer', 'Adjust cover photo', 'Add cover photo'):
                expect(page.get_by_role('button', name=name, exact=True)).to_have_count(0)
            return {'profile103Blank': True, 'decorativeOnly': True, 'desktopStage': empty_box, 'mobileStage': empty_box_mobile}

        def presets_cancel():
            member()
            before, position, count = profile_record(), image_position(), len(allowed_updates)
            dialog = editor()
            require(read_y(slider(dialog)) == before['coverCropY'], 'Adjust did not start at saved Y')
            for name, value in (('Top', 0), ('Centre', 50), ('Bottom', 100)):
                dialog.get_by_role('button', name=name, exact=True).click()
                require(read_y(slider(dialog)) == value, 'Preset failed: ' + name)
                expect(dialog.get_by_role('img', name='Cover preview', exact=True)).to_have_css('object-position', f'50% {value}%')
            set_y(dialog, 17)
            cancel(dialog)
            require(image_position() == position and profile_record() == before and len(allowed_updates) == count, 'Cancel persisted/changed existing cover')
            dialog = editor()
            require(read_y(slider(dialog)) == before['coverCropY'], 'Reopen retained cancelled draft')
            page.keyboard.press('Escape')
            expect(dialog).to_have_count(0)
            require(profile_record() == before and len(allowed_updates) == count, 'Escape persisted cover draft')
            return {'presets': {'Top': 0, 'Centre': 50, 'Bottom': 100}, 'keyboardSlider17': True, 'CancelAndEscapeNoSave': True}

        def drag_cancel():
            member()
            before, position, count = profile_record(), image_position(), len(allowed_updates)
            dialog = editor()
            dialog.get_by_role('button', name='Centre', exact=True).click()
            preview = dialog.get_by_test_id('profile-cover-preview')
            preview.evaluate('''el=>{el.dataset.qaGotCapture='0';el.dataset.qaLostCapture='0';
              el.addEventListener('gotpointercapture',()=>el.dataset.qaGotCapture=String(+el.dataset.qaGotCapture+1));
              el.addEventListener('lostpointercapture',()=>el.dataset.qaLostCapture=String(+el.dataset.qaLostCapture+1));}''')
            box = preview.bounding_box()
            require(box and box['height'] > 0, 'Missing drag preview')
            x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
            page.mouse.move(x, y)
            page.mouse.down()
            try:
                page.mouse.move(x, y + box['height'] * .2, steps=5)
                page.mouse.move(box['x'] + box['width'] + 15, y + box['height'] * .35, steps=5)
            finally:
                page.mouse.up()
            value = read_y(slider(dialog))
            require(0 <= value <= 100 and value != 50, 'Pointer drag did not reposition/clamp')
            require(int(preview.get_attribute('data-qa-got-capture') or 0) > 0 and int(preview.get_attribute('data-qa-lost-capture') or 0) > 0, 'Pointer capture/release missing')
            cancel(dialog)
            require(image_position() == position and profile_record() == before and len(allowed_updates) == count, 'Drag Cancel saved a crop')
            return {'draggedY': value, 'pointerCapturedAndReleased': True, 'continuedOutsidePreview': True, 'cancelledNoSave': True}

        def mobile_ratio():
            results = {}
            for width in (390, 320):
                member(width=width)
                ratio = page.locator('.ff-profile-masthead > .ff-profile-cover').evaluate('el=>{const r=el.getBoundingClientRect();return r.width/r.height;}')
                count = len(allowed_updates)
                dialog = editor()
                preview = dialog.get_by_test_id('profile-cover-preview').bounding_box()
                require(preview and preview['width'] > 0 and preview['height'] > 0, 'Mobile preview missing')
                actual = preview['width'] / preview['height']
                require(abs(actual / ratio - 1) <= .035, 'Preview does not match measured PHOTO-STAGE aspect ratio')
                require(preview['x'] >= -1 and preview['x'] + preview['width'] <= width + 1, 'Mobile preview overflows')
                set_y(dialog, 17)
                for name in ('Top', 'Centre', 'Bottom', 'Cancel', 'Save Cover'):
                    control = dialog.get_by_role('button', name=name, exact=True)
                    control.scroll_into_view_if_needed()
                    expect(control).to_be_visible()
                cancel(dialog)
                require(len(allowed_updates) == count, 'Mobile editor Cancel sent mutation')
                results[width] = {'photoStageRatioAtOpen': ratio, 'previewRatio': actual, 'sliderReachable': True, 'buttonsReachable': True}
            return results

        def pending_locked():
            member()
            before = profile_record()
            dialog = editor()
            set_y(dialog, 23)
            state['hold'] = True
            try:
                dialog.get_by_role('button', name='Save Cover', exact=True).click()
                expect(dialog.get_by_role('button', name='Cancel', exact=True)).to_be_disabled()
                expect(dialog.get_by_role('button', name='Saving…', exact=True)).to_be_disabled()
                require(len(state['deferred']) == 1, 'Exact crop fixture request was not safely held')
                for name in ('Top', 'Centre', 'Bottom'):
                    expect(dialog.get_by_role('button', name=name, exact=True)).to_be_disabled()
                control = slider(dialog)
                require(control.is_disabled() or control.get_attribute('aria-disabled') == 'true', 'Pending slider remains interactive')
                page.keyboard.press('Escape')
                expect(dialog).to_be_visible()
            finally:
                state['hold'] = False
                for route in state['deferred']:
                    forwarded.append({'url': route.request.url, 'method': route.request.method, 'deferredForPendingCheck': True})
                    route.continue_()
                state['deferred'].clear()
            expect(dialog).to_have_count(0)
            after = profile_record()
            require(after['coverCropY'] == 23 and other_fields(before) == other_fields(after), 'Pending save changed other fixture fields')
            return {'heldExactFixturePostOnly': True, 'CancelPresetsSliderLocked': True, 'EscapeDidNotDismiss': True, 'savedY': 23}

        def save17():
            member()
            before, count = profile_record(), len(allowed_updates)
            dialog = editor()
            set_y(dialog, 17)
            dialog.get_by_role('button', name='Save Cover', exact=True).click()
            expect(dialog).to_have_count(0)
            expect(page.locator('.ff-profile-cover-image')).to_have_css('object-position', '50% 17%')
            require(len(allowed_updates) == count + 1 and allowed_updates[-1]['input'] == {'coverCropY': 17}, 'Save did not write ONLY coverCropY17')
            page.reload(wait_until='domcontentloaded')
            expect(page.locator('.ff-profile-name')).to_have_text('Aarav Sharma')
            expect(page.locator('.ff-profile-cover-image')).to_have_css('object-position', '50% 17%')
            after = profile_record()
            require(after['coverCropY'] == 17 and other_fields(before) == other_fields(after), 'Reload changed name/email/other saved fields')
            require(other_fields(guard['beforeUser101']) == other_fields(after), 'Fixture changed non-crop fields during suite')
            reopened = editor()
            require(read_y(slider(reopened)) == 17, 'Reopened editor lost persisted Y17')
            cancel(reopened)
            return {'savedY': 17, 'reloadObjectPosition': image_position(), 'nameEmailAndAllOtherFieldsIntact': True,
                    'writeKeys': ['coverCropY'], 'existingCoverUploadCalls': 0, 'sampleMemoryOnlyNotRealPersistence': True}

        def picker_cancel():
            member()
            before, position, count = profile_record(), image_position(), len(allowed_updates)
            change = page.locator('.ff-profile-cover-tools').get_by_role('button', name=re.compile(r'^Change (?:Cover|cover photo)$'))
            with page.expect_file_chooser() as chosen:
                change.click()
            require(chosen.value.element.evaluate("el=>el.matches('.ff-profile-cover-tools input[type=file]')"), 'Change Cover opened avatar/wrong file input')
            chosen.value.set_files(str(PHOTO_FILE))  # Only licensed local QA asset, never original.
            dialog = page.get_by_role('dialog', name='Adjust cover photo', exact=True)
            expect(dialog).to_be_visible()
            expect(dialog.get_by_role('img', name='Cover preview', exact=True)).to_have_attribute('src', re.compile(r'^blob:'))
            expect(page.get_by_role('dialog', name='Image lightbox', exact=True)).to_have_count(0)
            cancel(dialog)
            require(profile_record() == before and image_position() == position and len(allowed_updates) == count, 'Selected-file Cancel mutated/uploaded')
            return {'pickerOpened': True, 'file': str(PHOTO_FILE), 'editorOpened': True, 'cancelled': True, 'actualUploads': 0}

        def lightbox():
            member()
            count = len(allowed_updates)
            view = page.get_by_role('button', name='Open cover photo viewer', exact=True)
            view.focus()
            view.press('Enter')
            box = page.get_by_role('dialog', name='Image lightbox', exact=True)
            expect(box).to_be_visible()
            expect(box.get_by_role('img', name='Cover photo', exact=True)).to_have_attribute('src', PHOTO_PATH)
            page.keyboard.press('Escape')
            expect(box).to_have_count(0)
            view.click()
            expect(box).to_be_visible()
            box.get_by_role('button', name='Close', exact=True).click()
            expect(box).to_have_count(0)
            require(len(allowed_updates) == count, 'View cover mutated profile')
            return {'keyboardAndClickOpened': True, 'EscapeAndCloseClosed': True, 'downloadShareNotClicked': True}

        def edit_cancel():
            member()
            before, position, count = profile_record(), image_position(), len(allowed_updates)
            page.get_by_role('button', name='Edit Profile', exact=True).click()
            expect(page.get_by_role('textbox', name='Your name', exact=True)).to_have_value(before['name'])
            page.get_by_role('textbox', name='Your name', exact=True).fill('Unsaved sample draft')
            page.get_by_role('textbox', name='Your bio', exact=True).fill('Cancelled draft only')
            geometry()  # Photo-stage height stays fixed while editing expands information below.
            page.get_by_role('button', name='Cancel profile edits', exact=True).click()
            expect(page.locator('.ff-profile-name')).to_have_text(before['name'])
            require(profile_record() == before and image_position() == position and len(allowed_updates) == count, 'Profile Edit Cancel changed saved data/cover')
            return {'editDraftCancelled': True, 'allSavedFieldsAndCoverIntact': True, 'noProfileSave': True}

        def home(theme='white', width=1536, clear_draft=False):
            budget()
            viewport(width)
            go('/__preview__/member')
            page.evaluate('''({theme,clear})=>{localStorage.setItem('facingface-theme',theme);
              if(clear)for(const key of ['post_draft_home','post_draft_photos_home','post_draft_captions_home'])localStorage.removeItem(key);}''',
                          {'theme': theme, 'clear': clear_draft})
            go('/')
            expect(page.locator('.ff-feed-intro h1')).to_have_text('your daily connection')
            expect(page.get_by_role('textbox', name='Write a post', exact=True)).to_be_visible()
            page.wait_for_function('''theme=>document.documentElement.dataset.ffExperience==='member' &&
              document.documentElement.classList.contains('theme-'+theme)''', arg=theme)

        def inline_field():
            field = page.get_by_role('textbox', name='Write a post', exact=True)
            expect(field).to_be_visible()
            expect(field).to_be_editable()
            require(field.evaluate("el=>el.tagName==='TEXTAREA' && !el.readOnly && !el.disabled && !el.closest('button,[role=button]')"),
                    'Inline draft is not a genuine independently editable textarea')
            return field

        def continue_draft():
            button = page.locator('.ff-composer-entry-continue')
            expect(button).to_have_text('Continue')
            require(button.get_attribute('aria-label') in ('Create a post', 'Continue your saved post draft'),
                    'Continue aria-label lost composer/draft intent')
            expect(button).to_have_attribute('type', 'button')
            button.click()
            dialog = page.get_by_role('dialog', name='Create a post', exact=True)
            expect(dialog).to_be_visible()
            expect(dialog.get_by_role('textbox', name='Post text', exact=True)).to_be_editable()
            return dialog

        def home_copy_controls():
            home(clear_draft=True)
            main = page.locator('.ff-feed-main')
            expect(main.locator('h1')).to_have_count(1)
            expect(main.locator('h1')).to_have_text('your daily connection')
            for text in ('A little from your world', 'Your community, closer.', 'Your feed', 'Little moments'):
                expect(main.get_by_text(text, exact=True)).to_have_count(0)
            expect(main.locator('.ff-feed-intro-copy')).to_have_count(0)
            expect(main.locator('.ff-feed-intro > :not(h1)')).to_have_count(0)
            expect(page.locator('#story-bar').locator('h1,h2,h3,.ff-story-heading,.ff-story-subtitle')).to_have_count(0)
            expect(page.get_by_role('tab', name='Latest', exact=True)).to_be_visible()
            expect(page.get_by_role('tab', name='For You', exact=True)).to_be_visible()
            expect(page.locator('#ff-news-heading')).to_have_text("Today's Latest News")
            composer = page.locator('.ff-feed-composer')
            for name in ('Photo', 'Video', 'Audio', 'Poll', 'Live'):
                expect(composer.get_by_role('button', name=name, exact=True)).to_be_visible()
            require(composer.locator('button[type=submit],input[type=submit]').count() == 0,
                    'Inline composer has a publish action')
            expect(composer.get_by_role('button', name='Post', exact=True)).to_have_count(0)
            inline_field()
            button = page.locator('.ff-composer-entry-continue')
            expect(button).to_have_attribute('aria-label', 'Create a post')
            return {'onlyHomeH1': 'your daily connection', 'removedCopyAbsent': True,
                    'retainedTabs': ['Latest', 'For You'], 'retainedTools': ['Photo', 'Video', 'Audio', 'Poll', 'Live'],
                    'noInlinePublish': True, 'screenshot': shot('home-copy-white-1536')}

        def draft_continuity_cancel():
            home(clear_draft=True)
            before_updates, before_forbidden = len(allowed_updates), len(forbidden)
            text = 'Synthetic unsent QA draft.\nSecond line remains editable.'
            inline_field().fill(text)
            page.wait_for_function('text=>localStorage.getItem("post_draft_home")===text', arg=text)
            expect(page.get_by_role('dialog', name='Create a post', exact=True)).to_have_count(0)
            dialog = continue_draft()
            full = dialog.get_by_role('textbox', name='Post text', exact=True)
            expect(full).to_have_value(text)
            changed = text + '\nEdited only inside the full editor.'
            full.fill(changed)
            page.wait_for_function('text=>localStorage.getItem("post_draft_home")===text', arg=changed)
            # Closing an unsent editor requests local discard confirmation. Cancel
            # that close via Keep editing; never click Post or Discard.
            dialog.get_by_role('button', name='Close', exact=True).click()
            confirmation = page.get_by_role('alertdialog', name='Discard draft?', exact=True)
            expect(confirmation).to_be_visible()
            confirmation.get_by_role('button', name='Keep editing', exact=True).click()
            expect(confirmation).to_have_count(0)
            expect(dialog).to_be_visible()
            expect(full).to_have_value(changed)
            # Reload closes the UI without publishing and demonstrates editor→inline continuity.
            page.reload(wait_until='domcontentloaded')
            expect(inline_field()).to_have_value(changed)
            expect(page.locator('.ff-composer-entry-continue')).to_have_attribute('aria-label', 'Continue your saved post draft')
            require(len(allowed_updates) == before_updates and len(forbidden) == before_forbidden,
                    'Draft/Cancel triggered a mutation')
            return {'inlineToFullExactText': True, 'fullToInlineAfterReloadExactText': True,
                    'cancelCloseViaKeepEditing': True, 'draftRetained': True, 'publishClicked': False,
                    'screenshot': shot('home-draft-restored-white-1536')}

        def draft_reload():
            home(width=390, clear_draft=True)
            count = len(allowed_updates)
            text = 'Unpublished mobile QA draft\nwith preserved newlines.'
            inline_field().fill(text)
            page.wait_for_function('text=>localStorage.getItem("post_draft_home")===text', arg=text)
            page.reload(wait_until='domcontentloaded')
            expect(inline_field()).to_have_value(text)
            expect(page.locator('.ff-composer-entry-continue')).to_have_attribute('aria-label', 'Continue your saved post draft')
            dialog = continue_draft()
            full = dialog.get_by_role('textbox', name='Post text', exact=True)
            expect(full).to_have_value(text)
            # Emptying this synthetic draft makes normal Close safe, not a publish.
            full.fill('')
            page.wait_for_function('()=>localStorage.getItem("post_draft_home")===null')
            dialog.get_by_role('button', name='Close', exact=True).click()
            expect(dialog).to_have_count(0)
            expect(inline_field()).to_have_value('')
            require(len(allowed_updates) == count, 'Mobile draft reload wrote backend data')
            return {'width': 390, 'autosavedLocally': True, 'reloadRestored': True,
                    'continueFullEditorMatched': True, 'syntheticDraftClearedLocallyOnly': True, 'publishClicked': False}

        def tab_changes():
            home(clear_draft=True)
            field = inline_field()
            text = 'Draft stays while switching Home tabs.'
            field.fill(text)
            latest = page.get_by_role('tab', name='Latest', exact=True)
            for_you = page.get_by_role('tab', name='For You', exact=True)
            panel = page.get_by_role('tabpanel')
            expect(latest).to_have_attribute('aria-selected', 'true')
            expect(panel).to_have_attribute('aria-labelledby', 'latest-feed-tab')
            for_you.click()
            expect(for_you).to_have_attribute('aria-selected', 'true')
            expect(latest).to_have_attribute('aria-selected', 'false')
            expect(panel).to_have_attribute('aria-labelledby', 'for-you-feed-tab')
            expect(panel.get_by_role('region', name='For You recommendations', exact=True)).to_be_visible()
            expect(field).to_have_value(text)
            latest.click()
            expect(latest).to_have_attribute('aria-selected', 'true')
            expect(for_you).to_have_attribute('aria-selected', 'false')
            expect(panel).to_have_attribute('aria-labelledby', 'latest-feed-tab')
            expect(field).to_have_value(text)
            require(any('/api/trpc/' in entry['url'] and 'recommendations.feed' in urlparse(entry['url']).path
                        and entry['method'] in ('GET', 'HEAD') for entry in forwarded), 'For You query not rendered from guarded fixture')
            field.fill('')
            return {'LatestForYouLatest': True, 'accessiblePanelLinkage': True, 'inlineDraftRetained': True,
                    'onlyReadQueries': True, 'recommendationSettingsNotChanged': True}

        def news_thumbnails():
            home()
            items = page.locator('.ff-news-item')
            expect(items).to_have_count(3)
            success = items.nth(0).locator('.ff-news-thumbnail')
            success.scroll_into_view_if_needed()
            expect(success.locator('img')).to_have_attribute('src', PHOTO_PATH)
            page.wait_for_function('''()=>{const img=document.querySelector('.ff-news-item .ff-news-thumbnail img');
              return img?.complete && img.naturalWidth>0;}''')
            expect(success.locator('svg')).to_have_count(0)
            for index, label in ((1, 'missing'), (2, 'error')):
                thumbnail = items.nth(index).locator('.ff-news-thumbnail')
                thumbnail.scroll_into_view_if_needed()
                expect(thumbnail.locator('img')).to_have_count(0)
                expect(thumbnail.locator('svg.lucide-newspaper')).to_be_visible()
                expect(thumbnail).to_have_attribute('aria-hidden', 'true')
                require(not thumbnail.inner_text().strip(), label + ' fallback has promotional/synthetic text')
            require(mocked_image_errors, 'Broken fixture did not exercise image-error path')
            require(not any(urlparse(entry['url']).path == BROKEN_NEWS_PATH for entry in forwarded),
                    'Broken image was forwarded to a file reader')
            return {'successImage': PHOTO_PATH, 'missingNullIcon': True, 'imageErrorIcon': True,
                    'neutralNewspaperFallback': True, 'brokenFixtureMocked404': True,
                    'externalNewsLinksNotClicked': True, 'screenshot': shot('news-success-missing-error-white-1536')}

        def home_layout_measure():
            field = inline_field()
            field.focus()
            # Real keyboard navigation ensures :focus-visible, independent of
            # whichever pointer action preceded this theme/viewport measurement.
            page.keyboard.press('Tab')
            page.keyboard.press('Shift+Tab')
            data = field.evaluate('''el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el),p=getComputedStyle(el,'::placeholder');
              const rail=document.querySelector('.ff-home-news-column'),rr=rail.getBoundingClientRect();
              return {viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,
                field:{x:r.x,y:r.y,width:r.width,height:r.height,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,
                  opacity:s.opacity,visibility:s.visibility,color:s.color,background:s.backgroundColor,border:parseFloat(s.borderTopWidth),
                  placeholder:p.color,placeholderOpacity:p.opacity,fontSize:parseFloat(s.fontSize),
                  outlineWidth:parseFloat(s.outlineWidth),outlineStyle:s.outlineStyle},
                rail:{display:getComputedStyle(rail).display,x:rr.x,width:rr.width,height:rr.height}};}''')
            f = data['field']
            require(data['documentWidth'] <= data['viewport'] + 1, 'Home causes horizontal page overflow')
            require(f['width'] >= 140 and f['height'] >= 80 and f['x'] >= -1 and f['x'] + f['width'] <= data['viewport'] + 1,
                    'Inline field clipped or too small')
            require(f['visibility'] == 'visible' and f['opacity'] == '1' and f['border'] >= 1 and f['fontSize'] >= 15,
                    'Inline field lacks visible themed treatment')
            require(f['scrollWidth'] <= f['clientWidth'] + 1, 'Inline draft has horizontal content overflow')
            text_contrast = contrast(color_rgb(f['color']), color_rgb(f['background']))
            placeholder_contrast = contrast(color_rgb(f['placeholder']), color_rgb(f['background']))
            require(text_contrast >= 4.5 and placeholder_contrast >= 4.5 and f['placeholderOpacity'] == '1',
                    'Inline text/placeholder insufficiently visible in theme')
            require(f['outlineWidth'] >= 2 and f['outlineStyle'] != 'none', 'Keyboard-focused field has no visible outline')
            rail = data['rail']
            if data['viewport'] >= 1280:
                require(rail['display'] != 'none' and 303 <= rail['width'] <= 369,
                        'Desktop news rail must measure 304–368px')
                require(rail['x'] >= 0 and rail['x'] + rail['width'] <= data['viewport'] + 1, 'News rail outside viewport')
            else:
                require(rail['display'] == 'none' and rail['width'] == 0, 'News rail must be hidden below 1280')
            data['textContrast'] = round(text_contrast, 3)
            data['placeholderContrast'] = round(placeholder_contrast, 3)
            return data

        def theme_width_fields():
            home(clear_draft=True)
            results = {}
            for theme in THEMES:
                budget()
                page.evaluate('theme=>localStorage.setItem("facingface-theme",theme)', theme)
                page.reload(wait_until='domcontentloaded')
                expect(inline_field()).to_have_value('')
                page.wait_for_function('theme=>document.documentElement.classList.contains("theme-"+theme)', arg=theme)
                results[theme] = {}
                for width in WIDTHS:
                    budget()
                    viewport(width)
                    data = home_layout_measure()
                    data['screenshot'] = shot(f'home-field-{theme}-{width}')
                    results[theme][width] = data
            return {'sixThemesFiveWidths': results, 'fullAccessibilityAudit': False}

        def story_rectangles():
            home(clear_draft=True)
            results = {}
            for width in WIDTHS:
                budget()
                viewport(width)
                strip = page.locator('#story-bar .ff-story-strip[data-story-variant="card"]')
                expect(strip).to_be_visible()
                thumbnails = strip.locator('.ff-story-thumbnail')
                # The own-story placeholder renders before stories.feed resolves.
                # Wait for sample media, not merely the already-visible strip.
                expect(thumbnails.nth(2)).to_be_visible()
                require(thumbnails.count() >= 3, 'Invented story thumbnails missing')
                boxes = thumbnails.evaluate_all('''els=>els.map(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);
                  return {width:r.width,height:r.height,borderRadius:parseFloat(s.borderRadius)};})''')
                for box in boxes:
                    require(box['width'] >= 100 and box['height'] >= 145 and 1.25 <= box['height']/box['width'] <= 1.65,
                            'Home story is not a portrait rectangle')
                    require(8 <= box['borderRadius'] < box['width']/3, 'Home story appears circular or square-cornered')
                dimensions = strip.evaluate('''el=>{const r=el.getBoundingClientRect();return {x:r.x,width:r.width,
                  scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,overflowX:getComputedStyle(el).overflowX,
                  pageWidth:document.documentElement.scrollWidth,viewport:innerWidth};}''')
                require(dimensions['pageWidth'] <= width + 1 and dimensions['x'] >= -1
                        and dimensions['x'] + dimensions['width'] <= width + 1, 'Story strip causes page overflow')
                require(dimensions['overflowX'] in ('auto', 'scroll'), 'Stories cannot scroll internally')
                results[width] = {'thumbnailBoxes': boxes, 'strip': dimensions, 'storyViewingNotTriggered': True}
            return results

        def network_audit():
            require(not forbidden, 'Forbidden mutation/native attempts: ' + str(forbidden))
            require(all(is_local_url(entry['url']) for entry in forwarded), 'Nonlocal request forwarded')
            require(all(entry['method'] in ('GET', 'HEAD') or
                        urlparse(entry['url']).path == '/api/trpc/users.updateProfile' for entry in forwarded), 'Other mutation forwarded')
            return {'exactFixtureCropMutations': allowed_updates, 'forbiddenAttempts': forbidden,
                    'blockedRequests': blocked, 'uploadAuthDeleteCallsForwarded': 0,
                    'presenceProfileViewWritesForwarded': 0, 'websocketsConnectedToServer': 0,
                    'originalImageReadsForwarded': 0, 'liveBackendConnected': False,
                    'mockedBrokenNews404': mocked_image_errors, 'publishCallsForwarded': 0}

        try:
            record('sample-harness-and-default-white', initial)
            for width in WIDTHS:
                record(f'masthead-{width}', lambda width=width: geometry_case(width))
            record('identity-six-member-themes', identity_readability)
            record('owner-and-other-controls', controls)
            record('blank-no-cover-controls', blank)
            record('editor-slider-presets-cancel', presets_cancel)
            record('editor-pointer-capture-drag-cancel', drag_cancel)
            record('editor-mobile-masthead-ratio', mobile_ratio)
            record('existing-cover-pending-locked', pending_locked)
            record('existing-cover-save17-reload-fields-intact', save17)
            record('new-file-picker-editor-cancel-no-upload', picker_cancel)
            record('view-lightbox-open-close', lightbox)
            record('profile-edit-cancel-retains-data', edit_cancel)
            record('home-exact-copy-and-retained-controls', home_copy_controls)
            record('home-inline-full-editor-cancel-continuity', draft_continuity_cancel)
            record('home-draft-autosave-reload', draft_reload)
            record('home-latest-for-you-tabs', tab_changes)
            record('news-thumbnail-success-missing-error', news_thumbnails)
            record('home-six-themes-five-widths-fields', theme_width_fields)
            record('home-rectangular-story-geometry', story_rectangles)
            record('network-no-other-mutations', network_audit)
        finally:
            state['hold'] = False
            for route in state['deferred']:
                route.abort()
            state['deferred'].clear()
            context.close()
            browser.close()
    return guard


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--list', action='store_true', help='List bounded cases; no browser/network')
    parser.add_argument('--self-check', action='store_true', help='Run pure offline mutation/origin guard contracts only')
    parser.add_argument('--evidence-label', help='Optional safe new subfolder label for a separately authorized recheck')
    parser.add_argument('cases', nargs='*', help='Exact named cases for bounded rerun; no old report merging')
    args = parser.parse_args()
    if args.evidence_label:
        if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,63}', args.evidence_label):
            parser.error('Evidence label must contain only 1–64 lowercase letters/digits/hyphens')
        OUT = OUT / args.evidence_label
        SHOTS = OUT / 'screenshots'
    unknown = sorted(set(args.cases) - set(CASES))
    if unknown:
        parser.error('Unknown cases: ' + ', '.join(unknown))
    selected = list(dict.fromkeys(args.cases)) if args.cases else list(CASES)
    if args.self_check:
        self_check()
        raise SystemExit(0)
    if args.list:
        print(json.dumps({'defaultCaseCount': len(CASES), 'cases': selected,
                          'report': str(OUT / 'browser-results.json'), 'screenshotDirectory': str(SHOTS),
                          'browserLaunched': False, 'networkRequests': 0, 'budgetSeconds': 300}, indent=2))
        raise SystemExit(0)
    if (OUT / 'browser-results.json').exists():
        parser.error('Preserving existing browser evidence: use a NEW --evidence-label only after additional parent GO')
    guard = None
    began = time.monotonic()

    def deadline(_signum, _frame):
        raise TimeoutError('Explicit five-minute browser suite budget exhausted')

    signal.signal(signal.SIGALRM, deadline)
    signal.alarm(300)
    try:
        guard = main(selected)
    except Exception as exc:
        errors.append('Suite preflight/setup/cleanup: ' + str(exc))
        print(errors[-1], file=sys.stderr, flush=True)
    finally:
        signal.alarm(0)
    missing = sorted(set(selected) - {check['case'] for check in checks})
    report = {'generatedAt': datetime.now(timezone.utc).isoformat(), 'baseUrl': BASE,
              'durationSeconds': round(time.monotonic() - began, 3), 'budgetSeconds': 300,
              'expectedCaseCount': len(selected), 'executedCaseCount': len(checks),
              'expectedCases': selected, 'missingCases': missing, 'checks': checks,
              'pageErrors': errors, 'fixtureGuard': guard, 'blockedRequests': blocked,
              'forbiddenRequests': forbidden, 'allowedFixtureCropMutations': allowed_updates,
              'forwardedRequests': forwarded, 'screenshots': sorted(set(screenshots)),
              'mockedBrokenNewsImageErrors': mocked_image_errors,
              'note': 'Fresh bounded Chromium/sample feed/profile QA only. No old evidence merged, live backend, auth submission, publishing, uploads, deployment, original reads or full-feature audit.'}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'browser-results.json').write_text(json.dumps(report, indent=2) + '\n')
    raise SystemExit(0 if not errors and not forbidden and not missing and checks and all(check['pass'] for check in checks) else 1)

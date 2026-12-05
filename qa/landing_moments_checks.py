#!/usr/bin/env python3
"""Latest two amendments only: selectable visitor palettes + large story previews.

AUTHORING DOES NOT RUN A BROWSER. Parent-run after implementation/fixtures ready:
    python3 qa/landing_moments_checks.py --list       # no browser/network
    python3 qa/landing_moments_checks.py              # 23 default cases
    python3 qa/landing_moments_checks.py visitor-select-reload-red
    python3 qa/landing_moments_checks.py --with-public-dialog  # 24 cases

Requires existing safe node qa/preview.mjs on http://127.0.0.1:3000,
Python Playwright and /usr/bin/chromium. This script never starts a server.
Preflight: /__preview__/status must say sampleOnly=true and
liveBackendConnected=false. landing.preview must return {posts:[...]}, 2..12
posts with {id,excerpt,image:{url,kind}|null,author:{name,avatar,isVerified},
createdAt}; an extra author.id is fine. stories.feed must return
{stories:[...],authors:{...},viewedIds:[...]}, three or more authors, local
photo/video media, and /__preview__/assets/story-preview-sample.mp4. The
fixture must leave sample member 101 without an active own story so that
Your Story opens creation (or expose a dedicated Create story button).

Only local GET/HEAD plus fixture POST /api/trpc/stories.view are permitted.
Routine dm.updatePresence heartbeats are mocked in the browser, never forwarded.
No login/signup/logout, uploads, reactions, creation submissions, native
APIs, real-account operations, original-upload/reference-file reads, or
production URL overrides. Video preview is inspected, never played.
The six screenshots and fresh JSON are written only when the parent RUNS:
qa/screenshots/landing-moments-2026-12-05/{moments,landing}-{white,red,darkblue}-1536.png
qa/results/landing-moments-2026-12-05/browser-results.json
Existing QA/evidence is not rerun, edited, merged or presented as fresh.
Chromium/sample evidence only; not a full feature or accessibility audit.
"""

import argparse
import json
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
BASE = 'http://127.0.0.1:3000'
OUT = ROOT / 'results' / 'landing-moments-2026-12-05'
SHOTS = ROOT / 'screenshots' / 'landing-moments-2026-12-05'
THEMES = {
    'white': ('White theme', '#ffffff'),
    'lightblue': ('Light Blue theme', '#f1f6fc'),
    'beige': ('Soft Beige theme', '#f3eee4'),
    'lightdark': ('Light Dark theme', '#172622'),
    'darkblue': ('Dark Blue theme', '#0b1424'),
    'red': ('Red theme', '#fff3f4'),
}
DEFAULT_CASES = [
    'sample-harness-guard',
    'visitor-default-blue-member-default-white',
    'visitor-white-overrides-unset-member-white',
    *['visitor-select-reload-' + theme for theme in THEMES],
    'visitor-contrast-all-six',
    'visitor-six-buttons-390', 'visitor-six-buttons-320',
    'visitor-email-draft-survives-six-choices',
    'public-preview-rolling-pause',
    'moments-desktop-white', 'moments-desktop-red', 'moments-desktop-darkblue',
    'moments-mobile-390', 'moments-mobile-320',
    'moments-theme-states-all-six',
    'moments-photo-keyboard-open-close',
    'moments-create-cancel-no-upload',
    'network-no-auth-or-upload-mutations',
]
OPTIONAL_CASE = 'public-card-sign-in-prompt'
checks, errors, blocked, forbidden, allowed_views, requests, screenshots = [], [], [], [], [], [], []


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def rgb(color):
    value = color.strip().lower()
    if re.fullmatch(r'#[0-9a-f]{3}', value):
        value = '#' + ''.join(c * 2 for c in value[1:])
    if re.fullmatch(r'#[0-9a-f]{6}', value):
        return tuple(int(value[i:i + 2], 16) for i in (1, 3, 5))
    match = re.fullmatch(r'rgba?\(([^)]+)\)', value)
    require(match is not None, 'Unsupported computed sRGB color: ' + value)
    parts = [x for x in re.split(r'[,\s/]+', match.group(1)) if x]
    require(len(parts) in (3, 4), 'Invalid computed color: ' + value)
    require(len(parts) == 3 or float(parts[3]) == 1, 'Opaque contrast required: ' + value)
    return tuple(float(x) for x in parts[:3])


def hex_color(value):
    return '#' + ''.join(f'{round(c):02x}' for c in rgb(value))


def contrast(foreground, background):
    def luminance(color):
        channels = [c / 255 for c in rgb(color)]
        return sum((c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4) * weight
                   for c, weight in zip(channels, [.2126, .7152, .0722]))
    low, high = sorted([luminance(foreground), luminance(background)])
    return (high + .05) / (low + .05)


def fetch_json(path, guest=False):
    headers = {'Cookie': 'ff_preview_guest=1'} if guest else {}
    with urlopen(Request(BASE + path, headers=headers), timeout=8) as response:
        require(urlparse(response.geturl()).netloc == '127.0.0.1:3000', 'Unsafe preflight redirect')
        return json.load(response)


def fixture_data(name, guest=False):
    result = fetch_json('/api/trpc/' + name, guest)
    require('error' not in result, 'Fixture procedure failed: ' + name)
    return result['result']['data']['json']


def preflight():
    status = fetch_json('/__preview__/status')
    require(status.get('sampleOnly') is True, 'Refusing non-sample preview')
    require(status.get('liveBackendConnected') is False, 'Refusing a connected backend')
    landing = fixture_data('landing.preview', guest=True)
    require(isinstance(landing, dict) and isinstance(landing.get('posts'), list),
            'Parent must add supported landing.preview {posts:[...]} fixture, not []')
    require(2 <= len(landing['posts']) <= 12, 'Need 2..12 public sample posts for bounded rolling QA')
    for post in landing['posts']:
        require(all(key in post for key in ('id', 'excerpt', 'image', 'author', 'createdAt')),
                'Invalid LandingPreviewPost fixture fields')
        require(all(key in post['author'] for key in ('name', 'avatar', 'isVerified')),
                'Invalid public author fixture fields')
        if post['image']:
            require(post['image'].get('kind') in ('photo', 'video-poster'), 'Invalid public image kind')
            require(post['image'].get('url', '').startswith('/__preview__/assets/'),
                    'Public sample image must be a local QA asset')
    stories = fixture_data('stories.feed')
    require(isinstance(stories, dict) and isinstance(stories.get('stories'), list), 'Invalid stories.feed')
    require(isinstance(stories.get('authors'), dict) and isinstance(stories.get('viewedIds'), list),
            'stories.feed needs authors map and viewedIds array')
    require(len(set(story['authorId'] for story in stories['stories'])) >= 3,
            'Need at least three sample story authors for strip QA')
    for story in stories['stories']:
        require(story.get('mediaType') in ('photo', 'video'), 'Invalid story mediaType')
        require(story.get('mediaUrl', '').startswith('/__preview__/assets/'),
                'Story sample media must be a local QA asset')
    require(any(story['mediaType'] == 'photo' for story in stories['stories']), 'Need sample photo story')
    require(any(story['mediaType'] == 'video' and
                urlparse(story['mediaUrl']).path == '/__preview__/assets/story-preview-sample.mp4'
                for story in stories['stories']), 'Need local story-preview-sample.mp4 video story')
    require((ROOT / 'assets' / 'story-preview-sample.mp4').is_file(), 'Parent must add local MP4 fixture')
    return {'status': status, 'publicPostCount': len(landing['posts']),
            'storyCount': len(stories['stories']), 'storyAuthorCount': len(set(s['authorId'] for s in stories['stories'])),
            'fixtureViewMutationPolicy': 'local stories.view only, sampleOnly=true / liveBackendConnected=false'}


def main(args, expected_cases):
    # All fixture/network safety checks occur BEFORE importing/launching Playwright.
    guard = preflight()
    from playwright.sync_api import expect, sync_playwright
    started = time.monotonic()

    def record(name, action):
        if name not in expected_cases:
            return
        began = time.monotonic()
        try:
            require(began - started < 300, 'Five-minute suite budget exhausted')
            details = action()
            checks.append({'case': name, 'pass': True, 'details': details,
                           'durationSeconds': round(time.monotonic() - began, 3)})
        except Exception as exc:
            checks.append({'case': name, 'pass': False, 'details': str(exc)[:4000],
                           'durationSeconds': round(time.monotonic() - began, 3)})
        print(name, 'PASS' if checks[-1]['pass'] else 'FAIL', flush=True)

    record('sample-harness-guard', lambda: guard)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
        context = browser.new_context(viewport={'width': 1536, 'height': 1050},
                                      device_scale_factor=1, service_workers='block')

        def safe_route(route):
            request = route.request
            parsed = urlparse(request.url)
            entry = {'url': request.url, 'method': request.method}
            if parsed.scheme in ('http', 'https') and parsed.netloc != '127.0.0.1:3000':
                blocked.append({**entry, 'reason': 'external request blocked'})
                route.abort()
                return
            if parsed.scheme not in ('http', 'https', 'data', 'blob'):
                forbidden.append({**entry, 'reason': 'unexpected URL scheme'})
                route.abort()
                return
            if re.match(r'^/(?:uploads|attached_assets|manus-storage)(?:/|$)', parsed.path):
                forbidden.append({**entry, 'reason': 'original uploads/reference routes forbidden'})
                route.abort()
                return
            procedures = parsed.path.removeprefix('/api/trpc/').split(',') if parsed.path.startswith('/api/trpc/') else []
            if any(name.startswith('auth.') and name != 'auth.me' for name in procedures):
                forbidden.append({**entry, 'reason': 'authentication action forbidden'})
                route.abort()
                return
            if request.method == 'POST' and procedures == ['dm.updatePresence']:
                blocked.append({**entry, 'reason': 'ambient presence mocked in browser; no server write'})
                data = {'result': {'data': {'json': {'success': True}}}}
                route.fulfill(status=200, content_type='application/json',
                              body=json.dumps([data] if 'batch=1' in parsed.query else data))
                return
            if request.method not in ('GET', 'HEAD'):
                if (request.method == 'POST' and parsed.path == '/api/trpc/stories.view'
                        and guard['status']['sampleOnly'] is True
                        and guard['status']['liveBackendConnected'] is False):
                    allowed_views.append(entry)
                else:
                    forbidden.append({**entry, 'reason': 'non-view mutation blocked'})
                    route.abort()
                    return
            requests.append(entry)
            route.continue_()

        context.route('**/*', safe_route)
        # Mock every websocket without connect_to_server: no live socket forwarding.
        # Calling synchronous close inside this callback deadlocks this runtime.
        if hasattr(context, 'route_web_socket'):
            context.route_web_socket('**/*', lambda socket: None)
        page = context.new_page()
        page.set_default_timeout(8000)
        page.set_default_navigation_timeout(20000)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('dialog', lambda dialog: dialog.dismiss())

        def go(path):
            page.goto(BASE + path, wait_until='domcontentloaded')

        def viewport(width):
            page.set_viewport_size({'width': width, 'height': 1050 if width >= 640 else 950})

        def wait_root(theme, member):
            page.wait_for_function('''({theme,member}) => {
              const root=document.documentElement;
              const active=[...root.classList].filter(c=>c.startsWith('theme-'));
              return active.length===1 && active[0]==='theme-'+theme &&
                (member ? root.dataset.ffExperience==='member' : !root.dataset.ffExperience);
            }''', arg={'theme': theme, 'member': member})

        def visitor(theme=None, clear=False):
            go('/__preview__/visitor')
            expect(page.locator('#landing-auth')).to_be_visible()
            if clear or theme is not None:
                page.evaluate('''({clear,theme}) => {
                  if(clear) localStorage.removeItem('facingface-theme');
                  else localStorage.setItem('facingface-theme',theme);
                }''', {'clear': clear, 'theme': theme})
                page.reload(wait_until='domcontentloaded')
            effective = theme if theme is not None and not clear else 'lightblue'
            expect(page.locator('[data-landing-theme]')).to_have_attribute('data-landing-theme', effective)
            wait_root(theme if theme is not None and not clear else 'white', False)
            expect(page.get_by_role('group', name='Theme', exact=True)).to_be_visible()
            return effective

        def choose(theme):
            button = page.get_by_role('group', name='Theme', exact=True).get_by_role('button', name=THEMES[theme][0], exact=True)
            button.scroll_into_view_if_needed()
            button.click()
            expect(page.locator('[data-landing-theme]')).to_have_attribute('data-landing-theme', theme)
            expect(button).to_have_attribute('aria-pressed', 'true')
            expect(page.get_by_role('group', name='Theme', exact=True).locator('[aria-pressed="true"]')).to_have_count(1)
            wait_root(theme, False)
            require(page.evaluate('localStorage.getItem("facingface-theme")') == theme, 'Selection did not persist')

        def member(theme=None, clear=False):
            go('/__preview__/member')
            expect(page.locator('.post-card').first).to_be_visible()
            if clear or theme is not None:
                page.evaluate('''({clear,theme}) => {
                  if(clear) localStorage.removeItem('facingface-theme');
                  else localStorage.setItem('facingface-theme',theme);
                }''', {'clear': clear, 'theme': theme})
                page.reload(wait_until='domcontentloaded')
            wait_root('white' if clear else theme or page.evaluate('localStorage.getItem("facingface-theme")') or 'white', True)
            expect(page.locator('#story-bar .ff-story-strip[data-story-variant="card"]')).to_be_visible()

        def root_scope():
            return page.evaluate('''() => ({member:document.documentElement.dataset.ffExperience??null,
              otherScope:document.documentElement.dataset.ffScope??null,
              themes:[...document.documentElement.classList].filter(c=>c.startsWith('theme-')),
              saved:localStorage.getItem('facingface-theme')})''')

        def landing_colors():
            page.get_by_test_id('landing-preview-viewport').scroll_into_view_if_needed()
            expect(page.locator('button[aria-label^="Sign in to view post by "]').first).to_be_visible()
            return page.locator('[data-landing-theme]').evaluate('''root => {
              const style=getComputedStyle(root), colors={};
              for(const name of ['bg','card','field','text','muted','accent','glow']) {
                const probe=document.createElement('span'); probe.style.color='var(--l-'+name+')';
                root.append(probe); colors[name]=getComputedStyle(probe).color; probe.remove();
              }
              const card=root.querySelector('button[aria-label^="Sign in to view post by "]');
              const field=root.querySelector('input[type="email"]');
              return {theme:root.dataset.landingTheme, colors, background:style.backgroundColor,
                image:style.backgroundImage, color:style.color, cardBackground:getComputedStyle(card).backgroundColor,
                fieldBackground:getComputedStyle(field).backgroundColor,
                documentWidth:document.documentElement.scrollWidth, bodyWidth:document.body.scrollWidth,
                viewport:innerWidth, member:document.documentElement.dataset.ffExperience??null,
                otherScope:document.documentElement.dataset.ffScope??null};
            }''')

        def assert_landing(theme):
            data = landing_colors()
            require(data['theme'] == theme, 'Incorrect effective visitor metadata')
            require(hex_color(data['background']) == THEMES[theme][1], 'Actual landing canvas is locked/wrong: ' + str(data))
            require(hex_color(data['colors']['bg']) == THEMES[theme][1], 'Landing canvas token differs')
            require(hex_color(data['cardBackground']) == hex_color(data['colors']['card']), 'Actual preview card differs from palette')
            require(hex_color(data['fieldBackground']) == hex_color(data['colors']['field']), 'Auth field differs from palette')
            require(data['member'] is None and data['otherScope'] != 'member', 'Member scope leaked into guest')
            require(page.locator('.ff-community-header').count() == 0, 'Member header leaked into guest')
            if theme == 'white':
                glow = data['colors']['glow'].replace(' ', '')
                require(glow in ('rgba(0,0,0,0)', 'transparent'), 'White retains nontransparent/blue glow')
                require('#deebf9' not in data['image'].lower() and '222, 235, 249' not in data['image'], 'Blue radial glow remains')
            return data

        def shot(name):
            SHOTS.mkdir(parents=True, exist_ok=True)
            path = SHOTS / (name + '-1536.png')
            page.screenshot(path=str(path), full_page=False)
            screenshots.append(str(path))
            return str(path)

        def initial_default():
            viewport(1536)
            visitor(clear=True)
            before = assert_landing('lightblue')
            expect(page.get_by_role('button', name='Light Blue theme', exact=True)).to_have_attribute('aria-pressed', 'true')
            require(root_scope()['saved'] is None, 'Default visitor blue was accidentally persisted')
            member(clear=True)
            require(root_scope()['themes'] == ['theme-white'] and root_scope()['saved'] is None, 'Member default changed from White')
            return {'visitor': before, 'member': root_scope()}

        def explicit_white():
            viewport(1536)
            visitor(clear=True)
            before = assert_landing('lightblue')
            require(root_scope()['themes'] == ['theme-white'], 'Test must begin with member mode already White')
            choose('white')
            after = assert_landing('white')
            require(before['background'] != after['background'], 'White click has no visible canvas change')
            return {'before': before, 'after': after, 'sameUnderlyingMemberMode': 'white'}

        def select_reload(theme):
            viewport(1536)
            visitor(clear=True)
            choose(theme)
            before = assert_landing(theme)
            page.reload(wait_until='domcontentloaded')
            expect(page.locator('[data-landing-theme]')).to_have_attribute('data-landing-theme', theme)
            expect(page.get_by_role('button', name=THEMES[theme][0], exact=True)).to_have_attribute('aria-pressed', 'true')
            after = assert_landing(theme)
            if theme in ('white', 'red', 'darkblue'):
                page.evaluate('window.scrollTo(0,0)')
                after['screenshot'] = shot('landing-' + theme)
            member()
            wait_root(theme, True)
            require(root_scope()['saved'] == theme, 'Returning to sample member lost the chosen mode')
            return {'beforeReload': before, 'afterReload': after, 'member': root_scope(), 'authSubmitted': False}

        def all_contrast():
            viewport(1536)
            visitor(clear=True)
            results = {}
            for theme in THEMES:
                choose(theme)
                data = assert_landing(theme)
                ratios = {fg + '/' + bg: round(contrast(data['colors'][fg], data['colors'][bg]), 4)
                          for fg in ('text', 'muted', 'accent') for bg in ('bg', 'card')}
                require(min(ratios.values()) >= 4.5, f'{theme}: normal-text contrast <4.5:1: {ratios}')
                results[theme] = {'computed': data, 'ratios': ratios}
            require(len(set(hex_color(value['computed']['background']) for value in results.values())) == 6,
                    'Six palette canvases are not distinct')
            return {'palettes': results, 'normalTextThreshold': 4.5, 'computedPairCount': 36}

        def mobile_buttons(width):
            viewport(width)
            visitor(clear=True)
            group = page.get_by_role('group', name='Theme', exact=True)
            expect(group.get_by_role('button')).to_have_count(6)
            choices = []
            for theme in THEMES:
                button = group.get_by_role('button', name=THEMES[theme][0], exact=True)
                button.scroll_into_view_if_needed()
                expect(button).to_be_visible()
                box = button.bounding_box()
                require(box and box['x'] >= -1 and box['x'] + box['width'] <= width + 1,
                        'Theme button clipped/outside viewport: ' + str(box))
                button.click()
                expect(button).to_have_attribute('aria-pressed', 'true')
                data = assert_landing(theme)
                require(data['documentWidth'] <= width + 1 and data['bodyWidth'] <= width + 1,
                        'Landing root horizontal overflow: ' + str(data))
                choices.append({'theme': theme, 'box': box, 'canvas': data['background']})
            return {'width': width, 'reachableAndClicked': choices}

        def draft_survives():
            viewport(1536)
            visitor(clear=True)
            field = page.get_by_role('textbox', name='Email address', exact=True)
            field.fill('sample@example.invalid')
            for theme in THEMES:
                choose(theme)
                expect(field).to_have_value('sample@example.invalid')
                expect(page.locator('#landing-auth input[type="password"]')).to_have_value('')
            return {'draft': 'sample@example.invalid', 'sixPaletteChanges': True,
                    'passwordFilled': False, 'formSubmitted': False, 'reloadDraftPersistenceClaimed': False}

        def public_motion():
            viewport(1536)
            visitor(clear=True)
            track = page.get_by_test_id('landing-preview-track')
            page.get_by_test_id('landing-preview-viewport').scroll_into_view_if_needed()
            page.mouse.move(1, 1)
            expect(track).to_have_attribute('data-rolling', 'true')
            expect(track).to_have_attribute('data-paused', 'false')
            first = track.evaluate('el=>getComputedStyle(el).transform')
            page.wait_for_timeout(350)
            second = track.evaluate('el=>getComputedStyle(el).transform')
            require(first != second, 'Existing public preview is not visibly rolling')
            page.get_by_role('button', name='Pause public previews', exact=True).click()
            expect(track).to_have_attribute('data-paused', 'true')
            paused = track.evaluate('el=>getComputedStyle(el).animationPlayState')
            require(paused == 'paused', 'Existing Pause no longer pauses CSS animation')
            page.get_by_role('button', name='Resume public previews', exact=True).click()
            page.mouse.move(1, 1)
            expect(track).to_have_attribute('data-paused', 'false')
            return {'firstTransform': first, 'secondTransform': second, 'pauseState': paused, 'resumed': True}

        def geometry():
            strip = page.locator('#story-bar .ff-story-strip[data-story-variant="card"]')
            thumbnails = strip.locator('.ff-story-thumbnail')
            require(thumbnails.count() >= 4, 'Need Your Story plus three author tiles')
            data = thumbnails.evaluate_all('''els=>els.map(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);
              return {width:r.width,height:r.height,radius:s.borderRadius,objectFit:el.querySelector('img,video')?
                getComputedStyle(el.querySelector('img,video')).objectFit:null};})''')
            width = page.viewport_size['width']
            minimum = (112, 156) if width < 640 else (128, 176)
            for box in data:
                require(box['width'] >= minimum[0] - 1 and box['height'] >= minimum[1] - 1,
                        f'Little moments still too small (minimum {minimum}): {box}')
                require(box['height'] > box['width'] * 1.2, 'Little moments is circular/square instead of rectangular')
                require('%' not in box['radius'] and float(box['radius'].split('px')[0]) < box['width'] / 3,
                        'Thumbnail radius still produces a circle: ' + str(box))
            dimensions = page.evaluate('''()=>({viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,
              bodyWidth:document.body.scrollWidth})''')
            require(dimensions['documentWidth'] <= width + 1 and dimensions['bodyWidth'] <= width + 1,
                    'Story cards create document overflow: ' + str(dimensions))
            return {'thumbnailBoxes': data, 'minimum': minimum, **dimensions}

        def video_preview():
            page.locator('#story-bar').scroll_into_view_if_needed()
            page.locator('#story-bar').get_by_role('button', name='View video story by Suman Rai', exact=True).scroll_into_view_if_needed()
            video = page.locator('#story-bar .ff-story-video-preview').first
            expect(video).to_be_attached()
            video.scroll_into_view_if_needed()
            page.wait_for_function('''()=>{const v=document.querySelector('#story-bar .ff-story-video-preview');
              return v&&v.dataset.ready==='true'&&v.readyState>=2&&v.videoWidth>0&&v.videoHeight>0&&v.paused&&!v.error;}''')
            expect(video).to_be_visible()
            data = video.evaluate('''v=>({tag:v.tagName,src:v.currentSrc,autoplay:v.autoplay,
              autoplayAttribute:v.hasAttribute('autoplay'),muted:v.muted,defaultMuted:v.defaultMuted,
              playsInline:v.playsInline,playsInlineAttribute:v.hasAttribute('playsinline'),preload:v.preload,
              readyState:v.readyState,videoWidth:v.videoWidth,videoHeight:v.videoHeight,paused:v.paused,
              currentTime:v.currentTime,opacity:getComputedStyle(v).opacity,visibility:getComputedStyle(v).visibility})''')
            require(urlparse(data['src']).path == '/__preview__/assets/story-preview-sample.mp4', 'Unexpected/nonlocal video source')
            require(not data['autoplay'] and not data['autoplayAttribute'] and data['paused'], 'Story preview autoplays')
            # React may set muted as a DOM property without a defaultMuted attribute.
            require(data['muted'], 'Preview video is not muted')
            require(data['playsInline'] and data['playsInlineAttribute'] and data['preload'] == 'metadata', 'Inline metadata contract lost')
            require(float(data['opacity']) > 0 and data['visibility'] == 'visible', 'Decoded first frame is hidden')
            indicator = video.locator('xpath=ancestor::*[contains(concat(" ",normalize-space(@class)," ")," ff-story-thumbnail ")]').locator('.ff-story-video-indicator')
            expect(indicator).to_be_visible()
            before = data['currentTime']
            page.wait_for_timeout(250)
            require(abs(video.evaluate('v=>v.currentTime') - before) < .02, 'Thumbnail video time advances without interaction')
            return {**data, 'firstFrameReady': True, 'timeStableWithoutPlayback': True}

        def desktop_moments(theme):
            viewport(1536)
            member(theme)
            data = {'geometry': geometry(), 'video': video_preview()}
            page.locator('#story-bar').scroll_into_view_if_needed()
            page.locator('#story-bar .ff-story-strip').evaluate('el=>el.scrollLeft=0')
            data['screenshot'] = shot('moments-' + theme)
            return data

        def mobile_moments(width):
            viewport(width)
            member('red')
            data = {'geometry': geometry(), 'video': video_preview()}
            strip = page.locator('#story-bar .ff-story-strip[data-story-variant="card"]')
            strip.scroll_into_view_if_needed()
            strip.evaluate('el=>{el.style.scrollBehavior="auto";el.scrollLeft=el.scrollWidth}')
            page.wait_for_timeout(100)
            scroll = strip.evaluate('''el=>{const r=el.getBoundingClientRect(),last=el.querySelector('.ff-story-tile:last-child').getBoundingClientRect();
              return {left:el.scrollLeft,client:el.clientWidth,total:el.scrollWidth,stripLeft:r.left,stripRight:r.right,
                lastLeft:last.left,lastRight:last.right,documentWidth:document.documentElement.scrollWidth};}''')
            require(scroll['total'] > scroll['client'] and scroll['left'] > 0, 'Small viewport strip does not scroll')
            require(scroll['lastLeft'] >= scroll['stripLeft'] - 1 and scroll['lastRight'] <= scroll['stripRight'] + 1,
                    'Last story tile unreachable through strip scroll: ' + str(scroll))
            require(scroll['documentWidth'] <= width + 1, 'Strip scroll causes document overflow')
            return {**data, 'scrollToLast': scroll}

        def moment_states():
            viewport(1536)
            data = {}
            for theme in THEMES:
                member(theme)
                strip = page.locator('#story-bar .ff-story-strip[data-story-variant="card"]')
                tiles = strip.locator('button.ff-story-tile')
                require(tiles.count() >= 4, 'Story buttons lost across palette changes')
                rows = tiles.evaluate_all('''els=>els.map(el=>({label:el.getAttribute('aria-label')||el.innerText.trim(),
                  viewed:el.dataset.viewed??null,color:getComputedStyle(el).color,
                  labelColor:el.querySelector('.ff-story-label')?getComputedStyle(el.querySelector('.ff-story-label')).color:null}))''')
                require(all(row['label'] for row in rows), 'Story button accessible name missing')
                require(all(row['viewed'] in ('true', 'false') for row in rows[1:]), 'Story viewed/unviewed status missing')
                video = video_preview()
                data[theme] = {'tiles': rows, 'video': video, 'geometry': geometry()}
            return {'sixMemberThemes': data, 'chatOrFullFeatureAudit': False}

        def photo_keyboard():
            viewport(1536)
            member('white')
            strip = page.locator('#story-bar .ff-story-strip[data-story-variant="card"]')
            tile = strip.get_by_role('button', name='View story by Maya Gurung', exact=True)
            expect(tile.locator('.ff-story-thumbnail img').first).to_be_attached()
            tile.scroll_into_view_if_needed()
            tile.focus()
            tile.press('Enter')
            expect(page.locator('img[alt="Story"]')).to_be_visible()
            close = page.get_by_role('button', name='Close story', exact=True)
            expect(close).to_be_visible()
            page.keyboard.press('Escape')
            escaped = page.locator('img[alt="Story"]').count() == 0
            if not escaped:
                close.click()
            expect(page.locator('img[alt="Story"]')).to_have_count(0)
            return {'keyboardEnterOpensPhoto': True, 'escapeClosed': escaped,
                    'closeButtonFallbackUsed': not escaped, 'onlyPermittedMutation': 'sample stories.view'}

        def create_cancel():
            viewport(1536)
            member('white')
            strip = page.locator('#story-bar .ff-story-strip[data-story-variant="card"]')
            dedicated = strip.get_by_role('button', name=re.compile(r'^Create (?:a |your )?story$', re.I))
            button = dedicated.first if dedicated.count() else strip.locator('button.ff-story-tile').first
            button.click()
            dialog = page.get_by_role('dialog')
            expect(dialog).to_be_visible()
            expect(dialog.get_by_role('button', name='Post Story', exact=True)).to_be_disabled()
            require(dialog.locator('input[type="file"]').evaluate('el=>el.files.length') == 0, 'Unexpected selected upload')
            dialog.get_by_role('button', name='Cancel', exact=True).click()
            expect(dialog).to_have_count(0)
            return {'opened': True, 'cancelled': True, 'filesSelected': 0, 'submitted': False}

        def public_dialog():
            viewport(1536)
            visitor('red')
            page.get_by_test_id('landing-preview-viewport').scroll_into_view_if_needed()
            page.get_by_role('button', name='Pause public previews', exact=True).click()
            expect(page.get_by_test_id('landing-preview-track')).to_have_attribute('data-paused', 'true')
            card = page.locator('button[aria-label^="Sign in to view post by "]').first
            card.scroll_into_view_if_needed()
            card.click()
            dialog = page.get_by_role('dialog', name='Join the conversation', exact=True)
            expect(dialog).to_be_visible()
            page.keyboard.press('Escape')
            expect(dialog).to_have_count(0)
            return {'samplePublicCardOpenedSignInPrompt': True, 'authSubmitted': False}

        def network_audit():
            require(not forbidden, 'Forbidden network attempts: ' + str(forbidden))
            require(all(urlparse(request['url']).netloc == '127.0.0.1:3000' for request in allowed_views),
                    'Nonlocal view mutation')
            return {'allowedStoryViewMutations': allowed_views, 'forbiddenAttempts': forbidden,
                    'blockedExternalRequests': blocked, 'authLoginSignupCalls': 0,
                    'uploadOrCreationCalls': 0, 'liveBackendConnected': False}

        try:
            record('visitor-default-blue-member-default-white', initial_default)
            record('visitor-white-overrides-unset-member-white', explicit_white)
            for theme in THEMES:
                record('visitor-select-reload-' + theme, lambda theme=theme: select_reload(theme))
            record('visitor-contrast-all-six', all_contrast)
            for width in (390, 320):
                record(f'visitor-six-buttons-{width}', lambda width=width: mobile_buttons(width))
            record('visitor-email-draft-survives-six-choices', draft_survives)
            record('public-preview-rolling-pause', public_motion)
            for theme in ('white', 'red', 'darkblue'):
                record('moments-desktop-' + theme, lambda theme=theme: desktop_moments(theme))
            for width in (390, 320):
                record(f'moments-mobile-{width}', lambda width=width: mobile_moments(width))
            record('moments-theme-states-all-six', moment_states)
            record('moments-photo-keyboard-open-close', photo_keyboard)
            record('moments-create-cancel-no-upload', create_cancel)
            record(OPTIONAL_CASE, public_dialog)
            record('network-no-auth-or-upload-mutations', network_audit)
        finally:
            try:
                # Fixture-only GET, not an authentication call or live account change.
                go('/__preview__/member')
            finally:
                context.close()
                browser.close()
    return guard


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--list', action='store_true', help='List cases and paths without browser or network')
    parser.add_argument('--with-public-dialog', action='store_true', help='Include optional public-card sign-in dialog case')
    parser.add_argument('cases', nargs='*', help='Exact named cases for bounded rerun (no historical report merging)')
    args = parser.parse_args()
    possible = DEFAULT_CASES + [OPTIONAL_CASE]
    unknown = sorted(set(args.cases) - set(possible))
    if unknown:
        parser.error('Unknown cases: ' + ', '.join(unknown))
    expected_cases = list(dict.fromkeys(args.cases)) if args.cases else DEFAULT_CASES + ([OPTIONAL_CASE] if args.with_public_dialog else [])
    if args.list:
        print(json.dumps({'defaultCaseCount': len(DEFAULT_CASES), 'withOptionalCaseCount': len(possible),
                          'cases': expected_cases, 'report': str(OUT / 'browser-results.json'),
                          'screenshotDirectory': str(SHOTS), 'browserLaunched': False}, indent=2))
        raise SystemExit(0)
    guard = None
    try:
        guard = main(args, expected_cases)
    except Exception as exc:
        errors.append('Suite preflight/setup/cleanup: ' + str(exc))
        print(errors[-1], file=sys.stderr, flush=True)
    if forbidden:
        errors.append('Safety guard blocked forbidden network actions; see forbiddenRequests')
    missing = sorted(set(expected_cases) - {check['case'] for check in checks})
    report = {'generatedAt': datetime.now(timezone.utc).isoformat(), 'baseUrl': BASE,
              'expectedCaseCount': len(expected_cases), 'executedCaseCount': len(checks),
              'expectedCases': expected_cases, 'missingCases': missing, 'checks': checks,
              'pageErrors': errors, 'fixtureGuard': guard, 'blockedRequests': blocked,
              'forbiddenRequests': forbidden, 'allowedFixtureViewMutations': allowed_views,
              'screenshots': sorted(set(screenshots)), 'selectedCases': args.cases,
              'note': 'Fresh bounded latest-two-defect sample QA only. No historical evidence merged, live backend, auth submission, uploads, production writes, original reference reads, or full feature audit.'}
    OUT.mkdir(parents=True, exist_ok=True)
    report_path = OUT / 'browser-results.json'
    report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n')
    print(json.dumps({'passed': sum(check['pass'] for check in checks),
                      'failed': [check['case'] for check in checks if not check['pass']],
                      'missingCases': missing, 'pageErrors': errors, 'report': str(report_path)}, indent=2), flush=True)
    if errors or missing or any(not check['pass'] for check in checks) or not checks:
        raise SystemExit(1)

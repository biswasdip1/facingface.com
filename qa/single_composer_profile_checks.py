#!/usr/bin/env python3
"""Isolated, bounded single-composer/profile QA; never starts a server.

Authorized commands (an additional browser invocation needs a NEW parent GO):
  python3 -B qa/single_composer_profile_checks.py --self-check
  timeout --signal=TERM --kill-after=10s 220s python3 -B qa/single_composer_profile_checks.py --run
  # Targeted recheck ONLY after separate GO; initial evidence is never overwritten:
  timeout --signal=TERM --kill-after=10s 220s python3 -B qa/single_composer_profile_checks.py --run CASE --evidence-label LABEL

Requires the existing sample-only http://127.0.0.1:3000 node qa/preview.mjs.
Imports ONLY pure guards and preflight from feed_profile_refinement_checks.py;
never calls its main, reads its reports, or writes older QA/evidence. Bytecode
writing is disabled BEFORE that import. No production, Git, deploy, ZIP, original
images, userimages or fixture files are changed. Browser navigation 20s, locators
8s, internal suite 180s, external shell 220s. New screenshots are unannotated.

All forwarded requests are exact loopback GET/HEAD with approved read queries.
Ambient presence/profile-view POSTs are fulfilled IN BROWSER only. ALL other
mutations, even coverCropY, auth actions, file pickers, uploads, /upload,
attachments, original/nonfixture images, media, fonts, external requests and
websocket connections are forbidden. Only the existing exact licensed local
Jean-Marie Hullot CC BY 2.0 lake JPG can be read. No publishing occurs.
"""

import argparse
import hashlib
import json
import re
import signal
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlparse

sys.dont_write_bytecode = True
from feed_profile_refinement_checks import (  # noqa: E402
    BASE, PROJECT, PHOTO_PATH, PHOTO_FILE, THEMES, READ_PROCEDURES,
    MOCKED_AMBIENT, BROKEN_NEWS_PATH, require, normalized_path,
    is_local_url, is_original_path, is_vite_dependency_script,
    preflight, profile_record, fixture, source_guard, color_rgb, contrast,
)

OUT = PROJECT / 'qa/results/single-composer-profile-2026-12-05'
BASELINE = '7ce48a6cdd878b248ffc3e4f10f06146b8df0964'
WIDTHS = (1536, 390, 320)
CASES = (
    'offline-safety-and-source-preservation',
    'sample-preflight-and-default-white',
    'profile-six-themes-three-widths',
    'profile-owner-other-blank-tools-cancel',
    'plus-only-closed-card',
    'draft-autosave-single-editor-keep-editing',
    'full-editor-existing-tools',
    'composer-six-themes-three-widths-focus',
    'network-no-mutations',
)
RETURN_MARKER = b'  return (\n    <>\n      {/* Community invitation; every creation tool keeps its existing handler. */}'
MODAL_MARKER = b'      {/* \xe2\x94\x80\xe2\x94\x80 Full post modal \xe2\x94\x80\xe2\x94\x80 */}'


def git_bytes(path):
    return subprocess.run(['git', 'show', BASELINE + ':' + path], cwd=PROJECT,
                          capture_output=True, check=True, timeout=8).stdout


def css_rules(text, context=()):
    """Parse balanced stylesheet blocks; retain exact bodies, including whitespace."""
    results = []
    cursor = 0
    while cursor < len(text):
        start = text.find('{', cursor)
        if start < 0:
            require(not re.sub(r'/\*.*?\*/', '', text[cursor:], flags=re.S).strip(), 'Unparsed CSS tail')
            break
        header = re.sub(r'/\*.*?\*/', '', text[cursor:start], flags=re.S).strip()
        depth, end = 1, start + 1
        while end < len(text) and depth:
            depth += (text[end] == '{') - (text[end] == '}')
            end += 1
        require(depth == 0, 'Unbalanced CSS block')
        body = text[start + 1:end - 1]
        if header.startswith('@'):
            results.extend(css_rules(body, context + (header,)))
        else:
            results.append((context, header, body))
        cursor = end
    return results


def source_contracts():
    old, now = git_bytes('client/src/components/CreatePost.tsx'), (PROJECT / 'client/src/components/CreatePost.tsx').read_bytes()
    require(old.count(RETURN_MARKER) == now.count(RETURN_MARKER) == 1, 'Collapsed return boundary absent/duplicated')
    require(old.count(MODAL_MARKER) == now.count(MODAL_MARKER) == 1, 'Full modal boundary absent/duplicated')
    require(old[:old.index(RETURN_MARKER)] == now[:now.index(RETURN_MARKER)], 'CreatePost handlers/state/prefix changed')
    require(old[old.index(MODAL_MARKER):] == now[now.index(MODAL_MARKER):], 'Full modal/discard/tool suffix changed')
    collapsed = now[now.index(RETURN_MARKER):now.index(MODAL_MARKER)].decode()
    require('<div hidden={modalOpen} className="ff-community-composer' in collapsed, 'Collapsed wrapper not hidden by modalOpen')
    require('Type here, then continue to post.' not in collapsed, 'Old helper remains in collapsed source')
    button = re.search(r'<button\s+type="button"\s+onClick=\{\(\) => openModal\(\)\}.*?className="ff-composer-entry-continue"\s*>(.*?)</button>', collapsed, re.S)
    require(button and re.fullmatch(r'<Plus size=\{20\} aria-hidden="true" />', button.group(1).strip()), 'Entry action is not Plus only with retained openModal handler')
    css = (PROJECT / 'client/src/components/composer-entry.css').read_text()
    require(re.search(r'\.ff-community-composer\[hidden\]\s*\{\s*display:\s*none;\s*\}', css), 'Hidden wrapper display contract missing')
    focus = next(body for _, selector, body in css_rules(css) if selector.endswith('.ff-composer-entry-input:focus-visible'))
    require('outline: 2px solid' in focus and 'outline-offset: 0;' in focus and 'border-color: transparent;' in focus, 'Single focus-boundary source contract missing')
    profile_old = git_bytes('client/src/components/profile-community.css').decode()
    profile_now = (PROJECT / 'client/src/components/profile-community.css').read_text()
    previous_rules, current_rules = css_rules(profile_old), css_rules(profile_now)
    require(len(previous_rules) == len(current_rules), 'Profile CSS rule count changed')
    permitted = {
        '.ff-community-profile .ff-profile-overview': {'grid-template-columns'},
        '.ff-community-profile .ff-profile-identity': {'flex-direction', 'gap'},
        '.ff-community-profile .ff-profile-introduction': {'width'},
        '.ff-community-profile .ff-profile-bio': {'max-width'},
        '.ff-community-profile .ff-profile-stats': {'padding-top'},
        '.ff-community-profile .ff-profile-stat > p:first-child': {'font-size', 'font-weight'},
    }
    changed_rules, changes = [], 0
    for previous, current in zip(previous_rules, current_rules):
        require(previous[:2] == current[:2], 'Profile selector/media context changed')
        if previous[2] == current[2]:
            continue
        selector, allowed = current[1], permitted.get(current[1], set())
        require(allowed, 'Nonheader profile CSS changed: ' + selector)
        def filtered(body):
            return '\n'.join(line for line in body.splitlines() if not any(re.match(r'\s*' + re.escape(prop) + r'\s*:', line) for prop in allowed))
        require(filtered(previous[2]) == filtered(current[2]), 'Unapproved declaration changed: ' + selector)
        def declarations(body):
            return {m.group(1): m.group(2).strip() for m in re.finditer(r'([\w-]+)\s*:\s*([^;]+);', body)}
        a, b = declarations(previous[2]), declarations(current[2])
        changed = {key for key in a.keys() | b.keys() if a.get(key) != b.get(key)}
        require(changed.issubset(allowed), 'Unapproved header property changed')
        changes += len(changed)
        changed_rules.append({'context': current[0], 'selector': selector, 'properties': sorted(changed)})
    require(changes == 11, 'Expected exactly 11 authorized profile declaration changes; got ' + str(changes))
    require('flex-direction: column;' in profile_now and 'font-size: 16px;' in profile_now and 'font-size: 15px;' in profile_now, 'Profile CSS not ready; refuse browser run')
    files = subprocess.run(['git', 'ls-tree', '-r', '--name-only', BASELINE], cwd=PROJECT,
                           check=True, capture_output=True, text=True, timeout=8).stdout.splitlines()
    allowed_files = {'client/src/components/CreatePost.tsx', 'client/src/components/composer-entry.css', 'client/src/components/profile-community.css'}
    protected = [name for name in files if (name.startswith(('client/', 'server/', 'shared/', 'drizzle/'))
                  or name in {'package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'})
                 and name not in allowed_files and not re.search(r'(^|/)(?:userimages|uploads|upload|attached_assets|attachments)(?:/|$)', name, re.I)]
    # Read Git tree blobs in one read-only batch, not hundreds of git-show processes.
    proc = subprocess.run(['git', 'cat-file', '--batch'], cwd=PROJECT,
                          input=''.join(BASELINE + ':' + name + '\n' for name in protected).encode(),
                          check=True, capture_output=True, timeout=12)
    offset, locked = 0, []
    for name in protected:
        newline = proc.stdout.index(b'\n', offset)
        header = proc.stdout[offset:newline].decode().split()
        require(len(header) == 3 and header[1] == 'blob', 'Protected source blob unavailable: ' + name)
        size = int(header[2]); baseline_bytes = proc.stdout[newline + 1:newline + 1 + size]
        offset = newline + 2 + size
        path = PROJECT / name
        require(path.is_file() and not path.is_symlink(), 'Protected source missing/symlink: ' + name)
        require(path.read_bytes() == baseline_bytes, 'Protected source changed: ' + name)
        locked.append({'path': name, 'sha256': hashlib.sha256(baseline_bytes).hexdigest()})
    persistence = source_guard()  # Existing pure d8 router/persistence guard, not old main.
    return {'baseline': BASELINE, 'createPostPrefixByteIdentical': True, 'fullModalSuffixByteIdentical': True,
            'openModalDiscardAndToolHandlersUnchanged': True, 'profileTsxByteIdentical': True,
            'backendSchemaDependenciesLandingStoryProtected': True, 'protectedFiles': locked,
            'nonheaderProfileCssByteIdentical': True, 'profileDeclarationChanges': changes,
            'changedHeaderRules': changed_rules, 'existingD8RouterGuard': persistence}


def original_or_upload(path):
    normalized = normalized_path(path)
    return is_original_path(path) or bool(re.search(r'/(?:upload|uploads|attachments?|attached_assets|userimages)(?:/|$)', normalized, re.I))


def route_decision(url, method, kind):
    """Pure fail-closed classification; no route action or network access here."""
    parsed = urlparse(url)
    if not is_local_url(url) or parsed.fragment:
        return 'block-external'
    vite = is_vite_dependency_script(parsed.path, method, kind)
    if original_or_upload(parsed.path) and not vite:
        return 'block-original'
    procedures = parsed.path.removeprefix('/api/trpc/').split(',') if parsed.path.startswith('/api/trpc/') else []
    if method == 'POST' and procedures and set(procedures).issubset(MOCKED_AMBIENT):
        return 'mock-ambient'
    if method not in ('GET', 'HEAD'):
        return 'forbidden-mutation'
    if kind == 'image':
        if parsed.path == PHOTO_PATH and not parsed.query:
            return 'forward'
        if parsed.path == BROKEN_NEWS_PATH and not parsed.query:
            return 'mock-missing-image'
        return 'block-image'
    if kind in ('font', 'media'):
        return 'block-font-media'
    if parsed.path.startswith('/api/'):
        return 'forward' if procedures and set(procedures).issubset(READ_PROCEDURES) else 'block-query-auth'
    if vite:
        return 'forward'
    if kind == 'document' and parsed.path in ('/', '/profile/101', '/profile/102', '/profile/103', '/__preview__/member', '/__preview__/visitor') and not parsed.query:
        return 'forward'
    if kind in ('script', 'stylesheet') and (parsed.path.startswith(('/src/', '/node_modules/', '/@vite/')) or parsed.path == '/@react-refresh'):
        return 'forward'
    return 'block-unapproved-static'


def safety_contracts():
    require(route_decision(BASE + '/api/trpc/auth.me', 'GET', 'fetch') == 'forward', 'Read fixture denied')
    require(route_decision(BASE + PHOTO_PATH, 'GET', 'image') == 'forward', 'Exact licensed fixture denied')
    require(route_decision(BASE + '/src/main.tsx', 'GET', 'script') == 'forward', 'Frontend module denied')
    for method in ('POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'):
        require(route_decision(BASE + '/api/trpc/users.updateProfile?batch=1', method, 'fetch') != 'forward', 'Cover write forwarded')
    for path in ('/upload/a.jpg', '/%75pload/a.jpg', '/uploads/a.jpg', '/attachments/a.jpg', '/attachment/a.jpg', '/userimages/a.jpg', '/x/../a', '/@fs/etc/passwd.js'):
        require(route_decision(BASE + path, 'GET', 'image') != 'forward', 'Original/upload read forwarded: ' + path)
    for url in ('http://localhost:3000/', 'https://127.0.0.1:3000/', 'http://127.0.0.1:3000@example.invalid/', 'http://example.invalid/', BASE + PHOTO_PATH + '?original=1'):
        require(route_decision(url, 'GET', 'image') != 'forward', 'Unsafe URL forwarded')
    for name in MOCKED_AMBIENT:
        require(route_decision(BASE + '/api/trpc/' + name + '?batch=1', 'POST', 'fetch') == 'mock-ambient', 'Ambient write forwarded')
    require(route_decision(BASE + '/api/trpc/posts.create', 'GET', 'fetch') != 'forward', 'Mutation-name GET forwarded')
    require(route_decision(BASE + '/api/trpc/users.getProfile,posts.create?batch=1', 'GET', 'fetch') != 'forward', 'Mixed query bypass')
    require(route_decision(BASE + '/font.woff2', 'GET', 'font') != 'forward', 'Font forwarded')
    require(route_decision(BASE + '/__preview__/assets/story-preview-sample.mp4', 'GET', 'media') != 'forward', 'Media forwarded')
    require(route_decision(BASE + '/@fs' + str(PROJECT) + '/shared/registration.ts', 'GET', 'script') == 'forward', 'Pure shared frontend denied')
    return {'pureNoMutationGuard': 'PASS', 'allCropWritesDenied': True, 'exactLoopbackOnly': True,
            'uploadAttachmentsOriginalsDenied': True, 'onlyExactLicensedPhotoAllowed': True,
            'ambientPostsMockedOnly': True, 'websocketPolicy': 'lambda socket: None',
            'licensedPhoto': str(PHOTO_FILE), 'creator': 'Jean-Marie Hullot', 'license': 'CC BY 2.0'}


class GroupFailure(AssertionError):
    def __init__(self, message, details):
        super().__init__(message)
        self.details = details


def main(selected, label=None):
    output = OUT / label if label else OUT
    output.mkdir(parents=True, exist_ok=True)
    report_path = output / 'browser-results.json'
    require(not report_path.exists(), 'Fresh report already exists; an additional GO and new evidence label are required')
    start = time.monotonic()
    checks, blocked, forbidden, forwarded, ambient, errors, shots = [], [], [], [], [], [], []
    guard = None
    report = {'startedAt': datetime.now(timezone.utc).isoformat(), 'base': BASE,
              'casesRequested': list(selected), 'evidenceLabel': label, 'suiteBudgetSeconds': 180,
              'navigationTimeoutSeconds': 20, 'locatorTimeoutSeconds': 8,
              'checks': checks, 'screenshots': shots, 'blockedRequests': blocked,
              'forbiddenAttempts': forbidden, 'forwardedRequests': forwarded,
              'mockedAmbient': ambient, 'pageErrors': errors, 'browserLaunched': False,
              'noPublishOrFilePickerClicks': True, 'originalImagesRead': False}

    def save():
        report['elapsedSeconds'] = round(time.monotonic() - start, 3)
        report['passed'] = sum(check['pass'] for check in checks)
        report['failed'] = sum(not check['pass'] for check in checks)
        report['complete'] = len(checks) == len(selected)
        report_path.write_text(json.dumps(report, indent=2) + '\n')

    def budget():
        require(time.monotonic() - start < 180, '180-second suite budget exhausted')

    def record(name, action, failure_shot=None):
        if name not in selected:
            return
        began = time.monotonic()
        try:
            budget()
            details = action()
            entry = {'case': name, 'pass': True, 'details': details}
        except Exception as exc:
            entry = {'case': name, 'pass': False, 'error': str(exc)[:6000]}
            if isinstance(exc, GroupFailure):
                entry['details'] = exc.details
            if failure_shot:
                try:
                    entry['failureScreenshot'] = failure_shot('FAIL-' + name)
                except Exception as shot_error:
                    entry['screenshotError'] = str(shot_error)[:500]
        entry['durationSeconds'] = round(time.monotonic() - began, 3)
        checks.append(entry)
        save()
        print(name, 'PASS' if entry['pass'] else 'FAIL', flush=True)

    def offline():
        return {'safety': safety_contracts(), 'source': source_contracts()}

    # Mandatory safety/source contracts precede preflight and browser, even on targeted runs.
    try:
        offline_result = offline()
        if 'offline-safety-and-source-preservation' in selected:
            record('offline-safety-and-source-preservation', lambda: offline_result)
        else:
            report['mandatoryOfflineGuard'] = offline_result
        guard = preflight()
        # Existing helper documents its older crop permission; THIS suite narrows it to ZERO writes.
        guard['writePolicy'] = 'NO forwarded mutations; ambient presence/profile-view mocked in browser only'
        report['preflight'] = guard
        report['initialProfiles'] = {str(i): profile_record(i) for i in (101, 102, 103)}
        report['initialStats101'] = fixture('users.getProfile', {'userId': 101})
    except Exception as exc:
        report['preBrowserBlocker'] = str(exc)
        if 'offline-safety-and-source-preservation' in selected and not checks:
            checks.append({'case': 'offline-safety-and-source-preservation', 'pass': False, 'error': str(exc)})
        save()
        print('PREFLIGHT BLOCKED:', exc, flush=True)
        return 1

    from playwright.sync_api import expect, sync_playwright
    expect.set_options(timeout=8000)
    old_handler = signal.getsignal(signal.SIGALRM)
    signal.signal(signal.SIGALRM, lambda *_: (_ for _ in ()).throw(TimeoutError('180-second hard suite budget exhausted')))
    signal.alarm(max(1, int(180 - (time.monotonic() - start))))
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
            context = browser.new_context(viewport={'width': 1536, 'height': 1050},
                                          device_scale_factor=1, service_workers='block', accept_downloads=False)
            report['browserLaunched'] = True

            def route_handler(route):
                request = route.request
                entry = {'url': request.url, 'method': request.method, 'resourceType': request.resource_type}
                decision = route_decision(request.url, request.method, request.resource_type)
                if decision == 'forward':
                    forwarded.append(entry)
                    route.continue_()
                elif decision == 'mock-ambient':
                    procedures = urlparse(request.url).path.removeprefix('/api/trpc/').split(',')
                    ambient.append({**entry, 'forwarded': False})
                    results = [{'result': {'data': {'json': {'success': True}}}} for _ in procedures]
                    route.fulfill(status=200, content_type='application/json',
                                  body=json.dumps(results if parse_qs(urlparse(request.url).query).get('batch') == ['1'] else results[0]))
                elif decision == 'mock-missing-image':
                    blocked.append({**entry, 'reason': decision, 'forwarded': False})
                    route.fulfill(status=404, content_type='text/plain', body='Invented missing local fixture')
                else:
                    blocked.append({**entry, 'reason': decision, 'forwarded': False})
                    if request.method not in ('GET', 'HEAD'):
                        forbidden.append({**entry, 'reason': decision})
                    route.abort()

            context.route('**/*', route_handler)
            require(hasattr(context, 'route_web_socket'), 'Required websocket guard unavailable')
            context.route_web_socket('**/*', lambda socket: None)
            page = context.new_page()
            page.set_default_timeout(8000)
            page.set_default_navigation_timeout(20000)
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('dialog', lambda dialog: dialog.dismiss())
            page.on('download', lambda _: forbidden.append({'reason': 'Unexpected download attempt'}))
            page.on('filechooser', lambda _: forbidden.append({'reason': 'Unexpected file picker attempt'}))

            def viewport(width):
                budget()
                page.set_viewport_size({'width': width, 'height': 1050 if width >= 640 else 950})

            def go(path):
                budget()
                page.goto(BASE + path, wait_until='domcontentloaded')

            def settle_theme(theme):
                page.wait_for_function('theme=>document.documentElement.dataset.ffExperience==="member" && document.documentElement.classList.contains("theme-"+theme)', arg=theme)
                page.evaluate('()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')

            def member(theme='white', user_id=101, width=1536, default=False):
                viewport(width)
                go('/__preview__/member')  # Fake fixture cookie only; not auth mutation.
                page.evaluate('({theme,reset})=>{if(reset)localStorage.removeItem("facingface-theme");else localStorage.setItem("facingface-theme",theme)}', {'theme': theme, 'reset': default})
                go('/profile/' + str(user_id))
                expect(page.locator('.ff-profile-name')).to_be_visible()
                settle_theme('white' if default else theme)

            def home(theme='white', width=1536):
                viewport(width)
                go('/__preview__/member')
                page.evaluate('theme=>{localStorage.setItem("facingface-theme",theme);for(const key of ["post_draft_home","post_draft_photos_home","post_draft_captions_home"])localStorage.removeItem(key)}', theme)
                go('/')
                expect(page.get_by_role('textbox', name='Write a post', exact=True)).to_be_visible()
                settle_theme(theme)

            def shot(name):
                directory = output / 'screenshots'
                directory.mkdir(parents=True, exist_ok=True)
                path = directory / (name + '.png')
                require(not path.exists(), 'Screenshot exists; refusing overwrite')
                page.screenshot(path=str(path), full_page=False)
                shots.append(str(path))
                return str(path)

            def matrix(items, action):
                rows = []
                for item in items:
                    budget()
                    try:
                        rows.append({'item': item, 'pass': True, 'details': action(item)})
                    except Exception as exc:
                        failure = {'item': item, 'pass': False, 'error': str(exc)[:2500]}
                        if isinstance(exc, GroupFailure):
                            failure['details'] = exc.details
                        rows.append(failure)
                if not all(row['pass'] for row in rows):
                    raise GroupFailure('Grouped failures: ' + ', '.join(str(row['item']) for row in rows if not row['pass']), rows)
                return rows

            def profile_geometry():
                stage = page.locator('.ff-profile-cover-image')
                expect(stage).to_be_visible()
                page.wait_for_function('()=>{const img=document.querySelector(".ff-profile-cover-image");return img?.complete && img.naturalWidth>0}')
                data = page.locator('.ff-profile-masthead').evaluate('''head=>{
                  const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,right:r.right}};
                  const pick=s=>head.querySelector(s),info=pick('.ff-profile-information'),s=getComputedStyle(info),cover=pick('.ff-profile-cover'),img=pick('.ff-profile-cover-image');
                  const names={information:info,cover,image:img,portrait:pick('.ff-profile-portrait'),introduction:pick('.ff-profile-introduction'),name:pick('.ff-profile-name'),bio:pick('.ff-profile-bio'),meta:pick('.ff-profile-meta'),identity:pick('.ff-profile-identity'),stats:pick('.ff-profile-stats'),tools:pick('.ff-profile-cover-tools')};
                  return {rects:Object.fromEntries(Object.entries(names).map(([key,el])=>[key,el?rect(el):null])),
                    innerInfoWidth:info.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight),innerInfoX:info.getBoundingClientRect().x+parseFloat(s.borderLeftWidth)+parseFloat(s.paddingLeft),
                    identityDirection:getComputedStyle(names.identity).flexDirection,bioMaxWidth:getComputedStyle(names.bio).maxWidth,
                    image:{filter:getComputedStyle(img).filter,opacity:getComputedStyle(img).opacity,fit:getComputedStyle(img).objectFit,src:img.currentSrc},
                    pseudos:['::before','::after'].map(p=>getComputedStyle(cover,p).content),
                    overlayCount:cover.querySelectorAll('.ff-profile-cover-scrim,.ff-profile-scrim').length,
                    stats:[...head.querySelectorAll('.ff-profile-stat')].map(el=>({value:el.firstElementChild.innerText,label:el.lastElementChild.innerText,fontSize:parseFloat(getComputedStyle(el.firstElementChild).fontSize),fontWeight:getComputedStyle(el.firstElementChild).fontWeight,rect:rect(el),valueRect:rect(el.firstElementChild),labelRect:rect(el.lastElementChild)})),
                    documentWidth:document.documentElement.scrollWidth,viewport:innerWidth};}''')
                r = data['rects']; w = data['viewport']; edge = r['cover']['bottom']
                require(abs(r['cover']['height'] - (180 if w <= 640 else 230)) <= 2, 'Cover not dedicated 230/180px')
                require(r['portrait']['y'] < edge - 8 and r['portrait']['bottom'] > edge + 8, 'Avatar no longer overlaps image edge')
                require(r['name']['y'] >= r['portrait']['bottom'] - 1, 'Name not BELOW avatar bottom')
                require(data['identityDirection'] == 'column', 'Identity not a column')
                require(abs(r['introduction']['x'] - r['portrait']['x']) <= 2, 'Introduction not aligned with avatar left')
                require(abs(r['introduction']['x'] - data['innerInfoX']) <= 2, 'Introduction not aligned with information inset')
                require(abs(r['introduction']['width'] - data['innerInfoWidth']) <= 2, 'Introduction not full inner information width')
                require(abs(r['bio']['width'] - data['innerInfoWidth']) <= 2 and data['bioMaxWidth'] == 'none', 'Bio retains narrow column/max-width')
                require(abs(r['meta']['width'] - data['innerInfoWidth']) <= 2, 'Details not full available information width')
                require(data['image']['filter'] == 'none' and data['image']['opacity'] == '1' and data['image']['fit'] == 'cover', 'Photo not clear object-fit cover')
                require(data['overlayCount'] == 0 and all(p in ('none', 'normal') for p in data['pseudos']), 'Photo has scrim')
                require(urlparse(data['image']['src']).path == PHOTO_PATH, 'Original/nonfixture image used')
                require(data['documentWidth'] <= w + 1, 'Profile horizontal overflow')
                expected = report['initialStats101']
                require([s['value'] for s in data['stats']] == [str(expected['postCount']), str(expected['followerCount']), str(expected['followingCount'])], 'Stat values changed')
                require([s['label'] for s in data['stats']] == ['Posts', 'Followers', 'Fol.ing'], 'Stat labels changed (exact Fol.ing required)')
                for stat in data['stats']:
                    require(stat['fontSize'] == (15 if w <= 640 else 16) and stat['fontWeight'] == '700', 'Stat value not 16/15px weight700')
                    for child in ('valueRect', 'labelRect'):
                        require(stat[child]['x'] >= stat['rect']['x'] - 1 and stat[child]['right'] <= stat['rect']['right'] + 1, 'Stat text overflow')
                return data

            def initial():
                member(default=True)
                require(page.evaluate('localStorage.getItem("facingface-theme")') is None, 'Default white unexpectedly persisted')
                return {'preflight': guard, 'geometry': profile_geometry(), 'screenshot': shot('profile-white-1536')}

            def profile_matrix():
                member()
                def one(item):
                    theme, width = item
                    page.evaluate('theme=>localStorage.setItem("facingface-theme",theme)', theme)
                    page.reload(wait_until='domcontentloaded') if width == WIDTHS[0] else None
                    viewport(width)
                    settle_theme(theme)
                    data = profile_geometry()
                    if (theme, width) in (('white', 390), ('darkblue', 320)):
                        data['screenshot'] = shot('profile-' + theme + '-' + str(width))
                    return data
                return matrix([(theme, width) for theme in THEMES for width in WIDTHS], one)

            def tools_cancel():
                results = []
                for width in (1536, 390, 320):
                    member(width=width)
                    before = profile_record(101)
                    stage = page.locator('.ff-profile-masthead > .ff-profile-cover').bounding_box()
                    position = page.locator('.ff-profile-cover-image').evaluate('el=>getComputedStyle(el).objectPosition')
                    for name in ('Adjust cover photo', 'Open cover photo viewer', 'Edit Profile'):
                        expect(page.get_by_role('button', name=name, exact=True)).to_be_visible()
                    expect(page.locator('.ff-profile-cover-tools').get_by_role('button', name=re.compile(r'^Change (?:Cover|cover photo)$'))).to_be_visible()
                    page.get_by_role('button', name='Adjust cover photo', exact=True).click()
                    dialog = page.get_by_role('dialog', name='Adjust cover photo', exact=True)
                    expect(dialog).to_be_visible()
                    preview = dialog.get_by_test_id('profile-cover-preview').bounding_box()
                    ratio = stage['width'] / stage['height']
                    require(preview and abs((preview['width'] / preview['height']) / ratio - 1) <= .035, 'Adjust preview photo-stage aspect ratio changed')
                    slider = dialog.get_by_role('slider', name='Vertical photo position', exact=True)
                    slider.focus(); slider.press('Home'); slider.press('ArrowRight')
                    expect(dialog.get_by_role('button', name='Save Cover', exact=True)).to_be_enabled()  # Never click Save.
                    dialog.get_by_role('button', name='Cancel', exact=True).click()
                    expect(dialog).to_have_count(0)
                    require(page.locator('.ff-profile-cover-image').evaluate('el=>getComputedStyle(el).objectPosition') == position, 'Adjust Cancel changed framing')
                    page.get_by_role('button', name='Edit Profile', exact=True).click()
                    page.get_by_role('textbox', name='Your name', exact=True).fill('Synthetic cancelled profile QA')
                    page.get_by_role('textbox', name='Your bio', exact=True).fill('Never saved; synthetic QA only')
                    page.get_by_role('button', name='Cancel profile edits', exact=True).click()
                    expect(page.locator('.ff-profile-name')).to_have_text(before['name'])
                    require(profile_record(101) == before, 'Profile Cancel changed fixture')
                    results.append({'width': width, 'photoStageRatio': ratio, 'previewRatio': preview['width']/preview['height'], 'adjustCancelAndEditCancel': True, 'saveNeverClicked': True})
                for user_id in (102, 103):
                    member(user_id=user_id, width=390)
                    for name in ('Adjust cover photo', 'Edit Profile', 'Add cover photo', 'Change Cover', 'Change cover photo'):
                        expect(page.get_by_role('button', name=name, exact=True)).to_have_count(0)
                    if user_id == 102:
                        expect(page.get_by_role('button', name='Open cover photo viewer', exact=True)).to_be_visible()
                    else:
                        expect(page.locator('.ff-profile-cover-image')).to_have_count(0)
                        expect(page.locator('.ff-profile-cover-tools button')).to_have_count(0)
                        expect(page.get_by_role('button', name='Open cover photo viewer', exact=True)).to_have_count(0)
                    results.append({'userId': user_id, 'ownerToolsAbsent': True, 'blankCover': user_id == 103})
                return results

            def inline():
                field = page.get_by_role('textbox', name='Write a post', exact=True)
                expect(field).to_be_visible(); expect(field).to_be_editable()
                require(field.evaluate('el=>el.tagName==="TEXTAREA" && !el.closest("button,[role=button]")'), 'Not an independent textarea')
                return field

            def visible_editor_count():
                return page.locator('textarea[aria-label="Write a post"]:visible,textarea[aria-label="Post text"]:visible').count()

            def closed_card():
                card = page.locator('.ff-community-composer')
                expect(card).to_be_visible()
                require(not card.get_attribute('hidden'), 'Closed card remains hidden')
                require(visible_editor_count() == 1, 'Closed state does not have exactly one visible editor')
                expect(page.get_by_role('dialog', name='Create a post', exact=True)).to_have_count(0)
                button = card.locator('.ff-composer-entry-continue')
                expect(button).to_be_visible(); expect(button).to_have_attribute('type', 'button')
                require(button.inner_text().strip() == '' and button.locator('svg.lucide-plus').count() == 1, 'Plus action contains visible text/nonplus icon')
                require(button.get_attribute('aria-label') in ('Create a post', 'Continue your saved post draft'), 'Accessible full-editor intent missing')
                expect(button).to_have_attribute('aria-haspopup', 'dialog')
                footer = card.locator('.ff-composer-entry-footer')
                require(footer.inner_text().strip() == '' and footer.locator(':scope > span').count() == 0, 'Visible Continue/helper text remains')
                require('Type here, then continue to post.' not in card.inner_text(), 'Old visible helper remains')
                box = button.bounding_box()
                require(box and abs(box['width'] - 44) <= 1 and abs(box['height'] - 44) <= 1, 'Plus not 44x44px')
                for name in ('Photo', 'Video', 'Audio', 'Poll', 'Live'):
                    expect(card.get_by_role('button', name=name, exact=True)).to_be_visible()
                require(card.locator('button[type=submit]').count() == 0, 'Inline publish action exists')
                inline().focus(); page.keyboard.press('Tab')
                require(button.evaluate('el=>el===document.activeElement && el.matches(":focus-visible")'), 'Plus unreachable by keyboard from inline field')
                focus = button.evaluate('el=>{const s=getComputedStyle(el);return {outline:s.outline,boxShadow:s.boxShadow}}')
                require(focus['outline'] != 'none' or focus['boxShadow'] != 'none', 'Plus focus not indicated')
                return {'plusRect': box, 'accessibleName': button.get_attribute('aria-label'), 'plusFocus': focus, 'oneVisibleEditor': True, 'noVisibleContinueOrHelper': True}

            def plus_case():
                rows = []
                for width in WIDTHS:
                    home(width=width)
                    result = closed_card()
                    if width in (1536, 390):
                        inline().focus()
                        result['screenshot'] = shot('composer-closed-white-' + str(width))
                    rows.append({'width': width, 'details': result})
                return rows

            def open_full():
                page.locator('.ff-composer-entry-continue').click()
                dialog = page.get_by_role('dialog', name='Create a post', exact=True)
                expect(dialog).to_be_visible()
                entry = page.locator('.ff-community-composer')
                expect(entry).to_be_hidden(); expect(entry).to_have_attribute('hidden', '')
                expect(entry).to_have_css('display', 'none')
                require(visible_editor_count() == 1, 'Full editor leaves a duplicate visible inline textarea')
                expect(dialog.get_by_role('textbox', name='Post text', exact=True)).to_be_editable()
                return dialog

            def draft_case():
                rows = []
                for width in (1536, 390):
                    home(width=width)
                    text = 'Synthetic unsent single-editor QA draft.\nPreserved second line at ' + str(width) + 'px.'
                    inline().fill(text)
                    page.wait_for_function('text=>localStorage.getItem("post_draft_home")===text', arg=text)
                    page.reload(wait_until='domcontentloaded')
                    expect(inline()).to_have_value(text)
                    dialog = open_full()
                    full = dialog.get_by_role('textbox', name='Post text', exact=True)
                    expect(full).to_have_value(text)
                    changed = text + '\nEdited only in the full editor.'
                    full.fill(changed)
                    expect(page.locator('.ff-composer-entry-input')).to_have_value(changed)  # Hidden DOM is kept in sync.
                    page.wait_for_function('text=>localStorage.getItem("post_draft_home")===text', arg=changed)
                    dialog.get_by_role('button', name='Close', exact=True).click()
                    confirmation = page.get_by_role('alertdialog', name='Discard draft?', exact=True)
                    expect(confirmation).to_be_visible()
                    require(visible_editor_count() == 1, 'Discard confirmation reveals duplicate editor')
                    confirmation.get_by_role('button', name='Keep editing', exact=True).click()
                    expect(confirmation).to_have_count(0); expect(dialog).to_be_visible(); expect(full).to_have_value(changed)
                    require(visible_editor_count() == 1, 'Keep editing reveals duplicate editor')
                    full.fill('')
                    page.wait_for_function('()=>localStorage.getItem("post_draft_home")===null')
                    dialog.get_by_role('button', name='Close', exact=True).click()
                    expect(dialog).to_have_count(0); expect(inline()).to_have_value('')
                    require(visible_editor_count() == 1, 'Safe Close does not restore exactly one inline editor')
                    rows.append({'width': width, 'inlineAutosaveReloadExact': True, 'fullValueExact': True,
                                 'hiddenInlineDomUpdated': True, 'discardConfirmationKeepEditingRetainedText': True,
                                 'syntheticDraftClearedThenSafeClose': True, 'alwaysOneVisibleEditor': True})
                return rows

            def full_tools():
                home()
                dialog = open_full()
                expected_icons = {'Photo': 'image', 'Video': 'video', 'Audio': 'music', 'Poll': 'chart-no-axes-column', 'Live': 'radio', 'Doc': 'file-text'}
                # Icon selectors deliberately do not click media/file inputs or Live.
                tools = {}
                for name, icon in expected_icons.items():
                    button = dialog.locator('button').filter(has=page.locator('svg.lucide-' + icon))
                    require(button.count() == 1, 'Full tool missing/duplicated: ' + name)
                    expect(button).to_be_visible()
                    tools[name] = {'visible': True, 'text': button.inner_text(), 'title': button.get_attribute('title')}
                expect(dialog.get_by_role('button', name='Post background color', exact=True)).to_be_visible()
                expect(dialog.get_by_title('Schedule post', exact=True)).to_be_visible()
                expect(dialog.get_by_role('button', name='Post', exact=True)).to_be_visible()
                audience = dialog.get_by_role('button', name='Choose post audience', exact=True)
                expect(audience).to_be_visible(); audience.click()
                menu = page.get_by_role('menu', name='Post audience', exact=True)
                for name in ('Public', 'Private'):
                    expect(menu.get_by_role('menuitemradio', name=re.compile('^' + name))).to_be_visible()
                audience.click()
                screenshot = shot('composer-full-white-1536-one-editor')
                # Mobile icons and sticky Schedule/Post remain visible/reachable, without clicking.
                viewport(390)
                for name, icon in expected_icons.items():
                    expect(dialog.locator('button').filter(has=page.locator('svg.lucide-' + icon))).to_be_visible()
                expect(dialog.get_by_title('Schedule post', exact=True)).to_be_visible()
                expect(dialog.get_by_role('button', name='Post', exact=True)).to_be_visible()
                require(visible_editor_count() == 1, 'Mobile full editor duplicate textarea')
                dialog.get_by_role('button', name='Close', exact=True).click()
                expect(dialog).to_have_count(0)
                return {'desktopTools': tools, 'colorSchedulePostPreserved': True, 'audiencePublicPrivatePreserved': True,
                        'mobileToolsPreserved': True, 'filePickersLiveSchedulePublishNeverClicked': True, 'screenshot': screenshot}

            def field_measure():
                field = inline(); field.scroll_into_view_if_needed(); field.focus()
                page.keyboard.press('Tab'); page.keyboard.press('Shift+Tab')
                data = field.evaluate('''el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el),p=getComputedStyle(el,'::placeholder');return {
                  viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,field:{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,color:s.color,background:s.backgroundColor,placeholder:p.color,placeholderOpacity:p.opacity,fontSize:parseFloat(s.fontSize),borderWidth:parseFloat(s.borderTopWidth),borderColor:s.borderTopColor,outlineWidth:parseFloat(s.outlineWidth),outlineOffset:parseFloat(s.outlineOffset),outlineStyle:s.outlineStyle,outlineColor:s.outlineColor,boxShadow:s.boxShadow,focusVisible:el.matches(':focus-visible')}}}''')
                f = data['field']
                require(data['documentWidth'] <= data['viewport'] + 1 and f['x'] >= -1 and f['right'] <= data['viewport'] + 1, 'Field/page clipping or overflow')
                require(f['width'] >= 140 and f['height'] >= 80 and f['scrollWidth'] <= f['clientWidth'] + 1 and f['fontSize'] >= 15, 'Field size/content readability failed')
                if not (f['focusVisible'] and f['outlineWidth'] == 2 and f['outlineOffset'] == 0 and f['outlineStyle'] == 'solid'):
                    raise GroupFailure('Field focus must be exactly 2px solid offset0; actual=' + json.dumps(f), data)
                require(f['borderColor'] in ('rgba(0, 0, 0, 0)', 'transparent'), 'Focused border is still visible: double focus boundary')
                require('0px 0px 0px 2px' not in f['boxShadow'] and '0px 0px 0px 3px' not in f['boxShadow'], 'Additional focus ring shadow exists')
                data['textContrast'] = contrast(color_rgb(f['color']), color_rgb(f['background']))
                data['placeholderContrast'] = contrast(color_rgb(f['placeholder']), color_rgb(f['background']))
                require(data['textContrast'] >= 4.5 and data['placeholderContrast'] >= 4.5 and f['placeholderOpacity'] == '1', 'Text/placeholder contrast below 4.5')
                require(visible_editor_count() == 1, 'Focused state duplicates editor')
                return data

            def field_matrix():
                home()
                def one(item):
                    theme, width = item
                    if width == WIDTHS[0]:
                        page.evaluate('theme=>localStorage.setItem("facingface-theme",theme)', theme)
                        page.reload(wait_until='domcontentloaded')
                    viewport(width); settle_theme(theme)
                    return field_measure()
                return matrix([(theme, width) for theme in THEMES for width in WIDTHS], one)

            def network_audit():
                require(not forbidden, 'Forbidden mutation/picker/download attempts: ' + json.dumps(forbidden))
                require(all(is_local_url(e['url']) and e['method'] in ('GET', 'HEAD') for e in forwarded), 'Nonlocal or write request forwarded')
                require(all(not original_or_upload(urlparse(e['url']).path) or is_vite_dependency_script(urlparse(e['url']).path, e['method'], e['resourceType']) for e in forwarded), 'Original/upload path forwarded')
                require(all(e['resourceType'] != 'image' or (urlparse(e['url']).path == PHOTO_PATH and not urlparse(e['url']).query) for e in forwarded), 'Nonfixture image forwarded')
                after = {str(i): profile_record(i) for i in (101, 102, 103)}
                require(after == report['initialProfiles'], 'Sample profiles changed during NO-mutation suite')
                require(not errors, 'Unexpected page JS errors: ' + str(errors))
                return {'forbiddenAttempts': forbidden, 'forwardedMutations': 0, 'coverCropYWrites': 0,
                        'publishUploadsAuthCalls': 0, 'ambientWritesForwarded': 0,
                        'ambientFulfilledInBrowser': len(ambient), 'websocketConnections': 0,
                        'allProfilesUnchanged': True, 'onlyExactLicensedFixturePhotoRead': True,
                        'forwardedRequests': len(forwarded), 'blockedRequests': len(blocked),
                        'pageErrors': errors, 'noResidentServerStarted': True}

            try:
                record('sample-preflight-and-default-white', initial, shot)
                record('profile-six-themes-three-widths', profile_matrix, shot)
                record('profile-owner-other-blank-tools-cancel', tools_cancel, shot)
                record('plus-only-closed-card', plus_case, shot)
                record('draft-autosave-single-editor-keep-editing', draft_case, shot)
                record('full-editor-existing-tools', full_tools, shot)
                record('composer-six-themes-three-widths-focus', field_matrix, shot)
                record('network-no-mutations', network_audit, shot)
            finally:
                # Local draft cleanup only, even if a synthetic continuity check failed.
                try:
                    page.evaluate('()=>{for(const key of ["post_draft_home","post_draft_photos_home","post_draft_captions_home"])localStorage.removeItem(key)}')
                except Exception:
                    pass
                context.close(); browser.close()
    except Exception as exc:
        report['suiteException'] = str(exc)
    finally:
        signal.alarm(0); signal.signal(signal.SIGALRM, old_handler)
        report['finishedAt'] = datetime.now(timezone.utc).isoformat()
        save()
    return 0 if report['complete'] and not report['failed'] and not forbidden and not report.get('suiteException') else 1


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('cases', nargs='*', choices=CASES)
    parser.add_argument('--self-check', action='store_true', help='Offline guards/source assertions only; no browser or HTTP')
    parser.add_argument('--list', action='store_true')
    parser.add_argument('--run', action='store_true', help='Execute only with explicit parent GO')
    parser.add_argument('--evidence-label', help='New evidence subdirectory for separately authorized targeted recheck')
    args = parser.parse_args()
    if args.evidence_label:
        require(re.fullmatch(r'[a-z0-9][a-z0-9-]{0,70}', args.evidence_label), 'Unsafe evidence label')
    if args.self_check:
        print(json.dumps({'offlineSafety': safety_contracts(), 'sourcePreservation': source_contracts(),
                          'browserLaunched': False, 'httpRequests': 0, 'caseCount': len(CASES)}, indent=2))
    elif args.list:
        print('\n'.join(CASES))
    elif args.run:
        sys.exit(main(tuple(args.cases) if args.cases else CASES, args.evidence_label))
    else:
        parser.print_help()

#!/usr/bin/env python3
"""Fresh, sample-only QA for compact personal entry and CSS-only cover-tool row.

Authoring/self-check NEVER runs a browser or HTTP. Wait for explicit parent GO:
  python3 -B qa/compact_entry_cover_row_checks.py --self-check
  python3 -B qa/compact_entry_cover_row_checks.py --list
  timeout --signal=TERM --kill-after=10s 220s python3 -B qa/compact_entry_cover_row_checks.py --run
A targeted/additional run requires separate GO and a NEW --evidence-label LABEL.
No old evidence is read or overwritten. This script never starts a server.

Only existing http://127.0.0.1:3000 qa/preview.mjs, invented members 101/102/103,
and exact licensed local Jean-Marie Hullot CC BY 2.0 lake JPG are allowed.
Forwarded traffic is GET/HEAD only, exact loopback and a narrow read allowlist.
Ambient presence/profile-view POSTs are fulfilled IN BROWSER; all other mutations
(including coverCropY), uploads, file pickers, auth, originals, other images,
fonts, media and websocket connections are denied. Never publish or visit Page,
Group, live accounts, external URLs, user attachments or /home/ubuntu/upload.

Only this new QA file and its new results directory are writable. Source guards
freeze d0e700f CreatePost pre-invitation prefix/full modal suffix, Profile.tsx,
backend/schema/dependencies/landing/themes/stories/PageView/GroupView and all
other protected source. Profile CSS exemptions are header layout only, not an
old exact-declaration-count guard. Nonheader base/media rules are byte-frozen.
Internal 180s, external 220s; navigation 20s, locator 8s. Fresh screenshots are
unannotated sample-only desktop/mobile closed-entry/profile and existing modal.
"""

import argparse
import ast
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
# Reuse ONLY pure safety and preflight helpers; never import/call either old main.
from feed_profile_refinement_checks import (  # noqa: E402
    BASE, PROJECT, PHOTO_PATH, PHOTO_FILE, THEMES, READ_PROCEDURES,
    MOCKED_AMBIENT, BROKEN_NEWS_PATH, require, normalized_path, is_local_url,
    is_original_path, is_vite_dependency_script, fetch_json, fixture, profile_record,
)

OUT = PROJECT / 'qa/results/compact-entry-cover-row-2026-12-05'
BASELINE = 'd0e700f49b123ba3131620c58900588da6b9ecf8'
WIDTHS = (1536, 390, 320)
CASES = (
    'offline-safety-and-source-preservation',
    'sample-preflight-and-default-white',
    'compact-closed-entry-prompt-click',
    'draft-seed-autosave-reload-keep-editing-discard',
    'full-editor-existing-control-visibility',
    'compact-six-themes-three-widths-keyboard',
    'cover-row-six-themes-three-widths',
    'owner-other-blank-cover-view-adjust-edit-cancel',
    'network-no-mutations',
)
RETURN_MARKER = b'  return (\n    <>\n      {/* Community invitation; every creation tool keeps its existing handler. */}'
MODAL_MARKER = '      {/* ── Full post modal ── */}'.encode()
QUICK_MARKER = b'        {/* Quick-action chips */}'
BODY_SELECTOR = '.ff-community-profile .ff-profile-body'
# Only layout-bearing header selectors may change. All others remain exact.
HEADER_TOKENS = (
    '.ff-profile-masthead', '.ff-profile-information', '.ff-profile-overview',
    '.ff-profile-identity', '.ff-profile-introduction', '.ff-profile-portrait',
    '.ff-profile-cover-tools',
)
PROHIBITED_SEGMENT = re.compile(r'(^|/)(?:uploads?|attachments?|attached_assets|userimages|originals?|manus-storage|theme-assets)(?:/|$)', re.I)
DRAFT_KEYS = ('post_draft_home', 'post_draft_photos_home', 'post_draft_captions_home')


def safe_source_path(name):
    require(not PROHIBITED_SEGMENT.search(name) and '..' not in name.split('/'), 'Forbidden source path')
    path = PROJECT / name
    require(path.is_file() and not path.is_symlink() and path.resolve().is_relative_to(PROJECT.resolve()), 'Unsafe/missing source: ' + name)
    return path


def git_bytes(name):
    require(not PROHIBITED_SEGMENT.search(name), 'Forbidden Git blob path')
    return subprocess.run(['git', 'show', BASELINE + ':' + name], cwd=PROJECT,
                          capture_output=True, check=True, timeout=8).stdout


def css_rules(text, context=()):
    """Balanced rule parser preserving leaf selector/context/body exactly."""
    rows, cursor = [], 0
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
            rows.extend(css_rules(body, context + (header,)))
        else:
            rows.append((context, header, body))
        cursor = end
    return rows


def is_header_selector(selector):
    # Split comma lists and reject a mixed header/body exclusion.
    parts, cursor, depth = [], 0, 0
    for index, char in enumerate(selector):
        depth += (char == '(') - (char == ')')
        if char == ',' and depth == 0:
            parts.append(selector[cursor:index]); cursor = index + 1
    parts.append(selector[cursor:])
    return all(part.strip().startswith('.ff-community-profile ') and
               any(token in part for token in HEADER_TOKENS) and
               not re.search(r'\.ff-profile-(?:body|sidebar|stream|content|tabs|facts|history|security|stat|actions|relationship)', part)
               for part in parts)


def compare_profile_css(old, now):
    a, b = css_rules(old), css_rules(now)
    require(sum(not c and s == BODY_SELECTOR for c, s, _ in a) == 1 and
            sum(not c and s == BODY_SELECTOR for c, s, _ in b) == 1, 'Missing/duplicated profile body boundary')
    # Entire base body and everything thereafter up to first media query are exact.
    def body_tail(text):
        start = text.index(BODY_SELECTOR + ' {')
        return text[start:text.find('@media', start)]
    require(body_tail(old) == body_tail(now), 'Base profile CSS from .ff-profile-body through pre-media tail changed')
    locked_a = [row for row in a if not is_header_selector(row[1])]
    locked_b = [row for row in b if not is_header_selector(row[1])]
    require(locked_a == locked_b, 'Nonheader profile CSS selector/context/body changed')
    # Exemptions cannot introduce unrelated selectors or broader media contexts.
    contexts = {row[0] for row in a}
    require(all(row[0] in contexts for row in b), 'New/unapproved profile CSS media context')
    return {'baseBodyTailByteIdentical': True, 'allNonheaderMediaRulesByteIdentical': True,
            'nonheaderRulesLocked': len(locked_a), 'headerRuleCountBefore': len(a)-len(locked_a),
            'headerRuleCountNow': len(b)-len(locked_b), 'exactDeclarationCountNotRequired': True}


def source_contracts(readiness=False):
    name = 'client/src/components/CreatePost.tsx'
    old, now = git_bytes(name), safe_source_path(name).read_bytes()
    for marker in (RETURN_MARKER, MODAL_MARKER, QUICK_MARKER):
        require(old.count(marker) == now.count(marker) == 1, 'CreatePost boundary absent/duplicated')
    require(old[:old.index(RETURN_MARKER)] == now[:now.index(RETURN_MARKER)], 'CreatePost state/handlers/pre-invitation prefix changed')
    require(old[old.index(MODAL_MARKER):] == now[now.index(MODAL_MARKER):], 'Existing full modal/discard/tool suffix changed')
    require(old[old.index(QUICK_MARKER):old.index(MODAL_MARKER)] == now[now.index(QUICK_MARKER):now.index(MODAL_MARKER)], 'Quick tools/handlers changed')
    collapsed = now[now.index(RETURN_MARKER):now.index(MODAL_MARKER)].decode()
    # Page/Group content expressions and identity remain, without navigating there.
    retained = (
        '{isContextPost && <p className="ff-composer-eyebrow">{pageHandle ? "Your page" : "Your group"}</p>}',
        'src={pageHandle ? pageAvatar : user?.avatar} name={pageHandle ? (pageName ?? pageHandle) : user?.name}',
        'pageHandle ? `Post to ${pageName ?? pageHandle}…` : groupHandle ? `Post to ${groupName ?? groupHandle}…` : `What would you like to share, ${user?.name?.split(" ")[0] ?? "friend"}?`',
    )
    require(all(token in collapsed for token in retained), 'Page/Group invitation content/identity changed')
    if readiness:
        require('<textarea' not in collapsed and 'contentEditable' not in collapsed, 'Compact entry not ready: inline typing area remains')
        require(collapsed.count('className="ff-composer-invitation ') == 1, 'Expected one shared compact invitation')
        require('<div hidden={modalOpen} className="ff-community-composer' in collapsed, 'Entry hidden-by-modal contract missing')
        require('<Plus size=' in collapsed and 'onClick={() => openModal()}' in collapsed, 'Invitation Plus/openModal absent')
    css_name = 'client/src/components/profile-community.css'
    css = compare_profile_css(git_bytes(css_name).decode(), safe_source_path(css_name).read_text())
    names = subprocess.run(['git', 'ls-tree', '-r', '--name-only', BASELINE], cwd=PROJECT,
                           capture_output=True, check=True, text=True, timeout=8).stdout.splitlines()
    allowed = {name, css_name, 'client/src/components/composer-entry.css'}
    extensions = {'.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.json', '.html', '.sql', '.yaml', '.yml'}
    deps = {'package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb'}
    protected = [n for n in names if n not in allowed and not PROHIBITED_SEGMENT.search(n) and
                 not re.search(r'(?:\.(?:test|spec)\.[^/]+$|(?:^|/)(?:__tests__|tests)/)', n) and
                 ((n.startswith(('client/', 'server/', 'shared/', 'drizzle/')) and Path(n).suffix in extensions) or n in deps)]
    # Read text source blobs only; never scan/read image directories or attachments.
    require('client/src/pages/Profile.tsx' in protected and 'client/src/pages/PageView.tsx' in protected and
            'client/src/pages/GroupView.tsx' in protected, 'Required protected profile/Page/Group source missing')
    proc = subprocess.run(['git', 'cat-file', '--batch'], cwd=PROJECT,
                          input=''.join(BASELINE + ':' + n + '\n' for n in protected).encode(),
                          capture_output=True, check=True, timeout=12)
    offset, digest = 0, hashlib.sha256()
    for n in protected:
        newline = proc.stdout.index(b'\n', offset)
        header = proc.stdout[offset:newline].decode().split()
        require(len(header) == 3 and header[1] == 'blob', 'Protected baseline not a blob: ' + n)
        size = int(header[2]); expected = proc.stdout[newline + 1:newline + 1 + size]
        offset = newline + 2 + size
        require(safe_source_path(n).read_bytes() == expected, 'Protected source changed: ' + n)
        digest.update(n.encode() + b'\0' + expected)
    # New production source must not slip outside baseline enumeration.
    changed = subprocess.run(['git', 'ls-files', '--others', '--exclude-standard', 'client', 'server', 'shared', 'drizzle'],
                             cwd=PROJECT, capture_output=True, check=True, text=True, timeout=8).stdout.splitlines()
    require(not any(Path(n).suffix in extensions and not PROHIBITED_SEGMENT.search(n) and
                    not re.search(r'(?:\.(?:test|spec)\.[^/]+$|(?:^|/)(?:__tests__|tests)/)', n)
                    for n in changed), 'Untracked production source added')
    return {'baseline': BASELINE, 'preInvitationPrefixByteIdentical': True, 'entireModalSuffixByteIdentical': True,
            'quickToolsAndPageGroupContentPreserved': True, 'wholeProfileTsxUnchanged': True,
            'backendSchemaDependenciesLandingThemesStoriesPageGroupUnchanged': True,
            'protectedTextFiles': len(protected), 'protectedAggregateSha256': digest.hexdigest(),
            'profileCss': css, 'compactReadinessRequired': readiness}


def original_or_upload(path):
    normalized = normalized_path(path)
    return is_original_path(path) or bool(PROHIBITED_SEGMENT.search(normalized))


def route_decision(url, method, kind):
    """Pure classification: every forwarded resource is narrowly allowlisted."""
    parsed = urlparse(url)
    if not is_local_url(url) or parsed.fragment:
        return 'block-external'
    path = normalized_path(parsed.path)
    vite = is_vite_dependency_script(parsed.path, method, kind)
    if original_or_upload(parsed.path) and not vite:
        return 'block-original'
    if path != parsed.path:
        return 'block-encoded-path'
    procedures = path.removeprefix('/api/trpc/').split(',') if path.startswith('/api/trpc/') else []
    if method == 'POST' and procedures and set(procedures).issubset(MOCKED_AMBIENT):
        return 'mock-ambient'
    if method not in ('GET', 'HEAD'):
        return 'forbidden-mutation'
    if kind == 'image':
        if path == PHOTO_PATH and not parsed.query:
            return 'forward'
        if path == BROKEN_NEWS_PATH and not parsed.query:
            return 'mock-missing-image'
        return 'block-image'
    if kind in ('font', 'media'):
        return 'block-font-media'
    if path.startswith('/api/'):
        return 'forward' if procedures and set(procedures).issubset(READ_PROCEDURES) else 'block-query-auth'
    if vite:
        return 'forward'
    if kind == 'document' and path in ('/', '/profile/101', '/profile/102', '/profile/103', '/__preview__/member') and not parsed.query:
        return 'forward'
    if kind in ('script', 'stylesheet'):
        if path == '/@react-refresh' or path.startswith('/@vite/'):
            return 'forward'
        if path.startswith(('/src/', '/node_modules/')) and path.endswith(('.ts', '.tsx', '.js', '.jsx', '.mjs', '.css', '.json')):
            return 'forward'
    return 'block-unapproved-static'


def safety_contracts():
    positive = [(BASE + '/api/trpc/auth.me', 'GET', 'fetch'), (BASE + PHOTO_PATH, 'GET', 'image'),
                (BASE + '/src/main.tsx', 'GET', 'script'),
                (BASE + '/@fs' + str(PROJECT) + '/shared/registration.ts', 'GET', 'script')]
    require(all(route_decision(*item) == 'forward' for item in positive), 'Approved sample read denied')
    denied = [(BASE + '/api/trpc/users.updateProfile?batch=1', m, 'fetch') for m in ('POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS')]
    denied += [(BASE + p, 'GET', 'image') for p in ('/upload/a.jpg', '/%75pload/a.jpg', '/uploads/a.jpg', '/attachments/a.jpg', '/userimages/a.jpg', '/x/../a', '/@fs/etc/passwd.js', '/theme-assets/a.png')]
    denied += [(u, 'GET', 'image') for u in ('http://localhost:3000/', 'https://127.0.0.1:3000/', 'http://127.0.0.1:3000@example.invalid/', 'http://example.invalid/', BASE + PHOTO_PATH + '?original=1', 'blob:' + BASE + PHOTO_PATH)]
    denied += [(BASE + '/api/trpc/' + n, 'GET', 'fetch') for n in ('posts.create', 'users.updateProfile', 'users.getProfile,posts.create', 'photos.uploadCoverPhoto')]
    denied += [(BASE + '/font.woff2', 'GET', 'font'), (BASE + '/__preview__/assets/story.mp4', 'GET', 'media'),
               (BASE + '/p/sample', 'GET', 'document'), (BASE + '/api/auth/logout', 'GET', 'fetch'),
               (BASE + '/@fs' + str(PROJECT) + '/node_modules/photo.jpg', 'GET', 'image'),
               (BASE + '/src/secret.jpg', 'GET', 'script')]
    require(all(route_decision(*item) != 'forward' for item in denied), 'Unsafe resource/write forwarded')
    for name in MOCKED_AMBIENT:
        require(route_decision(BASE + '/api/trpc/' + name + '?batch=1', 'POST', 'fetch') == 'mock-ambient', 'Ambient write not mocked')
    sample = '.ff-community-profile .ff-profile-information { padding: 1px; }\n' + BODY_SELECTOR + ' { display:grid; }\n.ff-community-profile .ff-profile-tabs { gap:4px; }\n@media (max-width:640px) { .ff-community-profile .ff-profile-cover-tools {gap:6px;} .ff-community-profile .ff-profile-body {display:block;} }'
    compare_profile_css(sample, sample.replace('padding: 1px', 'padding: 2px').replace('gap:6px', 'gap:8px'))
    for candidate in (sample.replace('gap:4px', 'gap:5px'), sample.replace('display:block', 'display:flex'), sample.replace('display:grid', 'display:flex')):
        try:
            compare_profile_css(sample, candidate)
        except AssertionError:
            pass
        else:
            raise AssertionError('Synthetic nonheader CSS change accepted')
    return {'pureGuards': 'PASS', 'deniedShapes': len(denied), 'allMutationsIncludingCropDenied': True,
            'exactLoopbackAndReadAllowlist': True, 'ambientOnlyBrowserFulfilled': True,
            'websocketPolicy': 'lambda socket: None', 'onlyLicensedLocalLakeImage': True,
            'fontsOtherImagesMediaOriginalsAttachmentsDenied': True}


def preflight():
    status = fetch_json('/__preview__/status')
    require(status.get('sampleOnly') is True and status.get('liveBackendConnected') is False, 'Not disconnected sample-only preview')
    member = fixture('auth.me')
    require(member and member['id'] == 101 and member['email'] == 'aarav@example.invalid', 'Not fake member 101')
    profiles = {str(i): profile_record(i) for i in (101, 102, 103)}
    for i, user in profiles.items():
        require(user['id'] == int(i) and user['email'].endswith('@example.invalid'), 'Not invented sample profile')
        require(user.get('avatar') is None, 'Original avatar prohibited')
        require(user.get('coverPhoto') == (None if i == '103' else PHOTO_PATH), 'Nonfixture cover prohibited')
    require(PHOTO_FILE.is_file() and not PHOTO_FILE.is_symlink() and PHOTO_FILE.resolve() == PROJECT / 'qa/assets/phewa-lake-jean-marie-hullot.jpg', 'Need exact licensed local fixture')
    harness = safe_source_path('qa/preview.mjs').read_text()
    require('sampleOnly:true' in harness and 'liveBackendConnected:false' in harness, 'Sample harness source contract missing')
    return {'status': status, 'profiles': profiles, 'stats101': fixture('users.getProfile', {'userId': 101}),
            'writePolicy': 'ZERO forwarded mutations; ambient presence/profile-view fulfilled in browser only',
            'licensedImage': {'path': str(PHOTO_FILE), 'creator': 'Jean-Marie Hullot', 'license': 'CC BY 2.0'},
            'backendImported': False, 'serverStarted': False}


class GroupFailure(AssertionError):
    def __init__(self, message, details):
        super().__init__(message)
        self.details = details


def output_dir(label):
    if label:
        require(re.fullmatch(r'[a-z0-9][a-z0-9-]{0,70}', label), 'Unsafe evidence label')
    result = OUT / label if label else OUT
    require(not OUT.is_symlink() and not result.is_symlink(), 'Symlinked results path')
    result.mkdir(parents=True, exist_ok=True)
    require(result.resolve().is_relative_to(OUT.resolve()), 'Output escaped new results directory')
    return result


def offline_check(label=None):
    # No HTTP, no Playwright import, no pycache, no old report reads.
    result = {'at': datetime.now(timezone.utc).isoformat(), 'browserLaunched': False, 'httpRequests': 0,
              'syntax': 'PASS', 'caseCount': len(CASES), 'sourceReadinessDeferredUntilGO': True}
    try:
        ast.parse(Path(__file__).read_text())
        result['safety'] = safety_contracts()
        result['source'] = source_contracts()
        result['pass'] = True
    except Exception as exc:
        result.update({'pass': False, 'error': str(exc)})
    with (output_dir(label) / 'self-check.json').open('x') as handle:
        json.dump(result, handle, indent=2); handle.write('\n')
    print(json.dumps(result, indent=2))
    return 0 if result['pass'] else 1


def main(selected, label=None):
    output = output_dir(label)
    report_path = output / 'browser-results.json'
    # Reserve exclusively. Subsequent writes are ONLY to this invocation's new file.
    with report_path.open('x') as handle:
        handle.write('{}\n')
    started = time.monotonic()
    checks, forwarded, blocked, forbidden, ambient, errors, shots = [], [], [], [], [], [], []
    report = {'startedAt': datetime.now(timezone.utc).isoformat(), 'base': BASE, 'baseline': BASELINE,
              'casesRequested': list(selected), 'evidenceLabel': label, 'checks': checks,
              'forwardedRequests': forwarded, 'blockedRequests': blocked, 'forbiddenAttempts': forbidden,
              'ambientBrowserFulfilled': ambient, 'pageErrors': errors, 'screenshots': shots,
              'browserLaunched': False, 'suiteBudgetSeconds': 180, 'externalCapSeconds': 220,
              'navigationTimeoutSeconds': 20, 'locatorTimeoutSeconds': 8, 'sampleOnly': True,
              'noPublishFilePickerUploadAuthOrLiveClicks': True, 'noOldEvidenceRead': True}

    def save():
        report.update({'elapsedSeconds': round(time.monotonic()-started, 3), 'passed': sum(c['pass'] for c in checks),
                       'failed': sum(not c['pass'] for c in checks), 'complete': len(checks) == len(selected)})
        report_path.write_text(json.dumps(report, indent=2) + '\n')

    def budget():
        require(time.monotonic()-started < 180, '180-second suite budget exhausted')

    def record(name, action, shot=None):
        if name not in selected:
            return
        began = time.monotonic()
        try:
            budget(); entry = {'case': name, 'pass': True, 'details': action()}
        except Exception as exc:
            entry = {'case': name, 'pass': False, 'error': str(exc)[:5000]}
            if isinstance(exc, GroupFailure):
                entry['details'] = exc.details
            if shot:
                try:
                    entry['failureScreenshot'] = shot('FAIL-' + name)
                except Exception as err:
                    entry['screenshotError'] = str(err)[:500]
        entry['durationSeconds'] = round(time.monotonic()-began, 3)
        checks.append(entry); save(); print(name, 'PASS' if entry['pass'] else 'FAIL', flush=True)

    previous_alarm = signal.getsignal(signal.SIGALRM)
    signal.signal(signal.SIGALRM, lambda *_: (_ for _ in ()).throw(TimeoutError('180-second hard suite cap')))
    signal.alarm(180)
    try:
        offline = {'safety': safety_contracts(), 'source': source_contracts(readiness=True)}
        report['mandatoryOfflineGuard'] = offline
        record('offline-safety-and-source-preservation', lambda: offline)
        guard = preflight(); report['preflight'] = guard
        from playwright.sync_api import expect, sync_playwright
        expect.set_options(timeout=8000)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
            context = browser.new_context(viewport={'width': 1536, 'height': 1050}, device_scale_factor=1,
                                          service_workers='block', accept_downloads=False)
            report['browserLaunched'] = True

            def route_handler(route):
                req = route.request
                item = {'url': req.url, 'method': req.method, 'resourceType': req.resource_type}
                decision = route_decision(req.url, req.method, req.resource_type)
                if decision == 'forward':
                    forwarded.append(item); route.continue_()
                elif decision == 'mock-ambient':
                    ambient.append({**item, 'forwarded': False})
                    parsed = urlparse(req.url)
                    procedures = parsed.path.removeprefix('/api/trpc/').split(',')
                    results = [{'result': {'data': {'json': {'success': True}}}} for _ in procedures]
                    route.fulfill(status=200, content_type='application/json', body=json.dumps(results if parse_qs(parsed.query).get('batch') == ['1'] else results[0]))
                elif decision == 'mock-missing-image':
                    blocked.append({**item, 'reason': decision, 'forwarded': False})
                    route.fulfill(status=404, content_type='text/plain', body='Invented missing local fixture')
                else:
                    blocked.append({**item, 'reason': decision, 'forwarded': False})
                    if req.method not in ('GET', 'HEAD'):
                        forbidden.append({**item, 'reason': decision})
                    route.abort()

            context.route('**/*', route_handler)
            require(hasattr(context, 'route_web_socket'), 'Websocket no-connect guard unavailable')
            context.route_web_socket('**/*', lambda socket: None)
            page = context.new_page()
            page.set_default_timeout(8000); page.set_default_navigation_timeout(20000)
            page.on('pageerror', lambda err: errors.append(str(err)))
            page.on('dialog', lambda dialog: dialog.dismiss())
            page.on('download', lambda _: forbidden.append({'reason': 'Unexpected download attempt'}))
            page.on('filechooser', lambda _: forbidden.append({'reason': 'Unexpected file picker attempt'}))

            def viewport(width):
                budget(); page.set_viewport_size({'width': width, 'height': 1050 if width >= 640 else 950})

            def go(path):
                budget(); require(path in ('/', '/profile/101', '/profile/102', '/profile/103', '/__preview__/member'), 'Navigation outside sample allowlist')
                page.goto(BASE + path, wait_until='domcontentloaded')

            def settle(theme):
                page.wait_for_function('theme=>document.documentElement.dataset.ffExperience==="member" && document.documentElement.classList.contains("theme-"+theme)', arg=theme)
                page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')

            def initialize(theme='white', width=1536, path='/', default=False, clear=True):
                viewport(width); go('/__preview__/member')
                page.evaluate('''({theme,defaultTheme,clear,keys})=>{
                  if(defaultTheme)localStorage.removeItem('facingface-theme');else localStorage.setItem('facingface-theme',theme);
                  if(clear)for(const key of keys)localStorage.removeItem(key);
                }''', {'theme': theme, 'defaultTheme': default, 'clear': clear, 'keys': DRAFT_KEYS})
                go(path); settle('white' if default else theme)
                expect(page.locator('.ff-community-composer' if path == '/' else '.ff-profile-name')).to_be_visible()

            def shot(name):
                directory = output / 'screenshots'; directory.mkdir(exist_ok=True)
                path = directory / (name + '.png')
                require(not path.exists(), 'Screenshot exists; refusing overwrite')
                require(is_local_url(page.url), 'Screenshot of nonloopback page prohibited')
                page.screenshot(path=str(path), full_page=False); shots.append(str(path)); return str(path)

            def matrix(items, action):
                rows = []
                for item in items:
                    budget()
                    try:
                        rows.append({'item': item, 'pass': True, 'details': action(item)})
                    except Exception as exc:
                        rows.append({'item': item, 'pass': False, 'error': str(exc)[:2500],
                                     **({'details': exc.details} if isinstance(exc, GroupFailure) else {})})
                if not all(row['pass'] for row in rows):
                    raise GroupFailure('Matrix failures: ' + ', '.join(str(row['item']) for row in rows if not row['pass']), rows)
                return rows

            def editor_count():
                return page.locator('textarea:visible,[contenteditable="true"]:visible').count()

            def invitation():
                button = page.locator('.ff-community-composer button.ff-composer-invitation')
                expect(button).to_have_count(1); expect(button).to_be_visible(); return button

            def closed():
                card = page.locator('.ff-community-composer')
                expect(card).to_have_count(1); expect(card).to_be_visible()
                require(card.get_attribute('hidden') is None, 'Closed entry hidden')
                require(card.locator('textarea,[contenteditable="true"],input:not([type="hidden"])').count() == 0, 'Inline editable input remains')
                require(editor_count() == 0, 'Closed Home has visible typing area')
                expect(page.get_by_role('dialog', name='Create a post', exact=True)).to_have_count(0)
                button = invitation(); expect(button).to_have_attribute('type', 'button')
                require(button.get_attribute('aria-label') in ('Create a post', 'Continue your saved post draft'), 'Invitation accessible intent missing')
                require(button.locator('svg.lucide-plus').count() == 1, 'Invitation needs one plus glyph')
                expect(button.locator('svg.lucide-plus')).to_be_visible()
                require('What would you like to share, Aarav?' in button.inner_text(), 'Invitation prompt absent/changed')
                require(not re.search(r'\bContinue\b', card.inner_text()), 'Visible Continue remains')
                require('Type here, then continue to post.' not in card.inner_text(), 'Old typing helper remains')
                require(card.locator('.ff-composer-entry-continue,button[type="submit"]').count() == 0, 'Separate continue/publish action remains')
                avatar = card.locator('a[title="View Aarav Sharma profile"]')
                expect(avatar).to_be_visible(); require(avatar.count() == 1, 'Invitation avatar absent/duplicated')
                for name in ('Photo', 'Video', 'Audio', 'Poll', 'Live'):
                    expect(card.get_by_role('button', name=name, exact=True)).to_be_visible()
                data = button.evaluate('''el=>{const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}};
                  return {invitation:rect(el),plus:rect(el.querySelector('svg.lucide-plus')),prompt:rect(el.querySelector('span')),card:rect(el.closest('.ff-community-composer')),
                    viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};}''')
                require(data['documentWidth'] <= data['viewport'] + 1, 'Home overflow')
                for key in ('invitation', 'plus', 'prompt'):
                    r = data[key]; require(r['width'] > 0 and r['height'] > 0 and r['x'] >= -1 and r['right'] <= data['viewport'] + 1, key + ' clipped')
                require(data['plus']['x'] >= data['invitation']['x'] and data['plus']['right'] <= data['invitation']['right'] + 1, 'Plus outside invitation')
                require(data['scrollWidth'] <= data['clientWidth'] + 1, 'Invitation content overflow')
                require(data['invitation']['height'] <= 100 and data['card']['height'] <= 220, 'Entry no longer compact')
                return data

            def opened():
                dialog = page.get_by_role('dialog', name='Create a post', exact=True)
                expect(dialog).to_have_count(1); expect(dialog).to_be_visible()
                card = page.locator('.ff-community-composer')
                expect(card).to_be_hidden(); expect(card).to_have_attribute('hidden', ''); expect(card).to_have_css('display', 'none')
                expect(dialog.get_by_role('textbox', name='Post text', exact=True)).to_be_editable()
                require(editor_count() == 1, 'Full modal must be sole visible textarea/editor')
                return dialog

            def open_prompt():
                invitation().get_by_text('What would you like to share, Aarav?', exact=True).click()
                return opened()

            def close_empty(dialog):
                dialog.get_by_role('button', name='Close', exact=True).click()
                expect(dialog).to_have_count(0); closed()

            def initial():
                initialize(default=True)
                require(page.evaluate('localStorage.getItem("facingface-theme")') is None, 'Default white newly persisted')
                return {'defaultWhite': True, 'closed': closed(), 'screenshot': shot('closed-entry-white-1536')}

            def prompt_case():
                rows = []
                for width in WIDTHS:
                    initialize(width=width); data = closed(); dialog = open_prompt()
                    expect(dialog.get_by_role('textbox', name='Post text', exact=True)).to_have_value('')
                    close_empty(dialog)
                    if width in (390, 320):
                        data['screenshot'] = shot('closed-entry-white-' + str(width))
                    rows.append({'width': width, 'closedZeroEditors': True, 'promptOpensOneExistingModal': True, 'details': data})
                return rows

            def draft_case():
                rows = []
                for width in (1536, 390):
                    initialize(width=width)
                    seed = 'Synthetic unsent compact-entry QA draft.\nSeed before reload at ' + str(width) + 'px.'
                    page.evaluate('text=>localStorage.setItem("post_draft_home",text)', seed)
                    page.reload(wait_until='domcontentloaded'); settle('white'); closed()
                    expect(invitation()).to_have_attribute('aria-label', 'Continue your saved post draft')
                    expect(invitation().get_by_text('Draft', exact=True)).to_be_visible()
                    dialog = open_prompt(); full = dialog.get_by_role('textbox', name='Post text', exact=True)
                    expect(full).to_have_value(seed)
                    changed = seed + '\nEdited only in the existing modal.'
                    full.fill(changed)
                    page.wait_for_function('text=>localStorage.getItem("post_draft_home")===text', arg=changed)
                    page.reload(wait_until='domcontentloaded'); settle('white'); closed()
                    dialog = open_prompt(); full = dialog.get_by_role('textbox', name='Post text', exact=True)
                    expect(full).to_have_value(changed)
                    dialog.get_by_role('button', name='Close', exact=True).click()
                    confirm = page.get_by_role('alertdialog', name='Discard draft?', exact=True)
                    expect(confirm).to_be_visible(); require(editor_count() == 1, 'Discard prompt reveals duplicate editor')
                    expect(page.locator('.ff-community-composer')).to_be_hidden()
                    confirm.get_by_role('button', name='Keep editing', exact=True).click()
                    expect(confirm).to_have_count(0); expect(full).to_have_value(changed); opened()
                    evidence = shot('modal-synthetic-draft-white-' + str(width))
                    dialog.get_by_role('button', name='Close', exact=True).click()
                    expect(confirm).to_be_visible(); confirm.get_by_role('button', name='Discard', exact=True).click()
                    expect(dialog).to_have_count(0); expect(confirm).to_have_count(0)
                    page.wait_for_function('keys=>keys.every(k=>localStorage.getItem(k)===null)', arg=DRAFT_KEYS)
                    closed(); dialog = open_prompt(); expect(dialog.get_by_role('textbox', name='Post text', exact=True)).to_have_value(''); close_empty(dialog)
                    rows.append({'width': width, 'seededLocalStorageBeforeReload': True, 'modalAutosaveReloadReopenExact': True,
                                 'keepEditingRetainsTextAndHiddenEntry': True, 'discardSyntheticOnlyClearsDraftKeys': True,
                                 'emptyReopenAndSafeClose': True, 'screenshot': evidence})
                return rows

            def controls_case():
                initialize(); dialog = open_prompt()
                icons = {'Photo': 'image', 'Video': 'video', 'Audio': 'music', 'Poll': 'chart-no-axes-column', 'Live': 'radio', 'Doc': 'file-text'}
                rows = []
                for width in WIDTHS:
                    viewport(width)
                    for name, icon in icons.items():
                        button = dialog.locator('button').filter(has=page.locator('svg.lucide-' + icon))
                        expect(button).to_have_count(1); expect(button).to_be_visible()
                    for name in ('Post background color', 'Post'):
                        expect(dialog.get_by_role('button', name=name, exact=True)).to_be_visible()
                    expect(dialog.get_by_title('Schedule post', exact=True)).to_be_visible()
                    audience = dialog.get_by_role('button', name='Choose post audience', exact=True)
                    expect(audience).to_be_visible(); audience.click()
                    menu = page.get_by_role('menu', name='Post audience', exact=True)
                    for name in ('Public', 'Private'):
                        expect(menu.get_by_role('menuitemradio', name=re.compile('^' + name))).to_be_visible()
                    audience.click(); expect(menu).to_have_count(0)
                    require(editor_count() == 1, 'Control check duplicate editor')
                    require(page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Modal page overflow')
                    rows.append({'width': width, 'mediaColorSchedulePostVisible': True, 'publicPrivateOptionsVisibleOnly': True,
                                 'noToolsFilePickersAudienceSelectionsScheduleOrPublishClicked': True})
                close_empty(dialog); return rows

            def compact_matrix():
                initialize()
                def one(item):
                    theme, width = item
                    if width == WIDTHS[0]:
                        page.evaluate('theme=>localStorage.setItem("facingface-theme",theme)', theme); page.reload(wait_until='domcontentloaded')
                    viewport(width); settle(theme); data = closed(); button = invitation()
                    # Actual keyboard sequence: focus via DOM, Tab away, Shift+Tab back, Enter.
                    button.focus(); page.keyboard.press('Tab'); page.keyboard.press('Shift+Tab')
                    focus = button.evaluate('el=>{const s=getComputedStyle(el);return {active:el===document.activeElement,visible:el.matches(":focus-visible"),outline:s.outlineStyle,width:parseFloat(s.outlineWidth),shadow:s.boxShadow}}')
                    require(focus['active'] and focus['visible'] and ((focus['outline'] != 'none' and focus['width'] > 0) or focus['shadow'] != 'none'), 'Invitation keyboard focus indicator absent')
                    page.keyboard.press('Enter'); dialog = opened(); close_empty(dialog)
                    data['focus'] = focus; data['enterOpensSingleEditor'] = True
                    if (theme, width) == ('darkblue', 320):
                        data['screenshot'] = shot('closed-entry-darkblue-320')
                    return data
                return matrix([(t, w) for t in THEMES for w in WIDTHS], one)

            def profile_geometry():
                expect(page.locator('.ff-profile-cover-image')).to_be_visible()
                page.wait_for_function('()=>{const i=document.querySelector(".ff-profile-cover-image");return i?.complete && i.naturalWidth>0}')
                data = page.locator('.ff-profile-masthead').evaluate('''head=>{
                  const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}};
                  const pick=s=>head.querySelector(s),info=pick('.ff-profile-information'),s=getComputedStyle(info);
                  const nodes={cover:pick('.ff-profile-cover'),portrait:pick('.ff-profile-portrait'),intro:pick('.ff-profile-introduction'),name:pick('.ff-profile-name'),bio:pick('.ff-profile-bio'),meta:pick('.ff-profile-meta'),tools:pick('.ff-profile-cover-tools')};
                  return {rects:Object.fromEntries(Object.entries(nodes).map(([k,e])=>[k,e?rect(e):null])),innerInfoX:info.getBoundingClientRect().x+parseFloat(s.paddingLeft)+parseFloat(s.borderLeftWidth),innerInfoWidth:info.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight),
                    tools:[...nodes.tools.querySelectorAll('button')].map(el=>({text:el.innerText.trim(),label:el.getAttribute('aria-label'),rect:rect(el),display:getComputedStyle(el).display,visibility:getComputedStyle(el).visibility,opacity:getComputedStyle(el).opacity,nested:!!el.parentElement.closest('button,[role=button]')})),
                    stats:[...head.querySelectorAll('.ff-profile-stat')].map(el=>({value:el.firstElementChild.innerText,label:el.lastElementChild.innerText,size:parseFloat(getComputedStyle(el.firstElementChild).fontSize),weight:getComputedStyle(el.firstElementChild).fontWeight})),
                    viewport:innerWidth,documentWidth:document.documentElement.scrollWidth};}''')
                r = data['rects']; edge = r['cover']['bottom']; width = data['viewport']; tools = data['tools']
                require(len(tools) == 3 and [t['text'] for t in tools] == ['View photo', 'Adjust photo', 'Change Cover'], 'Three cover tools missing/changed')
                require(max(t['rect']['y'] for t in tools)-min(t['rect']['y'] for t in tools) <= 2, 'Cover tools wrapped/not same y')
                require(r['tools']['y'] >= edge - 1 and r['tools']['bottom'] <= r['intro']['y'] + 1, 'Tools not below cover and BEFORE intro/name/bio')
                require(r['portrait']['y'] < edge-8 and r['portrait']['bottom'] > edge+8, 'Avatar overlap lost')
                require(r['name']['y'] >= r['portrait']['bottom']-1, 'Name not below avatar')
                require(abs(r['intro']['x']-data['innerInfoX']) <= 2 and abs(r['intro']['width']-data['innerInfoWidth']) <= 2, 'Introduction not full inner width')
                require(abs(r['name']['width']-data['innerInfoWidth']) <= 2 and abs(r['bio']['width']-data['innerInfoWidth']) <= 2, 'Name/bio not full width')
                portrait = r['portrait']
                for tool in tools:
                    b = tool['rect']
                    require(b['x'] >= -1 and b['right'] <= width+1 and b['height'] >= 40 and b['width'] > 0, 'Cover tool clipped/small')
                    require(tool['display'] != 'none' and tool['visibility'] == 'visible' and float(tool['opacity']) > 0 and not tool['nested'], 'Cover tool invisible/nested')
                    intersects = min(b['right'], portrait['right']) > max(b['x'], portrait['x'])+1 and min(b['bottom'], portrait['bottom']) > max(b['y'], portrait['y'])+1
                    require(not intersects, 'Cover tool intersects portrait')
                if width >= 640:
                    require(r['tools']['x'] >= portrait['right']+6, 'Desktop cover tools not beside portrait')
                    require(r['tools']['y'] <= edge+40 and r['tools']['y'] < portrait['bottom'], 'Desktop tools not directly under cover/beside portrait')
                else:
                    require(r['tools']['y'] >= portrait['bottom']-1 and r['tools']['y']-portrait['bottom'] <= 32, 'Mobile row not first available row below overlapping portrait')
                    require(abs(r['tools']['x']-data['innerInfoX']) <= 2 and abs(r['tools']['width']-data['innerInfoWidth']) <= 2, 'Mobile three-tool row not full width')
                    require(r['intro']['y']-r['tools']['bottom'] <= 32, 'Mobile cover row separated from introduction')
                require(data['documentWidth'] <= width+1, 'Profile overflow')
                expected = guard['stats101']
                require([s['value'] for s in data['stats']] == [str(expected[k]) for k in ('postCount', 'followerCount', 'followingCount')], 'Counts changed')
                require([s['label'] for s in data['stats']] == ['Posts', 'Followers', 'Fol.ing'], 'Count labels changed')
                require(all(s['size'] == (16 if width >= 640 else 15) and s['weight'] == '700' for s in data['stats']), 'Small count sizing lost')
                return data

            def profile_matrix():
                initialize(path='/profile/101')
                def one(item):
                    theme, width = item
                    if width == WIDTHS[0]:
                        page.evaluate('theme=>localStorage.setItem("facingface-theme",theme)', theme); page.reload(wait_until='domcontentloaded')
                    viewport(width); settle(theme); data = profile_geometry()
                    if (theme, width) in (('white', 1536), ('white', 390), ('white', 320), ('darkblue', 320)):
                        data['screenshot'] = shot('profile-cover-row-' + theme + '-' + str(width))
                    return data
                return matrix([(t, w) for t in THEMES for w in WIDTHS], one)

            def profile_controls():
                rows = []
                for width in WIDTHS:
                    initialize(width=width, path='/profile/101'); profile_geometry()
                    before = profile_record(101); position = page.locator('.ff-profile-cover-image').evaluate('el=>getComputedStyle(el).objectPosition')
                    page.get_by_role('button', name='Open cover photo viewer', exact=True).click()
                    lightbox = page.get_by_role('dialog', name='Image lightbox', exact=True)
                    expect(lightbox).to_be_visible(); lightbox.get_by_role('button', name='Close', exact=True).click(); expect(lightbox).to_have_count(0)
                    page.get_by_role('button', name='Adjust cover photo', exact=True).click()
                    adjust = page.get_by_role('dialog', name='Adjust cover photo', exact=True)
                    expect(adjust).to_be_visible(); expect(adjust.get_by_role('slider', name='Vertical photo position', exact=True)).to_be_visible()
                    expect(adjust.get_by_role('button', name='Save Cover', exact=True)).to_be_visible()  # NEVER click.
                    adjust.get_by_role('button', name='Cancel', exact=True).click(); expect(adjust).to_have_count(0)
                    require(page.locator('.ff-profile-cover-image').evaluate('el=>getComputedStyle(el).objectPosition') == position, 'Adjust Cancel changed framing')
                    page.get_by_role('button', name='Edit Profile', exact=True).click()
                    expect(page.get_by_role('textbox', name='Your name', exact=True)).to_be_visible()
                    expect(page.get_by_role('textbox', name='Your bio', exact=True)).to_be_visible()
                    page.get_by_role('button', name='Cancel profile edits', exact=True).click()
                    expect(page.locator('.ff-profile-name')).to_have_text(before['name'])
                    require(profile_record(101) == before, 'View/Adjust/Edit Cancel changed profile fixture')
                    rows.append({'width': width, 'viewOpenCloseAdjustCancelEditCancel': True, 'changeCoverUploadSaveNeverClicked': True})
                for user_id in (102, 103):
                    initialize(path='/profile/' + str(user_id), width=390)
                    for name in ('Adjust cover photo', 'Edit Profile', 'Add cover photo', 'Change cover photo'):
                        expect(page.get_by_role('button', name=name, exact=True)).to_have_count(0)
                    if user_id == 102:
                        expect(page.get_by_role('button', name='Open cover photo viewer', exact=True)).to_be_visible()
                        expect(page.locator('.ff-profile-cover-tools button')).to_have_count(1)
                    else:
                        expect(page.locator('.ff-profile-cover-image,.ff-profile-cover-tools button')).to_have_count(0)
                        expect(page.get_by_role('button', name='Open cover photo viewer', exact=True)).to_have_count(0)
                    rows.append({'userId': user_id, 'ownerControlsAbsent': True, 'blankCover': user_id == 103})
                return rows

            def audit():
                require(not forbidden, 'Forbidden attempts: ' + json.dumps(forbidden))
                require(all(e['method'] in ('GET', 'HEAD') and is_local_url(e['url']) and route_decision(e['url'], e['method'], e['resourceType']) == 'forward' for e in forwarded), 'Unsafe forwarded resource')
                require({str(i): profile_record(i) for i in (101, 102, 103)} == guard['profiles'], 'Sample profile fields changed')
                require(not errors, 'Page errors: ' + str(errors))
                return {'forwardedMutations': 0, 'coverCropYWrites': 0, 'ambientWritesForwarded': 0,
                        'ambientBrowserFulfilled': len(ambient), 'websocketConnections': 0, 'allProfilesUnchanged': True,
                        'filePickerPublishUploadAuthLiveCalls': 0, 'forwardedReads': len(forwarded), 'blocked': len(blocked),
                        'noResidentServerStarted': True, 'sourceGuardRecheck': source_contracts(readiness=True)}

            try:
                record('sample-preflight-and-default-white', initial, shot)
                record('compact-closed-entry-prompt-click', prompt_case, shot)
                record('draft-seed-autosave-reload-keep-editing-discard', draft_case, shot)
                record('full-editor-existing-control-visibility', controls_case, shot)
                record('compact-six-themes-three-widths-keyboard', compact_matrix, shot)
                record('cover-row-six-themes-three-widths', profile_matrix, shot)
                record('owner-other-blank-cover-view-adjust-edit-cancel', profile_controls, shot)
                record('network-no-mutations', audit, shot)
                if 'network-no-mutations' not in selected:
                    report['mandatoryNetworkAudit'] = audit()
            finally:
                try:
                    page.evaluate('keys=>{for(const key of keys)localStorage.removeItem(key)}', DRAFT_KEYS)
                except Exception:
                    pass
                context.close(); browser.close()
    except Exception as exc:
        report['suiteException'] = str(exc)
        if not report['browserLaunched']:
            report['preBrowserBlocker'] = str(exc)
        print('SUITE BLOCKED:', exc, flush=True)
    finally:
        signal.alarm(0); signal.signal(signal.SIGALRM, previous_alarm)
        report['finishedAt'] = datetime.now(timezone.utc).isoformat(); save()
    return 0 if report['complete'] and not report['failed'] and not forbidden and not report.get('suiteException') else 1


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('cases', nargs='*', choices=CASES)
    parser.add_argument('--self-check', action='store_true', help='Offline syntax/safety/source guards only; no browser or HTTP')
    parser.add_argument('--list', action='store_true')
    parser.add_argument('--run', action='store_true', help='Run ONLY after explicit parent GO; never starts a server')
    parser.add_argument('--evidence-label', help='New evidence subdirectory for a separately authorized additional/subset run')
    args = parser.parse_args()
    require(sum((args.self_check, args.list, args.run)) <= 1, 'Select only one mode')
    if args.evidence_label:
        require(re.fullmatch(r'[a-z0-9][a-z0-9-]{0,70}', args.evidence_label), 'Unsafe evidence label')
    if args.self_check:
        sys.exit(offline_check(args.evidence_label))
    elif args.list:
        print('\n'.join(CASES))
    elif args.run:
        sys.exit(main(tuple(dict.fromkeys(args.cases)) if args.cases else CASES, args.evidence_label))
    else:
        parser.print_help()

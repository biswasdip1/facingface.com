#!/usr/bin/env python3
"""Bounded theme QA for the isolated sample harness; NEVER production.

Parent-run only, after the implementation is ready:
    node qa/preview.mjs                      # existing harness, separate terminal
    python3 qa/theme_checks.py               # 20 focused cases, not a feature audit
    python3 qa/theme_checks.py palette-red   # optional named-case rerun

Requires Python Playwright and /usr/bin/chromium. No backend, real accounts,
native actions, submissions, or user-reference image reads. Only local sample
GETs and fixture auth.logout are allowed. Browser execution is intentionally
not performed while this script is being authored.

New evidence: qa/results/themes-2026-12-05/browser-results.json and
qa/screenshots/themes-2026-12-05/. Existing readability/font evidence (39
historical cases) is preserved in its own directory and is NOT rerun or
represented as fresh by this suite. This is Chromium/sample UI evidence,
not a full accessibility, native-device, or cross-browser audit.
"""

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent
BASE = 'http://127.0.0.1:3000'  # Deliberately fixed; no production URL override.
OUT = ROOT / 'results' / 'themes-2026-12-05'
SHOTS = ROOT / 'screenshots' / 'themes-2026-12-05'
SELECTED = set(sys.argv[1:])
THEMES = {
    'white': 'White theme',
    'lightblue': 'Light Blue theme',
    'beige': 'Soft Beige theme',
    'lightdark': 'Light Dark theme',
    'darkblue': 'Dark Blue theme',
    'red': 'Red theme',
}
EXPECTED = {
    'white': {'canvas': '#ffffff', 'card': '#ffffff'},
    'darkblue': {'canvas': '#0b1424', 'card': '#14243a'},
    'red': {'canvas': '#fff3f4', 'card': '#ffffff', 'brand': '#c51c2c'},
}
TOKEN_NAMES = ['canvas', 'card', 'ink', 'muted', 'brand', 'brand-soft']
checks, errors, blocked_requests, screenshots = [], [], [], []


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def rgb(css_color):
    """Parse browser-normalized opaque sRGB colors, without a CSS dependency."""
    value = css_color.strip().lower()
    if re.fullmatch(r'#[0-9a-f]{3}', value):
        value = '#' + ''.join(channel * 2 for channel in value[1:])
    if re.fullmatch(r'#[0-9a-f]{6}', value):
        return tuple(int(value[i:i + 2], 16) for i in (1, 3, 5))
    match = re.fullmatch(r'rgba?\(([^)]+)\)', value)
    require(match is not None, 'Unsupported/non-sRGB computed color: ' + value)
    parts = [part for part in re.split(r'[,\s/]+', match.group(1)) if part]
    require(len(parts) in (3, 4), 'Invalid computed color: ' + value)
    if len(parts) == 4:
        require(float(parts[3]) == 1, 'Contrast needs an opaque color: ' + value)
    return tuple(float(part) for part in parts[:3])


def hex_color(value):
    return '#' + ''.join(f'{round(channel):02x}' for channel in rgb(value))


def luminance(value):
    channels = [channel / 255 for channel in rgb(value)]
    linear = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in channels]
    return sum(v * weight for v, weight in zip(linear, [.2126, .7152, .0722]))


def contrast(foreground, background):
    low, high = sorted([luminance(foreground), luminance(background)])
    return (high + .05) / (low + .05)


def record(name, run):
    if SELECTED and name not in SELECTED:
        return
    try:
        checks.append({'case': name, 'pass': True, 'details': run()})
    except Exception as exc:
        checks.append({'case': name, 'pass': False, 'details': str(exc)[:4000]})
    print(name, 'PASS' if checks[-1]['pass'] else 'FAIL', flush=True)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    SHOTS.mkdir(parents=True, exist_ok=True)
    # Verify the sample fixture before launching Chromium or clicking anything.
    with urlopen(BASE + '/__preview__/status', timeout=10) as response:
        status = json.load(response)
    require(status.get('sampleOnly') is True, 'Refusing a non-sample server')
    require(status.get('liveBackendConnected') is False, 'Refusing a connected live backend')
    record('sample-harness-guard', lambda: status)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
        context = browser.new_context(viewport={'width': 1536, 'height': 1050}, device_scale_factor=1)

        def local_sample_only(route):
            request = route.request
            parsed = urlparse(request.url)
            if parsed.scheme in ('http', 'https') and parsed.netloc != '127.0.0.1:3000':
                blocked_requests.append({'url': request.url, 'reason': 'external request blocked'})
                route.abort()
                return
            if request.method not in ('GET', 'HEAD'):
                fixture_logout = parsed.path == '/api/trpc/auth.logout'
                if not fixture_logout:
                    blocked_requests.append({'url': request.url, 'method': request.method,
                                             'reason': 'non-logout mutation blocked'})
                    route.abort()
                    return
            route.continue_()

        context.route('**/*', local_sample_only)
        page = context.new_page()
        page.set_default_timeout(12000)
        page.set_default_navigation_timeout(60000)
        page.on('pageerror', lambda error: errors.append(str(error)))

        def go(route='/'):
            page.goto(BASE + route, wait_until='networkidle')

        def viewport(width):
            page.set_viewport_size({'width': width, 'height': 1050 if width >= 640 else 950})

        def wait_theme(theme, member=True):
            # ThemeModeProvider and CommunityDesignScope apply through effects.
            page.wait_for_function('''({theme, member}) => {
              const root = document.documentElement;
              const active = [...root.classList].filter(c => c.startsWith('theme-'));
              return active.length === 1 && active[0] === 'theme-' + theme &&
                (member ? root.dataset.ffExperience === 'member' : !root.dataset.ffExperience);
            }''', arg={'theme': theme, 'member': member})
            if member:
                expect(page.locator('.post-card').first).to_be_visible()

        def saved_theme(theme):
            page.evaluate('(theme) => localStorage.setItem("facingface-theme", theme)', theme)
            go('/__preview__/member')
            wait_theme(theme)

        def open_menu():
            trigger = page.locator('button[aria-label="Account, settings and more navigation"]:visible').first
            if trigger.get_attribute('aria-expanded') != 'true':
                trigger.click()
            expect(trigger).to_have_attribute('aria-expanded', 'true')
            menu = page.locator('.ff-account-menu:visible')
            expect(menu).to_be_visible()
            return menu

        def close_menu():
            if page.locator('.ff-account-menu:visible').count():
                page.keyboard.press('Escape')
                expect(page.locator('.ff-account-menu:visible')).to_have_count(0)

        def select_theme(theme):
            menu = open_menu()
            button = menu.locator(f'button[title="{THEMES[theme]}"]')
            expect(button).to_have_count(1)
            button.scroll_into_view_if_needed()
            expect(button).to_be_visible()
            expect(button).to_have_attribute('aria-label', THEMES[theme])
            button.click()
            wait_theme(theme)
            expect(button).to_have_attribute('aria-pressed', 'true')
            expect(menu.locator('button[title$=" theme"][aria-pressed="true"]')).to_have_count(1)
            require(page.evaluate('localStorage.getItem("facingface-theme")') == theme,
                    'Theme selection did not persist in localStorage')
            close_menu()

        def measure():
            return page.evaluate('''names => {
              const root = document.documentElement;
              const main = document.querySelector('main.ff-mobile-page-content');
              const card = document.querySelector('.post-card');
              const style = getComputedStyle(root);
              const colors = {}, raw = {};
              for (const name of names) {
                raw[name] = style.getPropertyValue('--ff-' + name).trim();
                const probe = document.createElement('span');
                probe.style.color = 'var(--ff-' + name + ')';
                document.body.append(probe);
                colors[name] = getComputedStyle(probe).color;
                probe.remove();
              }
              return {colors, raw, viewport: innerWidth,
                scrollWidth: document.documentElement.scrollWidth,
                bodyScrollWidth: document.body.scrollWidth,
                member: root.dataset.ffExperience,
                classes: [...root.classList].filter(c => c.startsWith('theme-')),
                bodyBackground: getComputedStyle(document.body).backgroundColor,
                appBackground: main ? getComputedStyle(main.parentElement).backgroundColor : null,
                mainBackground: main ? getComputedStyle(main).backgroundColor : null,
                cardBackground: card ? getComputedStyle(card).backgroundColor : null};
            }''', TOKEN_NAMES)

        def shot(name):
            path = SHOTS / (name + '.png')
            page.screenshot(path=str(path), full_page=False)
            screenshots.append(str(path))
            return str(path)

        go('/__preview__/member')
        expect(page.locator('.post-card').first).to_be_visible()
        saved_theme('red')

        def selectable(theme):
            viewport(1536)
            # Start from a different mode even for isolated named-case reruns.
            saved_theme('darkblue' if theme != 'darkblue' else 'red')
            page.evaluate('document.documentElement.classList.add("theme-black", "theme-brown")')
            select_theme(theme)
            before = measure()
            page.reload(wait_until='networkidle')
            wait_theme(theme)
            after = measure()
            require(after['classes'] == ['theme-' + theme], 'Previous theme classes survived reload')
            return {'title': THEMES[theme], 'beforeReload': before, 'afterReload': after,
                    'legacyClassesRemoved': True, 'selectedThroughAccountMenu': True}

        for theme in THEMES:
            record('select-and-reload-' + theme, lambda theme=theme: selectable(theme))

        def palette(theme):
            viewport(1536)
            saved_theme(theme)
            data = measure()
            data['screenshot'] = shot('feed-' + theme + '-1536')
            for token, expected in EXPECTED[theme].items():
                require(hex_color(data['colors'][token]) == expected,
                        f'{theme} computed --ff-{token}: {data}')
            for surface in ('bodyBackground', 'appBackground'):
                require(hex_color(data[surface]) == EXPECTED[theme]['canvas'],
                        f'{theme} actual {surface} does not match its canvas: {data}')
            require(hex_color(data['cardBackground']) == EXPECTED[theme]['card'],
                    f'{theme} actual post card does not match its token: {data}')
            if theme == 'darkblue':
                require(all(hex_color(value) != '#1976d2' for value in data['colors'].values()),
                        'Old Facebook blue survives in the computed member palette')
            if theme == 'red':
                asset = page.locator('main.ff-mobile-page-content').evaluate('''async el => {
                  const style = getComputedStyle(el, '::before');
                  const match = style.backgroundImage.match(/url\\(["']?([^"')]+)["']?\\)/);
                  const result = {backgroundImage: style.backgroundImage, content: style.content,
                    opacity: Number(style.opacity), pointerEvents: style.pointerEvents};
                  if (!match) return {...result, loaded: false};
                  const url = new URL(match[1], location.href).href;
                  const loaded = await new Promise(resolve => {
                    const image = new Image();
                    const timer = setTimeout(() => resolve({loaded: false, timeout: true}), 8000);
                    image.onload = () => {clearTimeout(timer); resolve({loaded: image.naturalWidth > 0,
                      naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight});};
                    image.onerror = () => {clearTimeout(timer); resolve({loaded: false});};
                    image.src = url;
                  });
                  return {...result, url, ...loaded};
                }''')
                data['decorativeAsset'] = asset
                require(asset['loaded'], 'Red decorative pseudo-element asset failed to load: ' + str(asset))
                require(urlparse(asset['url']).path == '/theme-assets/facingface-red-brand-reference.png',
                        'Red decoration must use the non-reserved theme-assets URL: ' + str(asset))
                require(asset['content'] != 'none' and 0 < asset['opacity'] < .15,
                        'Red background decoration missing or overwhelms text: ' + str(asset))
                require(asset['pointerEvents'] == 'none', 'Decoration can intercept member controls')
            return data

        for theme in EXPECTED:
            record('palette-' + theme, lambda theme=theme: palette(theme))

        def responsive(width):
            viewport(width)
            results = {}
            for theme in ('white', 'red', 'darkblue'):
                saved_theme(theme)
                data = measure()
                if width in (1536, 390):
                    data['feedScreenshot'] = shot(f'feed-{theme}-{width}')
                require(data['scrollWidth'] <= width + 1 and data['bodyScrollWidth'] <= width + 1,
                        'Member document horizontal overflow: ' + str(data))
                menu = open_menu()
                choices = menu.locator('button[title$=" theme"]')
                expect(choices).to_have_count(6)
                require(sorted(choices.evaluate_all('xs => xs.map(x => x.title)')) == sorted(THEMES.values()),
                        'Account dropdown does not contain exactly the six requested theme titles')
                rows = []
                for title in THEMES.values():
                    button = menu.locator(f'button[title="{title}"]')
                    button.scroll_into_view_if_needed()
                    expect(button).to_be_visible()
                    item = button.evaluate('''el => {
                      const r = el.getBoundingClientRect(), m = el.closest('.ff-account-menu').getBoundingClientRect();
                      return {title: el.title, label: el.innerText.trim(), font: parseFloat(getComputedStyle(el).fontSize),
                        x: r.x, y: r.y, right: r.right, bottom: r.bottom,
                        client: el.clientWidth, scroll: el.scrollWidth, height: r.height,
                        insideMenu: r.x >= m.x && r.right <= m.right && r.y >= m.y && r.bottom <= m.bottom};
                    }''')
                    require(bool(item['label']), 'Missing theme swatch label, including wrapped Red: ' + str(item))
                    require(item['font'] >= 13 and item['height'] >= 32, 'Theme choice unreadable: ' + str(item))
                    require(item['scroll'] <= item['client'] + 1 and item['insideMenu'], 'Clipped theme choice: ' + str(item))
                    require(item['x'] >= -1 and item['right'] <= width + 1, 'Theme choice outside viewport: ' + str(item))
                    rows.append(item)
                menu_data = menu.evaluate('''el => {const r=el.getBoundingClientRect(); return {
                  x:r.x, right:r.right, bottom:r.bottom, client:el.clientWidth, scroll:el.scrollWidth,
                  viewportHeight:innerHeight, documentWidth:document.documentElement.scrollWidth};}''')
                data['menu'], data['choices'] = menu_data, rows
                if width in (1536, 390):
                    data['menuScreenshot'] = shot(f'account-menu-{theme}-{width}')
                require(menu_data['x'] >= -1 and menu_data['right'] <= width + 1, 'Dropdown outside viewport')
                require(menu_data['bottom'] <= menu_data['viewportHeight'] + 1, 'Dropdown below viewport')
                require(menu_data['scroll'] <= menu_data['client'] + 1 and menu_data['documentWidth'] <= width + 1,
                        'Dropdown creates horizontal overflow: ' + str(menu_data))
                close_menu()
                results[theme] = data
            return results

        for width in (1536, 390, 320):
            record(f'responsive-six-choice-menu-{width}', lambda width=width: responsive(width))

        def typography(theme):
            results = {}
            for width in (1536, 390):
                viewport(width)
                saved_theme(theme)
                menu = open_menu()
                menu_link = menu.locator('a[href="/notifications"]').first
                expect(menu_link).to_be_visible()
                sizes = {'menuNormalText': menu_link.evaluate('el => parseFloat(getComputedStyle(el).fontSize)')}
                close_menu()
                sizes['postBody'] = page.locator('.ff-post-body').first.evaluate('el => parseFloat(getComputedStyle(el).fontSize)')
                card = page.locator('.post-card').first
                card.get_by_role('button', name='Show comments', exact=True).click()
                comment = card.get_by_text('That view never gets old. Thank you for sharing a little calm with us.', exact=True)
                expect(comment).to_be_visible()
                sizes['commentBody'] = comment.evaluate('el => parseFloat(getComputedStyle(el).fontSize)')
                comment_input = card.get_by_placeholder('Write a comment…', exact=True)
                expect(comment_input).to_be_visible()
                sizes['commentInput'] = comment_input.evaluate('el => parseFloat(getComputedStyle(el).fontSize)')
                page.get_by_role('button', name='Create a post', exact=True).click()
                dialog = page.get_by_role('dialog', name='Create a post', exact=True)
                expect(dialog).to_be_visible()
                field = dialog.get_by_role('textbox', name='Post text')
                sizes['composerText'] = field.evaluate('el => parseFloat(getComputedStyle(el).fontSize)')
                # Do not fill, submit, publish, react, upload or invoke native APIs.
                # The accumulated readability handoff specifies 16px core text/
                # editable fields, and 14px supporting comment copy; do not
                # change working application fonts to satisfy a wrong oracle.
                minimums = {name: (14 if name == 'commentBody' else 16) for name in sizes}
                for name, size in sizes.items():
                    require(size >= minimums[name], f'{theme}/{width} {name} shrank below its retained {minimums[name]}px minimum: {sizes}')
                results[str(width)] = {'sizes': sizes, 'requiredMinimums': minimums}
                page.keyboard.press('Escape')
                # Fresh fixture navigation also safely closes a non-Escape composer.
                go('/__preview__/member')
                wait_theme(theme)
            return results

        for theme in ('white', 'red', 'darkblue'):
            record('normal-16px-typography-' + theme, lambda theme=theme: typography(theme))

        def computed_contrast():
            viewport(1536)
            palettes, ratios = {}, {}
            for theme in THEMES:
                saved_theme(theme)
                colors = measure()['colors']
                palettes[theme] = colors
                ratios[theme] = {}
                for foreground in ('ink', 'muted', 'brand'):
                    for background in ('card', 'canvas', 'brand-soft'):
                        ratio = contrast(colors[foreground], colors[background])
                        ratios[theme][foreground + '/' + background] = round(ratio, 4)
                        require(ratio >= 4.5, f'{theme}: normal-text {foreground}/{background} = {ratio:.4f}:1 < 4.5:1; {colors}')
            return {'computedPalettes': palettes, 'contrastRatios': ratios,
                    'minimum': min(value for theme in ratios.values() for value in theme.values()),
                    'normalTextThreshold': 4.5,
                    'note': '54 opaque computed token pairs. The prior five-theme 4.82 minimum was historical card/canvas evidence, not a fresh result.'}

        record('computed-wcag-normal-text-all-six-themes', computed_contrast)

        def visitor(theme):
            results = {}
            for width in (1536, 390):
                viewport(width)
                saved_theme(theme)
                if theme == 'red' and width == 1536:
                    # This is the fixture-only logout path; no real authentication.
                    # Desktop deliberately keeps this control in the header,
                    # whereas the mobile account flyout includes its own copy.
                    close_menu()
                    page.locator('button[aria-label="Sign out"]:visible').first.click()
                    expect(page.locator('#landing-auth')).to_be_visible()
                    require(any(cookie['name'] == 'ff_preview_guest' and cookie['value'] == '1'
                                for cookie in context.cookies()), 'Fixture logout did not set the visitor cookie')
                go('/__preview__/visitor')
                wait_theme(theme, member=False)
                expect(page.locator('#landing-auth')).to_be_visible()
                require(page.locator('.ff-community-header').count() == 0, 'Member header leaked into guest landing')
                data = page.locator('#landing-auth').evaluate('''el => {
                  // Landing.tsx uses styles.page on the div directly enclosing main.
                  const root = el.closest('main').parentElement, style = getComputedStyle(root);
                  const names = ['bg','text','muted','border','soft','field','card','panel','line','accent'];
                  return {tokens:Object.fromEntries(names.map(n => [n, style.getPropertyValue('--l-' + n).trim()])),
                    background:style.backgroundColor, image:style.backgroundImage, color:style.color,
                    viewport:innerWidth, scrollWidth:document.documentElement.scrollWidth,
                    member:document.documentElement.dataset.ffExperience ?? null,
                    savedTheme:localStorage.getItem('facingface-theme')};
                }''')
                require(data['member'] is None and data['savedTheme'] == theme, 'Guest member scope or saved preference changed: ' + str(data))
                require(hex_color(data['tokens']['bg']) == '#f1f6fc' and hex_color(data['tokens']['accent']) == '#245f89',
                        'Visitor landing did not keep its blue palette: ' + str(data))
                require(hex_color(data['background']) == '#f1f6fc', 'Guest actual page background is not blue')
                require(data['scrollWidth'] <= width + 1, 'Visitor horizontal overflow')
                baseline = visitor_baselines.setdefault(width, data)
                require(data['tokens'] == baseline['tokens'] and data['image'] == baseline['image'] and data['color'] == baseline['color'],
                        'Saved member theme altered the visitor palette: ' + str(data))
                results[str(width)] = data
            go('/__preview__/member')
            wait_theme(theme)
            return results

        visitor_baselines = {}
        for theme in ('red', 'darkblue', 'white'):
            record('visitor-blue-isolation-saved-' + theme, lambda theme=theme: visitor(theme))

        # Always return the sample fixture to member view, including on case failures.
        try:
            go('/__preview__/member')
            page.wait_for_function('document.documentElement.dataset.ffExperience === "member"')
        finally:
            context.close()
            browser.close()


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        errors.append('Suite setup/cleanup: ' + str(exc))
        print(errors[-1], file=sys.stderr, flush=True)
    OUT.mkdir(parents=True, exist_ok=True)
    report_path = OUT / 'browser-results.json'
    if SELECTED and report_path.exists():
        previous = json.loads(report_path.read_text())
        updates = {check['case']: check for check in checks}
        checks = [updates.pop(check['case'], check) for check in previous.get('checks', [])] + list(updates.values())
        errors = previous.get('pageErrors', []) + errors
        screenshots = previous.get('screenshots', []) + screenshots
    report = {'generatedAt': datetime.now(timezone.utc).isoformat(), 'checks': checks,
              'pageErrors': errors, 'blockedRequests': blocked_requests,
              'screenshots': sorted(set(screenshots)), 'selectedCases': sorted(SELECTED),
              'note': 'Fresh local sample-only theme cases. Historical 39 readability/font cases remain separate and untouched. No live backend, real accounts, native actions, reference-image reads, or full feature audit.'}
    report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n')
    print(json.dumps({'passed': sum(check['pass'] for check in checks),
                      'failed': [check for check in checks if not check['pass']],
                      'pageErrors': errors, 'report': str(report_path)}, indent=2, ensure_ascii=False), flush=True)
    if errors or any(not check['pass'] for check in checks) or not checks:
        raise SystemExit(1)

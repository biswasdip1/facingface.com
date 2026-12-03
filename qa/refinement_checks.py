"""Focused follow-up layout checks. Fixture-only; never run against production.
Run node qa/preview.mjs, then python3 qa/refinement_checks.py.
"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'results'
checks = []
errors = []

def require(ok, message):
    if not ok:
        raise AssertionError(message)

def record(name, run):
    try:
        checks.append({'case': name, 'pass': True, 'details': run()})
    except Exception as error:
        checks.append({'case': name, 'pass': False, 'details': str(error)[:1200]})
    print(name, 'PASS' if checks[-1]['pass'] else 'FAIL', flush=True)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':1440, 'height':1050})
    page.set_default_timeout(7000)
    page.set_default_navigation_timeout(45000)
    page.on('pageerror', lambda error: errors.append(str(error)))

    def go(route='/'):
        page.goto('http://127.0.0.1:3000'+route, wait_until='networkidle')
        page.wait_for_timeout(150)

    def rect(selector):
        return page.locator(selector).first.bounding_box()

    def overflow():
        size = page.evaluate('({viewport:innerWidth, scrollWidth:document.documentElement.scrollWidth})')
        require(size['scrollWidth'] <= size['viewport'], 'Horizontal overflow: '+str(size))
        return size

    for width in [1024, 1280, 1440, 1536, 1920]:
        def feed(width=width):
            page.set_viewport_size({'width':width, 'height':1050})
            go('/')
            data = overflow()
            main = rect('.ff-feed-main')
            data['feedWidth'] = main['width']
            if width >= 1280:
                news = rect('.ff-home-news-column')
                data['newsWidth'] = news['width']
                require(news['width'] == (360 if width >= 1536 else 320), str(data))
                require(page.locator('.ff-news-item').count() == 4, 'Representative sample news missing')
                require(main['x']+main['width'] < news['x'], 'Feed and news overlap')
            if width == 1440:
                require(main['width'] >= 780, 'Main feed has not opened up: '+str(data))
            if width == 1920:
                require(main['width'] >= 860, 'Wide-screen main feed remains constrained: '+str(data))
            return data
        record('wider-feed-news-'+str(width), feed)

    for width in [1280, 1536, 1920]:
        for route, label in [('/profile', 'own'), ('/profile/102', 'other')]:
            def large_profile(width=width, route=route):
                page.set_viewport_size({'width':width, 'height':1050})
                go(route)
                return overflow()
            record('profile-'+label+'-wide-'+str(width), large_profile)

    for width in [320, 390, 768, 1440]:
        def viewers(width=width):
            page.set_viewport_size({'width':width, 'height':1050})
            go('/profile')
            panel = page.locator('.ff-profile-masthead .ff-profile-viewers')
            expect(panel).to_be_visible()
            require(page.locator('.ff-profile-viewers').count() == 1, 'Viewer block duplicated')
            avatar = rect('.ff-profile-portrait')
            block = panel.bounding_box()
            require(block['y'] >= avatar['y']+avatar['height']-1, 'Viewer block is not below portrait')
            require(block['y']-(avatar['y']+avatar['height']) <= 28, 'Too much space below portrait')
            require(abs((block['x']+block['width']/2)-(avatar['x']+avatar['width']/2)) <= 30, 'Viewer block is not aligned under portrait')
            links = panel.locator('a[href^="/profile/"]')
            require(links.count() == 4, 'Recent viewer profile links lost')
            first = links.nth(0).bounding_box()
            second = links.nth(1).bounding_box()
            require(second['x'] < first['x']+first['width'], 'Viewer thumbnails do not form an overlapping pile')
            for name in ['Maya Gurung', 'Suman Rai', 'Nisha Thapa', 'Rohan Shrestha']:
                require(panel.get_by_role('link', name=name, exact=False).count() == 1, 'Missing accessible viewer name: '+name)
            return {**overflow(), 'portrait':avatar, 'viewerBlock':block, 'recentLinks':links.count()}
        record('viewers-directly-under-photo-'+str(width), viewers)

    page.set_viewport_size({'width':1440, 'height':1050})
    def cover():
        go('/profile')
        cover = page.get_by_role('button', name='View cover photo', exact=True)
        box = cover.bounding_box()
        require(box['width'] >= 460 and box['height'] >= 220, 'Cover is still a small thumbnail: '+str(box))
        image = cover.locator('img')
        require(image.evaluate('(x)=>getComputedStyle(x).objectFit') == 'cover', 'Cover fit lost')
        require('50%' in image.get_attribute('style'), 'Saved vertical crop not applied')
        expect(page.get_by_role('button', name='Change cover photo', exact=True)).to_be_visible()
        cover.focus()
        page.keyboard.press('Enter')
        expect(page.get_by_role('dialog')).to_be_visible()
        page.keyboard.press('Escape')
        return {'cover':box, 'keyboardViewerOpened':True, 'savedCropY':50}
    record('larger-cover-saved-crop-and-keyboard-view', cover)

    def other_private():
        go('/profile/102')
        require(page.locator('.ff-profile-viewers').count() == 0, 'Private viewer summary leaked')
        require(page.get_by_role('button', name='Change cover photo', exact=True).count() == 0, 'Owner cover control leaked')
        expect(page.get_by_role('button', name='View cover photo', exact=True)).to_be_visible()
        return {'privateViewersRendered':False, 'ownerCoverControlRendered':False}
    record('other-profile-viewer-and-cover-privacy', other_private)

    def no_cover():
        go('/profile/103')
        expect(page.get_by_text('No cover photo yet', exact=True)).to_be_visible()
        require(page.get_by_role('button', name='Add cover photo', exact=True).count() == 0, 'Other-profile add-cover leaked')
        return overflow()
    record('other-profile-without-cover', no_cover)

    def sparse_profile():
        go('/profile/104')
        expect(page.locator('.ff-profile-name')).to_contain_text('Nisha Thapa')
        require(page.locator('.ff-profile-bio').count() == 0, 'Unexpected sample bio')
        return {**overflow(), 'mastheadHeight':rect('.ff-profile-masthead')['height']}
    record('profile-without-bio', sparse_profile)
    browser.close()

report = {'checks':checks, 'pageErrors':errors, 'note':'Follow-up refinement checks against fixture-only React preview. No production/physical-device verification.'}
(OUT / 'refinement-browser-results.json').write_text(json.dumps(report, indent=2)+'\n')
print(json.dumps({'passed':sum(item['pass'] for item in checks), 'failed':[item for item in checks if not item['pass']], 'pageErrors':errors}, indent=2))
if errors or any(not item['pass'] for item in checks):
    raise SystemExit(1)

"""Readability regression QA on the isolated local sample harness only.
Requires Python Playwright + /usr/bin/chromium, not production dependencies.
Run node qa/preview.mjs, then python3 qa/readability_checks.py.
Zoom cases model CSS viewport reflow; font cases separately increase root text size.
This does not verify Safari/WebKit, native shells or a browser toolbar zoom control.
"""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'results' / 'readability-2026-12-05'
SHOTS = ROOT / 'screenshots' / 'readability-2026-12-05'
OUT.mkdir(parents=True, exist_ok=True)
SHOTS.mkdir(parents=True, exist_ok=True)
BASE = 'http://127.0.0.1:3000'
checks, errors = [], []
SELECTED = set(sys.argv[1:])


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def record(name, run):
    if SELECTED and name not in SELECTED:
        return
    try:
        details = run()
        checks.append({'case': name, 'pass': True, 'details': details})
    except Exception as exc:
        checks.append({'case': name, 'pass': False, 'details': str(exc)[:1800]})
    print(name, 'PASS' if checks[-1]['pass'] else 'FAIL', flush=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 1536, 'height': 1050})
    page.set_default_timeout(10000)
    page.set_default_navigation_timeout(90000)
    page.on('pageerror', lambda err: errors.append(str(err)))

    def go(route='/'):
        page.goto(BASE + route, wait_until='networkidle')
        page.wait_for_timeout(150)

    def measure():
        return page.evaluate('''() => {
          const visible = el => el && el.getBoundingClientRect().width > 0;
          const size = sel => { const el=document.querySelector(sel); return el ? parseFloat(getComputedStyle(el).fontSize) : null; };
          const rect = sel => { const el=document.querySelector(sel); if(!visible(el)) return null; const r=el.getBoundingClientRect(); return {x:r.x,width:r.width,right:r.right,height:r.height}; };
          return {viewport:innerWidth, scrollWidth:document.documentElement.scrollWidth,
            rootFont:parseFloat(getComputedStyle(document.documentElement).fontSize),
            member:document.documentElement.dataset.ffExperience,
            shell:rect('.ff-community-feed'),feed:rect('.ff-feed-main'),left:rect('.ff-home-menu'),news:rect('.ff-home-news-column'),header:rect('.ff-community-header'),
            sizes:{post:size('.ff-post-body'),name:size('.ff-post-identity p:first-child'),metadata:size('.ff-post-meta'),shortcut:size('.ff-home-shortcuts > a'),tab:size('.ff-feed-tabs > button'),news:size('.ff-news-item h3'),search:size('.ff-desktop-search input')},
            nav:[...document.querySelectorAll('.ff-community-header .ff-primary-link')].filter(visible).map(el=>({label:el.innerText,size:parseFloat(getComputedStyle(el).fontSize),width:el.clientWidth,scroll:el.scrollWidth}))};
        }''')

    def layout(width, root_size=16, shot=False):
        page.set_viewport_size({'width': width, 'height': 1050 if width >= 640 else 950})
        go('/')
        page.evaluate('(n)=>document.documentElement.style.fontSize=n+"px"', root_size)
        d = measure()
        require(d['member'] == 'member', 'Missing sample member scope')
        require(d['scrollWidth'] <= width + 1, 'Document horizontal overflow: ' + str(d))
        require(d['header']['height'] == 64, 'Single 64px header changed')
        require(d['sizes']['post'] is not None and d['sizes']['post'] >= root_size, 'Post body below 1rem: '+str(d))
        require(d['sizes']['name'] >= root_size, 'Post name below 1rem')
        require(d['sizes']['metadata'] >= root_size * 0.8125, 'Metadata below 13px equivalent')
        for item in d['nav']:
            require(item['scroll'] <= item['width'] + 1, 'Clipped top navigation: '+str(item))
        if width >= 1024 and root_size == 16:
            require(d['left'] is not None, 'Missing desktop shortcuts')
            require(d['sizes']['shortcut'] >= 16, 'Shortcut text too small')
        if width >= 1536 and root_size == 16:
            require(d['feed']['width'] > 700, 'Wide desktop feed still constrained to 700px')
            require(d['feed']['width'] <= 881, 'Feed loses comfortable maximum width')
        if width < 640:
            dock = page.locator('.ff-community-dock:visible').evaluate('''el=>({client:el.clientWidth,scroll:el.scrollWidth,labels:[...el.querySelectorAll('.ff-dock-label')].map(x=>({text:x.textContent,width:x.clientWidth,scroll:x.scrollWidth,height:x.getBoundingClientRect().height,line:parseFloat(getComputedStyle(x).lineHeight)}))})''')
            require(len(dock['labels']) == 6, 'Dock destination lost')
            for label in dock['labels']:
                require(label['scroll'] <= label['width'] + 1, 'Clipped dock word: '+str(label))
                require(label['height'] <= label['line'] + 1, 'Dock word broken across lines: '+str(label))
            if root_size == 16:
                require(dock['scroll'] <= dock['client'] + 1, 'Normal-size dock should show all six routes')
            else:
                last = page.locator('.ff-dock-link').last
                last.scroll_into_view_if_needed()
                require(last.evaluate('el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth}'), 'Enlarged dock route unreachable')
            d['dock'] = dock
        if shot:
            page.screenshot(path=str(SHOTS / f'home-{width}.png'), full_page=False)
        return d

    def open_menu(width, root_size=16, shot=False):
        layout(width, root_size)
        trigger = page.locator('button[aria-label="Account, settings and more navigation"]:visible').first
        trigger.click()
        expect(trigger).to_have_attribute('aria-expanded', 'true')
        d = page.locator('.ff-account-menu:visible').evaluate('''el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height,clientWidth:el.clientWidth,scrollWidth:el.scrollWidth,clientHeight:el.clientHeight,scrollHeight:el.scrollHeight,labels:[...el.querySelectorAll('a,button')].filter(x=>x.getBoundingClientRect().width>0).map(x=>({text:x.innerText,font:parseFloat(getComputedStyle(x).fontSize),client:x.clientWidth,scroll:x.scrollWidth}))}}''')
        require(d['x'] >= -1 and d['right'] <= width + 1, 'Dropdown extends beyond screen: '+str(d))
        require(d['bottom'] <= page.viewport_size['height'] + 1, 'Dropdown below viewport: '+str(d))
        require(d['scrollWidth'] <= d['clientWidth'] + 1, 'Menu horizontal clipping: '+str(d))
        text_labels = [x for x in d['labels'] if x['text'].strip()]
        require(any(x['font'] >= root_size * .9375 for x in text_labels), 'Menu labels below 15px equivalent')
        for item in text_labels:
            require(item['scroll'] <= item['client'] + 1, 'Clipped menu item: '+str(item))
        require(len(text_labels) >= 15, 'Menu destinations missing')
        if shot:
            page.screenshot(path=str(SHOTS / f'account-menu-{width}.png'), full_page=False)
        page.keyboard.press('Escape')
        expect(trigger).to_have_attribute('aria-expanded', 'false')
        return d

    for width in [1919, 1536, 1280, 1024, 768, 390, 320]:
        record(f'home-{width}', lambda w=width: layout(w, shot=w in [1919,1536,390,320]))
        record(f'account-menu-{width}', lambda w=width: open_menu(w, shot=w in [1536,390]))

    for factor in [1.25, 1.5, 2]:
        width = round(1920 / factor)
        record(f'zoom-reflow-{round(factor*100)}pct', lambda w=width, f=factor: {'zoomEquivalent':f,'result':open_menu(w)})
    for root in [20, 32]:
        for width in [1536, 768, 390, 320]:
            record(f'text-scale-{root/16:g}x-{width}', lambda w=width,r=root: open_menu(w,r))

    def expanded_menu(width, root_size):
        open_menu(width, root_size)
        trigger = page.locator('button[aria-label="Account, settings and more navigation"]:visible').first
        trigger.click()
        menu = page.locator('.ff-account-menu:visible')
        more = menu.get_by_role('button', name='Toggle more menu', exact=True)
        more.click()
        expect(more).to_have_attribute('aria-expanded', 'true')
        for href in ['/birthdays','/events','/security','/security#delete-account','/blocked-users','/contact-support']:
            link = menu.locator(f'a[href="{href}"]').first
            link.scroll_into_view_if_needed()
            expect(link).to_be_visible()
            d = link.evaluate('el=>({width:el.clientWidth,scroll:el.scrollWidth,font:parseFloat(getComputedStyle(el).fontSize)})')
            require(d['scroll'] <= d['width'] + 1, 'Expanded item clipped: '+href+str(d))
            require(d['font'] >= root_size, 'Expanded item below 1rem: '+href)
        page.keyboard.press('Escape')
        return {'viewport':width,'rootFont':root_size,'moreExpanded':True,'securityLinksReadOnly':True}
    for width, root in [(1536,16),(390,16),(320,16),(320,32)]:
        record(f'expanded-account-{width}-{root}px',lambda w=width,r=root:expanded_menu(w,r))

    def large_counts():
        layout(390, 32)
        page.locator('.post-card').first.locator('.ff-post-actions > button > span:not(.ff-post-action-label)').evaluate_all('xs=>xs.forEach(el=>el.textContent="999+")')
        d = page.locator('.post-card').first.locator('.ff-post-actions').evaluate('''el=>({width:el.clientWidth,scroll:el.scrollWidth,children:[...el.children].map(x=>({width:x.clientWidth,scroll:x.scrollWidth}))})''')
        require(d['scroll'] <= d['width'] + 1,'Large-count action row overflow: '+str(d))
        for item in d['children']:
            require(item['scroll'] <= item['width'] + 1,'Large-count control overflow: '+str(item))
        require(page.evaluate('document.documentElement.scrollWidth<=innerWidth'),'Large-count document overflow')
        return d
    record('large-action-counts-390-32px',large_counts)

    def nepali():
        layout(1536)
        page.locator('.ff-post-body').first.evaluate('el=>el.textContent="आजको दिनलाई अलि नजिक बनाऔँ। समुदायका साथीहरूसँग आफ्ना विचार, अनुभव र खुसीका साना क्षणहरू बाँडौँ। यो नमुना सामग्री अक्षरको आकार र लामो वाक्यको पठनीयता जाँच्नका लागि मात्र हो।"')
        page.locator('.ff-home-identity-copy strong').evaluate('el=>el.textContent="समुदायका साथी आरव शर्मा लामो नाम"')
        d = measure()
        require(d['scrollWidth'] <= d['viewport'], 'Nepali content overflow')
        require(page.locator('.ff-news-item h3').filter(has_text='स्थानीय').count()==1,'Nepali sample headline missing')
        page.screenshot(path=str(SHOTS / 'home-nepali-1536.png'), full_page=False)
        return d
    record('english-nepali-long-labels', nepali)

    def interaction_preservation():
        layout(390)
        dock=page.locator('.ff-dock-link:visible')
        require(dock.count()==6,'Six mobile routes changed')
        trigger=page.locator('button[aria-label="Account, settings and more navigation"]:visible').first
        trigger.click()
        for title in ['White','Light Blue','Soft Beige','Light Dark','Dark Blue']:
            expect(page.locator(f'button[title="{title} theme"]:visible')).to_be_visible()
        page.locator('button[title="Dark Blue theme"]:visible').click()
        expect(page.locator('html')).to_have_class('theme-darkblue')
        expect(trigger).to_have_attribute('aria-expanded','true')
        page.keyboard.press('Escape')
        require(page.evaluate('document.activeElement?.getAttribute("aria-label")')=='Account, settings and more navigation','Escape focus restoration changed')
        page.screenshot(path=str(SHOTS/'home-dark-390.png'),full_page=False)
        page.get_by_role('button',name='Create a post',exact=True).click()
        dialog=page.get_by_role('dialog',name='Create a post',exact=True)
        audience=dialog.get_by_role('button',name='Choose post audience')
        expect(audience).to_contain_text('Public')
        audience.click()
        require(page.get_by_role('menuitemradio').count()==2,'Public/Private choices changed')
        page.get_by_role('menuitemradio',name='Private',exact=True).click()
        expect(audience).to_contain_text('Private')
        field=dialog.get_by_role('textbox',name='Post text')
        require(float(field.evaluate('el=>parseFloat(getComputedStyle(el).fontSize)'))>=16,'Composer input below16px')
        field.fill('Sample draft only. Not published.')
        page.screenshot(path=str(SHOTS/'composer-390.png'),full_page=False)
        page.evaluate('localStorage.clear()')
        go('/')
        latest=page.get_by_role('tab',name='Latest',exact=True)
        expect(latest).to_have_attribute('aria-selected','true')
        page.get_by_role('tab',name='For You',exact=True).click()
        expect(page.get_by_role('tab',name='For You',exact=True)).to_have_attribute('aria-selected','true')
        latest.click()
        card=page.locator('.post-card').first
        chooser=card.get_by_role('button',name='Choose a reaction')
        chooser.click()
        picker=card.locator('.ff-reaction-picker')
        require(picker.get_by_role('button').count()==7,'Reaction options changed')
        picker.get_by_role('button',name='Love',exact=True).click()
        expect(card.get_by_role('button',name='Remove Love reaction')).to_have_attribute('aria-pressed','true')
        card.get_by_role('button',name='Save post',exact=True).click()
        expect(card.get_by_role('button',name='Remove from saved')).to_be_visible()
        card.get_by_role('button',name='Show comments',exact=True).click()
        expect(card.get_by_text('That view never gets old.',exact=False)).to_be_visible()
        return {'dockRoutes':6,'themes':5,'audiences':['Public','Private'],'reactionChoices':7,'savedAndComments':True,'sampleOnly':True}
    record('sample-interactions-preserved',interaction_preservation)

    for route,name in [('/profile','own-profile'),('/profile/102','other-profile')]:
        for width in [320,390,1536]:
            def profile(route=route,width=width):
                page.set_viewport_size({'width':width,'height':950})
                go(route)
                require(page.evaluate('document.documentElement.scrollWidth<=innerWidth'),'Profile overflow')
                require(page.locator('.post-card').count()>0,'Profile posts missing')
                return {'route':route,'viewport':width}
            record(f'{name}-{width}',profile)

    def visitor_isolation():
        page.evaluate('localStorage.clear()')
        go('/__preview__/visitor')
        require(page.evaluate('document.documentElement.dataset.ffExperience') is None,'Member styling leaked to visitor')
        require(page.locator('.ff-community-header').count()==0,'Member header leaked')
        go('/__preview__/member')
        return {'memberScope':False}
    record('visitor-isolation',visitor_isolation)
    browser.close()

if SELECTED and (OUT/'browser-results.json').exists():
    previous = json.loads((OUT/'browser-results.json').read_text())
    updates = {c['case']:c for c in checks}
    checks = [updates.pop(c['case'],c) for c in previous['checks']] + list(updates.values())
    errors = previous.get('pageErrors',[]) + errors
report={'checks':checks,'pageErrors':errors,'note':'Local isolated sample UI. Zoom cases are viewport-reflow equivalents; font scaling is separately tested. Not live-backend, native-device, Safari or browser-toolbar zoom validation.'}
(OUT/'browser-results.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
print(json.dumps({'passed':sum(c['pass'] for c in checks),'failed':[c for c in checks if not c['pass']],'pageErrors':errors},indent=2,ensure_ascii=False),flush=True)
if errors or any(not c['pass'] for c in checks):
    raise SystemExit(1)

"""Sample-only browser QA. Requires Python playwright and system Chromium.
Run node qa/preview.mjs first. Never run this against production.
All simulated mutations remain in the harness process memory.
"""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parent
OUT=ROOT/'results'; SHOTS=ROOT/'screenshots'
OUT.mkdir(exist_ok=True); SHOTS.mkdir(exist_ok=True)
BASE='http://127.0.0.1:3000'
SELECTED=set(sys.argv[1:])
checks=[]; errors=[]
def record(name,run):
    if SELECTED and name not in SELECTED:return
    try:
        detail=run()
        checks.append({'case':name,'pass':True,'details':detail})
    except Exception as e:
        checks.append({'case':name,'pass':False,'details':str(e)[:900]})
    print(name, 'PASS' if checks[-1]['pass'] else 'FAIL',flush=True)
def require(condition,message):
    if not condition: raise AssertionError(message)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':1050},device_scale_factor=1)
    page.set_default_timeout(5000)
    page.set_default_navigation_timeout(30000)
    page.on('pageerror',lambda e: errors.append(str(e)))
    def go(route='/'):
        page.goto(BASE+route,wait_until='networkidle'); page.wait_for_timeout(250)
    def overflow():
        d=page.evaluate('''() => ({viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,member:document.documentElement.dataset.ffExperience,postCards:document.querySelectorAll('.post-card').length,headerHeight:document.querySelector('.ff-community-header')?.getBoundingClientRect().height})''')
        require(d['scrollWidth']<=d['viewport'],'Horizontal overflow: '+str(d))
        require(d.get('member')=='member','Missing authenticated design scope')
        require(d.get('headerHeight')==64,'Header height changed')
        return d
    for width in [320,375,390,430,768,1024,1440]:
        page.set_viewport_size({'width':width,'height':950 if width<640 else 1050})
        for route,name in [('/','feed'),('/profile','own-profile'),('/profile/102','other-profile')]:
            def layout(route=route,name=name,width=width):
                go(route); d=overflow()
                require(d['postCards']>0,'Fixture post cards missing')
                if width in [390,1440]: page.screenshot(path=str(SHOTS/f'website-{name}-{width}.png'),full_page=True)
                return d
            record(f'{name}-{width}',layout)
    page.set_viewport_size({'width':390,'height':950}); go('/')
    def mobile_routes():
        nav=page.locator('.ff-mobile-bottom-navigation')
        if nav.count()==0: nav=page.locator('nav[aria-label="Mobile navigation"]')
        links=nav.locator('.ff-dock-link').evaluate_all('(xs)=>xs.map(x=>({text:x.innerText,href:x.getAttribute("href")??"/"}))')
        require(len(links)==6,'Expected six mobile routes: '+str(links))
        return links
    record('mobile-six-routes',mobile_routes)
    def menu():
        trigger=page.locator('button[aria-label="Account, settings and more navigation"]:visible').first
        trigger.click(); expect(trigger).to_have_attribute('aria-expanded','true')
        for title in ['White','Light Blue','Soft Beige','Light Dark','Dark Blue']:
            require(page.locator(f'button[title="{title} theme"]:visible').count()==1,'Missing theme '+title)
        page.locator('button[title="Dark Blue theme"]:visible').click()
        expect(page.locator('html')).to_have_class('theme-darkblue')
        expect(trigger).to_have_attribute('aria-expanded','true')
        page.keyboard.press('Escape'); expect(trigger).to_have_attribute('aria-expanded','false')
        require(page.evaluate('document.activeElement?.getAttribute("aria-label")')=='Account, settings and more navigation','Escape focus restoration failed')
        trigger.click(); page.mouse.click(2,80); expect(trigger).to_have_attribute('aria-expanded','false')
        page.evaluate('localStorage.setItem("facingface-theme","white")');go('/')
    record('account-themes-outside-click-escape-focus',menu)
    def search():
        page.locator('button[aria-label="Search people"]:visible').click()
        field=page.locator('input[aria-label="Search people"]:visible');field.fill('Maya')
        expect(page.locator('a[href="/profile/102"]:visible').first).to_be_visible()
        field.press('Escape')
    record('mobile-search-sample-result',search)
    go('/')
    def modes():
        latest=page.get_by_role('tab',name='Latest',exact=True);foryou=page.get_by_role('tab',name='For You',exact=True)
        expect(latest).to_have_attribute('aria-selected','true')
        foryou.click();expect(foryou).to_have_attribute('aria-selected','true')
        expect(page.locator('.post-card').first).to_be_visible()
        latest.click();expect(latest).to_have_attribute('aria-selected','true')
    record('latest-default-and-deliberate-for-you',modes)
    def composer():
        page.get_by_role('button',name='Create a post',exact=True).click()
        dialog=page.get_by_role('dialog',name='Create a post',exact=True)
        audience=dialog.get_by_role('button',name='Choose post audience')
        expect(audience).to_contain_text('Public');require(page.get_by_role('menu',name='Post audience').count()==0,'Audience prompted automatically')
        audience.click();opts=page.get_by_role('menuitemradio');require(opts.count()==2,'Not Public/Private-only')
        page.get_by_role('menuitemradio',name='Private',exact=True).click();expect(audience).to_contain_text('Private')
        dialog.get_by_role('button',name='Show post options').click()
        for name in ['Tag','Feeling','Check in','Emoji']:expect(page.get_by_role('menuitem',name=name,exact=True)).to_be_visible()
        dialog.get_by_role('button',name='Close post options').click()
        dialog.get_by_role('textbox',name='Post text').fill('Sample draft only. Not published.')
        page.wait_for_timeout(500);page.reload(wait_until='networkidle')
        page.get_by_role('button',name='Continue your saved post draft').click()
        expect(page.get_by_role('textbox',name='Post text')).to_have_value('Sample draft only. Not published.')
        page.screenshot(path=str(SHOTS/'website-composer-390.png'),full_page=True)
        page.evaluate('localStorage.clear()');go('/')
    record('composer-public-default-private-tools-and-draft',composer)
    def react_save_comments():
        card=page.locator('.post-card').first
        chooser=card.get_by_role('button',name='Choose a reaction');chooser.click()
        picker=card.locator('.ff-reaction-picker');require(picker.get_by_role('button').count()==7,'Reaction choice lost')
        picker.get_by_role('button',name='Love',exact=True).click()
        expect(card.get_by_role('button',name='Remove Love reaction')).to_have_attribute('aria-pressed','true')
        expect(card.locator('.ff-post-reaction-summary')).to_be_visible()
        # The resident fixture server may retain a prior run's memory-only bookmark.
        if card.get_by_role('button',name='Remove from saved',exact=True).count():
            card.get_by_role('button',name='Remove from saved',exact=True).click()
            expect(card.get_by_role('button',name='Save post',exact=True)).to_be_visible()
        card.get_by_role('button',name='Save post',exact=True).click();expect(card.get_by_role('button',name='Remove from saved')).to_be_visible()
        card.get_by_role('button',name='Show comments',exact=True).click()
        require(card.get_by_text('That view never gets old.',exact=False).count()>0,'Comments missing')
        chooser.click();page.keyboard.press('Escape');require(picker.count()==0,'Reaction Escape did not close')
        expect(card.get_by_role('button',name='Share or copy link')).to_be_visible()
        expect(card.get_by_role('button',name='Reshare this post')).to_be_visible()
    record('reaction-choice-persistence-save-comments-share-controls',react_save_comments)
    go('/profile')
    def edit_profile():
        page.get_by_role('button',name='Edit Profile',exact=True).click()
        expect(page.get_by_role('button',name='Cancel profile edits')).to_be_visible()
        require(page.locator('.ff-community-profile input:visible').count()>0,'Profile edit fields missing')
        page.get_by_role('button',name='Cancel profile edits').click()
        require(page.get_by_text('Fol.ing',exact=True).count()>0,'Preferred label missing')
    record('profile-edit-entry-cancel-and-foling',edit_profile)
    go('/profile/102')
    def other_profile():
        require(page.get_by_role('button',name='Edit Profile',exact=True).count()==0,'Other-profile owner controls leaked')
        require(page.get_by_text('Profile viewers',exact=True).count()==0,'Private viewer data leaked')
        expect(page.get_by_role('button',name='Fol.ing',exact=True)).to_be_visible()
    record('other-profile-relationship-and-private-controls',other_profile)
    for width in [390,1440]:
        page.set_viewport_size({'width':width,'height':1050})
        for theme in ['white','lightblue','beige','lightdark','darkblue']:
            for route,name in [('/','feed'),('/profile','profile')]:
                def themed(theme=theme,route=route,name=name,width=width):
                    page.evaluate('(t)=>localStorage.setItem("facingface-theme",t)',theme);go(route);d=overflow()
                    require('theme-'+theme in page.locator('html').get_attribute('class'),'Theme not active')
                    if theme=='darkblue' and name=='feed' and width==390:page.screenshot(path=str(SHOTS/'website-feed-dark-390.png'),full_page=True)
                    return d
                record(f'{name}-{theme}-{width}',themed)
    page.evaluate('localStorage.clear()');go('/__preview__/visitor')
    def visitor():
        require(page.evaluate('document.documentElement.dataset.ffExperience') is None,'Member scope leaked to visitor')
        require(page.locator('.ff-community-header').count()==0,'Member header leaked to visitor')
        return {'memberScope':False}
    record('visitor-visual-scope-isolation',visitor)
    go('/__preview__/member')
    (OUT/'last-page.txt').write_text(page.locator('body').inner_text())
    browser.close()
if SELECTED and (OUT/'browser-results.json').exists():
    previous=json.loads((OUT/'browser-results.json').read_text())
    if not (OUT/'browser-initial-run.json').exists():
        (OUT/'browser-initial-run.json').write_text(json.dumps(previous,indent=2)+'\n')
    updates={x['case']:x for x in checks}
    checks=[updates.pop(x['case'],x) for x in previous['checks']]+list(updates.values())
    errors=previous.get('pageErrors',[])+errors
report={'checks':checks,'pageErrors':errors,'note':'Isolated sample UI only, not live-backend or physical-device verification.'}
(OUT/'browser-results.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({'passed':sum(x['pass'] for x in checks),'failed':[x for x in checks if not x['pass']],'pageErrors':errors},indent=2))
if errors or any(not x['pass'] for x in checks):raise SystemExit(1)

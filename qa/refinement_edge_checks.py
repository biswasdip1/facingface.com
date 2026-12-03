"""Extra fixture-response edge cases. Local isolated preview only; no live writes.
The photograph is test media, not a purported portrait of any real member.
"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

OUT=Path(__file__).resolve().parent/'results'
checks=[]; errors=[]; variant='photos'
PHOTO='/__preview__/assets/phewa-lake-jean-marie-hullot.jpg'
def require(ok,message):
    if not ok: raise AssertionError(message)
def record(name,run):
    try: checks.append({'case':name,'pass':True,'details':run()})
    except Exception as error: checks.append({'case':name,'pass':False,'details':str(error)[:1000]})
    print(name,'PASS' if checks[-1]['pass'] else 'FAIL',flush=True)

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':1050})
    page.set_default_timeout(7000); page.set_default_navigation_timeout(45000)
    page.on('pageerror',lambda e: errors.append(str(e)))
    def fixture(route):
        names=route.request.url.split('/api/trpc/')[-1].split('?')[0].split(',')
        if route.request.method!='GET' or not any(n in ['users.profileViewerSummary','users.getProfile'] for n in names):
            route.continue_(); return
        response=route.fetch()
        raw=response.json(); items=raw if isinstance(raw,list) else [raw]
        for name,item in zip(names,items):
            if 'result' not in item: continue
            if name=='users.profileViewerSummary':
                viewers=[] if variant=='empty' else [{'id':102+i,'name':'Sample viewer '+str(i+1)+' with a deliberately very long name','avatar':('/__preview__/assets/missing-test-image.jpg' if variant=='broken' and i==0 else PHOTO)} for i in range(5)]
                item['result']['data']={'json':{'totalCount':0 if variant=='empty' else 123456,'recentViewers':viewers}}
            if name=='users.getProfile':
                user=item['result']['data']['json'].get('user')
                if user:
                    user['coverCropY']=23
                    if variant=='long':
                        user['name']='Sample'+('UnbrokenName'*8)
                        user['bio']='Long sample biography. '*22
        route.fulfill(response=response,json=raw)
    page.route('**/api/trpc/**',fixture)
    def go():
        page.goto('http://127.0.0.1:3000/profile',wait_until='networkidle')
        page.wait_for_timeout(200)
    def no_overflow():
        data=page.evaluate('({viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth})')
        if data['scrollWidth']>data['viewport']:
            data['overflowingElements']=page.evaluate('''() => [...document.querySelectorAll('.ff-community-profile *')].map(x=>({tag:x.tagName,cls:x.className,left:x.getBoundingClientRect().left,right:x.getBoundingClientRect().right,width:x.getBoundingClientRect().width,text:x.textContent?.slice(0,60)})).filter(x=>x.right>innerWidth+1 && x.width>0).slice(0,12)''')
        require(data['scrollWidth']<=data['viewport'],str(data)); return data
    for width in [320,768,1440]:
        def five(width=width):
            global variant
            variant='photos'; page.set_viewport_size({'width':width,'height':1050}); go()
            images=page.locator('.ff-profile-viewer-pile img')
            require(images.count()==5,'Expected five photo thumbnails')
            require(images.evaluate_all('(xs)=>xs.every(x=>x.complete && x.naturalWidth>0)'), 'Photo thumbnails did not load')
            pile=page.locator('.ff-profile-viewer-pile').bounding_box()
            column=page.locator('.ff-profile-photo-column').bounding_box()
            require(pile['x']>=column['x']-1 and pile['x']+pile['width']<=column['x']+column['width']+1,'Five-photo pile exceeds portrait column')
            return {**no_overflow(),'loadedPhotoThumbnails':5}
        record('five-viewer-photos-and-large-count-'+str(width),five)
    def empty():
        global variant
        variant='empty'; go()
        expect(page.locator('.ff-profile-viewers-empty')).to_be_visible()
        require(page.locator('.ff-profile-viewer-pile').count()==0,'Empty viewer pile rendered')
        expect(page.locator('.ff-profile-viewers-count')).to_have_text('0')
        return no_overflow()
    record('empty-owner-viewers',empty)
    def broken():
        global variant
        variant='broken'; go()
        first=page.locator('.ff-profile-viewer-avatar').first
        expect(first.locator('img')).to_be_hidden()
        expect(first.locator('span')).to_be_visible()
        return {'brokenPhotoInitialFallback':True}
    record('broken-viewer-photo-initial-fallback',broken)
    for width in [320,768]:
        def long(width=width):
            global variant
            variant='long';page.set_viewport_size({'width':width,'height':1050});go()
            data=no_overflow()
            page.get_by_role('button',name='Edit Profile',exact=True).click()
            expect(page.get_by_role('button',name='Cancel profile edits')).to_be_visible()
            data['editing']=no_overflow()
            page.get_by_role('button',name='Cancel profile edits').click()
            return data
        record('long-name-bio-and-edit-layout-'+str(width),long)
    def crop_picker():
        global variant
        variant='photos'; page.set_viewport_size({'width':1440,'height':1050});go()
        image=page.locator('.ff-profile-cover > img')
        require('23%' in image.get_attribute('style'),'Non-default saved cover crop lost')
        with page.expect_file_chooser():
            page.get_by_role('button',name='Change cover photo',exact=True).click()
        require(page.get_by_role('dialog').count()==0,'Change cover also opened lightbox')
        return {'savedCropY':23,'pickerOpened':True,'lightboxAlsoOpened':False,'fileSelected':False}
    record('nondefault-saved-crop-and-change-picker-separation',crop_picker)
    browser.close()
report={'checks':checks,'pageErrors':errors,'note':'Synthetic response overrides on local sample server only. Test photo is landscape media, not a real member portrait. No file selected/uploaded; no backend/device verification.'}
(OUT/'refinement-edge-results.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({'passed':sum(x['pass'] for x in checks),'failed':[x for x in checks if not x['pass']],'pageErrors':errors},indent=2))
if errors or any(not x['pass'] for x in checks):raise SystemExit(1)

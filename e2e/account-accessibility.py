import sys, os, json, tempfile, uuid
from pathlib import Path
from playwright.sync_api import sync_playwright
base=sys.argv[1]
assert base=='http://127.0.0.1:4396' and os.getenv('TURSO_DATABASE_URL')=='file:.tmp-e2e.db'
out=Path('qa/v42')
out.mkdir(parents=True,exist_ok=True)
axe=Path('node_modules/axe-core/axe.min.js').resolve()
rows=[]
issues=[]
def check(page,driver,location):
    for width in [320,390,768,1440,2560]:
        page.set_viewport_size(dict(width=width,height=900))
        page.wait_for_timeout(45)
        result=page.evaluate("""async()=>{
            await document.fonts.ready
            const root=document.querySelector('.acct')
            const targets=[]
            for(const el of root.querySelectorAll('button,input:not([type=hidden]),select,textarea,a[href],summary,[role=button]')){
                if(!el.getClientRects().length||getComputedStyle(el).visibility=='hidden') continue
                const r=(el.matches('[type=checkbox],[type=radio]') && el.closest('label') || el).getBoundingClientRect()
                if(r.width<43.99||r.height<43.99)targets.push([el.className||el.name||el.tagName,Math.round(r.width),Math.round(r.height)])
            }
            return {targets,overflow:document.documentElement.scrollWidth-innerWidth}
        }""")
        if width==390 and driver=='chromium':
            result['contrast']=page.evaluate("""async()=> (await axe.run('.acct',{runOnly:['color-contrast']})).violations.flatMap(v=>v.nodes.map(n=>n.target))""")
        rows.append([driver,location,width,result])
        if result['targets'] or result['overflow'] or result.get('contrast'): issues.append(rows[-1])
with sync_playwright() as pw:
    for driver in (pw.chromium,pw.webkit,pw.firefox):
        browser=driver.launch()
        page=browser.new_page(reduced_motion='reduce')
        page.on('pageerror',lambda err:issues.append(str(err)))
        if driver.name=='chromium':page.add_init_script(path=axe)
        def auth(action,**fields):
            reply=page.request.post(base+'/api/customer',headers={'Origin':base,'Accept':'application/json'},form=dict(action=action,**fields))
            assert reply.ok
            return reply.json()
        try:
            email=uuid.uuid4().hex+'@example.test'
            assert auth('otp-verify',email=email,code=auth('otp-send',email=email)['devCode'])['success']
            for lang in ['','/ru','/en']:
                for slug in ['','/profil','/sifarisler','/sevimlilerim','/unvanlarim','/tehlukesizlik','/bildirisler']:
                    url=lang+'/account'+slug
                    assert page.goto(base+url).ok
                    page.locator('.acct-dash').wait_for()
                    if slug=='/unvanlarim':page.locator('.acct-disclosure summary').first.click()
                    check(page,driver.name,url)
                    print(driver.name,url,len(issues),flush=True)
        finally:
            browser.close()
            (out/'accessibility.json').write_text(json.dumps(dict(rows=rows,issues=issues),indent=2))
assert not issues,issues[:4]

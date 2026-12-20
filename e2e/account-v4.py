"""Local account journeys and responsive evidence."""
from playwright.sync_api import sync_playwright
import json, os, sys, tempfile, pathlib, uuid, traceback
from pathlib import Path
base=sys.argv[1]
assert base=='http://127.0.0.1:4396' and os.getenv('TURSO_DATABASE_URL')=='file:.tmp-e2e.db'
out=Path('qa/v42')
out.mkdir(parents=True,exist_ok=True)
axe=Path('node_modules/axe-core/axe.min.js').resolve()
rows=[]
errors=[]
def audit(page,engine,path,width,lang):
    page.set_viewport_size({'width':width,'height':900})
    page.goto(base+lang+'/account'+path,wait_until='load')
    page.evaluate('document.fonts.ready')
    page.wait_for_timeout(320)
    info=page.evaluate("""() => {
        const root=document.querySelector('.acct')
        if(!root)throw Error('missing account')
        const targets=[...root.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,summary')].flatMap(el=>{
          if (el.closest('dialog:not([open])')||getComputedStyle(el).visibility==='hidden')return []
          const r=(el.closest('label')||el).getBoundingClientRect()
          return r.width && r.height && (r.width<43.99||r.height<43.99)?[[el.className||el.tagName, Math.round(r.width),Math.round(r.height)]]:[]
        })
        return {targets,overflow:document.documentElement.scrollWidth-innerWidth,lcp:window.lcp,cls:window.cls}
    }""")
    if width in [390,1440] and engine=='chromium':
        page.screenshot(path=out/f"{lang[1:] or 'az'}-{path[1:] or 'login'}-{width}.png",full_page=True)
        if axe.exists():
            page.add_script_tag(path=str(axe))
            info['contrast']=page.evaluate("""async()=> (await axe.run('.acct',{runOnly:['color-contrast']})).violations.flatMap(v=>v.nodes.map(n=>n.target))""")
    rows.append(dict(engine=engine,path=path,width=width,lang=lang,**info))
    if path:
        btn=page.locator('[data-open-edit]')
        btn.focus()
        btn.press('Enter')
        dlg=page.locator('[data-edit-profile]')
        dlg.wait_for(state='visible')
        page.wait_for_timeout(280)
        assert dlg.evaluate('d=>d.contains(document.activeElement)')
        if engine=='chromium' and width in (390,1440) and not lang: page.screenshot(path=out/f'edit-{width}.png')
        page.keyboard.press('Escape')
        dlg.wait_for(state='hidden')
        page.wait_for_function("document.activeElement===document.querySelector('[data-open-edit]')",timeout=1800)
def exercise(b,engine):
    page=b.new_page()
    page.set_default_timeout(6000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text[:200]) if m.type=='error' else None)
    page.add_init_script("""window.cls=0; if(PerformanceObserver.supportedEntryTypes.includes('layout-shift')){
        new PerformanceObserver(l=>l.getEntries().forEach(e=>{if(!e.hadRecentInput)window.cls+=e.value})).observe({type:'layout-shift',buffered:true})
        new PerformanceObserver(l=>window.lcp=l.getEntries().at(-1).startTime).observe({type:'largest-contentful-paint',buffered:true})}""")
    def post(route,action,**kw):
        r=page.request.post(base+'/api/'+route,headers={'Origin':base,'Accept':'application/json'},form=dict(action=action,**kw))
        assert r.ok,(action,r.status,r.text()[:100])
        return r.json()
    for path in ('','/profil'):
        if path:
            email=uuid.uuid4().hex+'@example.test'
            code=post('customer','otp-send',email=email)['devCode']
            assert post('customer','otp-verify',email=email,code=code)['success']
            page.goto(base+'/account/tehlukesizlik')
            page.locator('.acct [name=email]').fill('new'+email)
            with page.expect_response('**/api/account') as response:
                page.locator('.acct form:has([value=email-start]) [type=submit]').click()
            change=response.value.json()
            retry=page.locator('[value=email-resend]')
            retry.wait_for()
            assert retry.is_disabled() and retry.locator('[data-resend-time]').inner_text().strip()
            assert any(c['name']=='irzano_chg_challenge' and c['path']=='/api/account' for c in page.context.cookies())
            page.locator('.acct-pending [name=code]').fill(change['devCode'])
            with page.expect_response('**/api/account') as confirmed:
                page.locator('[value=email-confirm]').click()
            assert confirmed.value.json()['success']
            page.locator('.acct-pending').wait_for(state='detached')
        for lang in ('','/ru','/en'):
            for w in (320,390,768,1440,2560):
                try: audit(page,engine,path,w,lang)
                except Exception as exc:
                    traceback.print_exc()
                    errors.append(str(exc)[:150])
                    break
    page.goto(base+'/account/profil')
    page.locator('[data-avatar-input][data-ready]').wait_for(state='attached')
    page.locator('[data-avatar-input]').set_input_files(dict(name='portrait.webp',mimeType='image/webp',buffer=Path('public/media/editorial/account-garden.webp').read_bytes()))
    page.wait_for_timeout(600)
    print(engine,page.locator('.acct-photo [data-avatar-status]').inner_text(),flush=True)
    page.locator('[data-cancel-photo]').click()
    page.locator('[data-cancel-photo]').wait_for(state='hidden')
    page.locator('[data-avatar-input]').set_input_files(dict(name='portrait.webp',mimeType='image/webp',buffer=Path('public/media/editorial/account-garden.webp').read_bytes()))
    canvas=page.locator('[data-crop]')
    canvas.wait_for()
    before=canvas.evaluate('el=>el.toDataURL()')
    page.locator('[data-zoom] input').fill('1.5')
    canvas.press('ArrowLeft')
    assert before!=canvas.evaluate('el=>el.toDataURL()')
    page.route('**/api/account/avatar',lambda route:route.fulfill(status=200,json={'success':False}),times=1)
    page.locator('[data-save-photo]').click()
    page.locator('[data-photo-confirm] [data-avatar-status][data-state=error]').wait_for()
    assert not page.locator('.acct-photo img').count()
    page.locator('[data-save-photo]').click()
    page.locator('.acct-photo img').wait_for()
    assert page.locator('[data-avatar-view] img').count()==page.locator('[data-avatar-view]').count()
    page.locator('[data-photo-confirm]').wait_for(state='hidden')
    page.locator('.acct-photo [data-avatar-remove]').click()
    page.locator('[data-save-photo]').click()
    page.locator('.acct-photo img').wait_for(state='detached')
    assert page.locator('[data-avatar-view]').evaluate_all("els=>els.every(el=>el.textContent.trim()===el.dataset.initials)")
    for slug in ['sifarisler','sevimlilerim','unvanlarim','tehlukesizlik','bildirisler']:
        assert page.goto(base+'/account/'+slug).ok
        assert page.locator('.acct-dash').count()
    page.emulate_media(reduced_motion='reduce',forced_colors='active')
    page.goto(base+'/account/profil')
    assert page.locator('[data-open-edit]').is_visible()
    post('customer','logout')
with sync_playwright() as pw:
    for engine in ['chromium','webkit','firefox']:
        driver=getattr(pw,engine)
        if not Path(driver.executable_path).exists():
            print(engine,'unavailable')
            continue
        browser=driver.launch()
        try:
            exercise(browser,engine)
            print(engine,'finished',flush=True)
        except Exception as exc:
            traceback.print_exc()
            errors.append(str(exc)[:180])
        finally:
            browser.close()
            (out/'matrix.json').write_text(json.dumps(dict(rows=rows,errors=errors),indent=2))
print(len(rows),errors[:4])
assert not errors and len(rows)==90 and not any(r['targets'] or r['overflow'] or r.get('contrast') for r in rows)

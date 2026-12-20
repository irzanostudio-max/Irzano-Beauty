"""Audit visible account pages and dialogs with the repository's pinned axe version."""
import json, os, sys, uuid, io
from PIL import Image
from pathlib import Path
from playwright.sync_api import sync_playwright
base=sys.argv[1]
assert base=='http://127.0.0.1:4396' and os.getenv('TURSO_DATABASE_URL')=='file:.tmp-e2e.db'
results=[]
out=Path('qa/v42')
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as api:
    browser=api.chromium.launch()
    p=browser.new_page(reduced_motion='reduce')
    p.add_init_script(path='node_modules/axe-core/axe.min.js')
    p.set_default_timeout(12000)
    def visit(slug):
        assert p.goto(base+'/account'+slug).ok
        p.evaluate('document.fonts.ready')
        p.wait_for_timeout(200)
    def contrast(scope):
        # Sample the painted background with the foreground glyphs hidden.
        items=p.evaluate("""selector=>{
            const root=document.querySelector(selector);
            const data=[];
            const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
            while(walker.nextNode()){
                const text=walker.currentNode, el=text.parentElement;
                if(!text.textContent.trim() || el.closest('style,script,[hidden],.sr-only,:disabled')) continue;
                if(el.closest('details:not([open])') && !el.closest('summary')) continue;
                const style=getComputedStyle(el),range=document.createRange();
                if(style.visibility!=='visible')continue;
                range.selectNodeContents(text);
                for(const r of range.getClientRects()){
                    if(r.width<5 || r.height<6) continue;
                    const size=parseFloat(style.fontSize);
                    data.push({name:el.id || el.className || el.tagName,rect:[r.left+scrollX,r.top+scrollY,r.width,r.height],
                        color:style.color.match(/[0-9.]+/g).map(Number),large:size>=24||(parseInt(style.fontWeight)>=700 && size>=18.67)});
                }
            }
            return data
        }""",scope)
        style=p.add_style_tag(content=scope+' *, '+scope+'{-webkit-text-fill-color:transparent!important;text-shadow:none!important}')
        try: image=Image.open(io.BytesIO(p.screenshot(full_page=True))).convert('RGB')
        finally: style.evaluate("el=>el.remove()")
        def luminance(rgb):
            def linear(c):
                x=c/255
                return x/12.92 if x<=0.04045 else ((x+0.055)/1.055)**2.4
            return sum(w*linear(v) for v,w in zip(rgb,[0.2126,0.7152,0.0722]))
        measured=[]
        for item in items:
            x,y,w,h=item['rect']
            ratios=[]
            for u in (.15,.5,.85):
                pt=(int(x+w*u),int(y+h*.5))
                if not (0<=pt[0]<image.width and 0<=pt[1]<image.height):continue
                bg=image.getpixel(pt)
                fg=item['color']
                if len(fg)==4:fg=[fg[i]*fg[3]+bg[i]*(1-fg[3]) for i in range(3)]
                low,high=sorted((luminance(bg),luminance(fg)))
                ratios.append((high+.05)/(low+.05))
            if ratios:measured.append([item['name'],round(min(ratios),3),3 if item['large'] else 4.5])
        return measured
    def audit(name,scope='.acct'):
        data=p.evaluate("""async selector=>{
            const audit=await axe.run(selector,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
            return {passed:audit.passes.length,manual:audit.incomplete.map(m=>m.id),
                issues:audit.violations.map(v=>({rule:v.id,nodes:v.nodes.map(n=>[n.target,n.failureSummary])}))}
        }""",scope)
        data['samples']=contrast(scope)
        data['review']=[r for r in data['samples'] if r[1]<r[2]]
        results.append(dict(name=name,**data))
        print(name, [v['rule'] for v in data['issues']],flush=True)
        (out/'wcag.json').write_text(json.dumps(results,indent=2))
    try:
        visit('')
        audit('login')
        p.locator('main [data-channel=whatsapp]').click()
        audit('phone')
        email=uuid.uuid4().hex+'@example.test'
        def auth(action,**kw):
            return p.request.post(base+'/api/customer',headers={'Origin':base,'Accept':'application/json'},form=dict(action=action,email=email,**kw)).json()
        assert auth('otp-verify',code=auth('otp-send')['devCode'])['success']
        for slug in ['','/profil','/sifarisler','/sevimlilerim','/unvanlarim','/tehlukesizlik','/bildirisler']:
            visit(slug)
            if slug=='/unvanlarim':p.locator('.acct-disclosure summary').first.click()
            if slug=='/tehlukesizlik':p.locator('.acct-danger summary').click()
            # Keep fixed site chrome clear of sampled text after scrolling to disclosures.
            p.evaluate("window.scrollTo({top:0,behavior:'instant'})")
            audit(slug or 'overview')
            if slug=='/profil':
                p.locator('[data-open-edit]').click()
                audit('edit','[data-edit-profile]')
                p.keyboard.press('Escape')
                p.locator('[data-edit-profile]').wait_for(state='hidden')
                p.locator('[data-avatar-input]').set_input_files('public/media/editorial/account-garden.webp')
                p.locator('[data-cancel-photo]').wait_for()
                audit('crop','[data-photo-confirm]')
                p.locator('[data-cancel-photo]').click()
    finally:
        browser.close()
assert not any(r['issues'] for r in results)

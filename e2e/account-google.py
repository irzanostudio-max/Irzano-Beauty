"""Exercise the configured Google UI locally without following external redirects."""
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright,expect
import os,sys
base=sys.argv[1]
assert base=='http://127.0.0.1:4396' and os.getenv('GOOGLE_CLIENT_ID')=='local-sandbox.apps.example.test'
out=Path('qa/v42')
out.mkdir(exist_ok=True,parents=True)
with sync_playwright() as api:
    browser=api.chromium.launch()
    try:
        page=browser.new_page()
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        for locale in ['', '/en', '/ru']:
            for w in (390,1440):
                page.set_viewport_size(dict(width=w,height=900))
                page.goto(base+locale+'/account',wait_until='networkidle')
                button=page.locator('main [data-provider=google]')
                expect(button).to_be_visible()
                assert button.bounding_box()['height']>=44
                assert button.locator('svg').evaluate('s=>s.getBBox().width>0')
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                page.screenshot(path=out/f"{locale[1:] or 'az'}-google-{w}.png",full_page=True)
                print(locale or 'az',w,'visible')
        r=page.request.post(base+'/api/social/google',form=dict(lang='az',next='/account'),headers={'Origin':base},max_redirects=0)
        assert 300<=r.status<400
        url=urlsplit(r.headers['location'])
        assert url.hostname=='accounts.google.com'
        q=parse_qs(url.query)
        assert q['redirect_uri']==[base+'/api/social/google'] and q['code_challenge_method']==['S256']
        assert q['state'] and q['nonce'] and 'client_secret' not in q
        print('OAuth redirect verified locally. No provider contact.')
    finally:browser.close()

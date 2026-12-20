from playwright.sync_api import sync_playwright
from pathlib import Path
import sys, os, uuid, re, json
base=sys.argv[1]
assert base=='http://127.0.0.1:4396' and os.environ.get('TURSO_DATABASE_URL')=='file:.tmp-e2e.db'
rows=[]
with sync_playwright() as pw:
    client=pw.request.new_context(base_url=base,extra_http_headers={'Origin':base})
    def visit(route):
        response=client.get(route)
        assert response.ok and response.url.rstrip('/')==base+route.rstrip('/'),route
        html=response.text()
        hits=re.findall(r'claude|anthropic|chatgpt|openai|gemini|cursor|hallmark|trendyol|temu|obsidian|vault|REF-0|coding-style',html,re.I)
        non_css=re.sub(r'cursor\s*:', '', html, flags=re.I)
        findings=[v for v in hits if v.lower()!='cursor']+re.findall(r'cursor',non_css,re.I)
        rows.append(dict(route=route,raw=hits,findings=findings,nul=html.count('\x00')))
    for lang in ('','/en','/ru'):
        for slug in ('/account','/terms','/privacy','/checkout','/catalog'):
            visit(lang+slug)
    email=uuid.uuid4().hex+'@example.test'
    code=client.post('/api/customer',form=dict(email=email,action='otp-send')).json()['devCode']
    assert client.post('/api/customer',form=dict(email=email,code=code,action='otp-verify')).json()['success']
    for lang in ('','/en','/ru'):
        for slug in ('','/profil','/sifarisler','/sevimlilerim','/unvanlarim','/tehlukesizlik','/bildirisler'):
            visit(lang+'/account'+slug)
    assert client.post('/api/admin/auth',form=dict(account='owner',password=os.environ['ADMIN_OWNER_PASSWORD'])).ok
    for slug in ('','/products','/business-logic'):
        visit('/admin'+slug)
    client.dispose()
Path('qa/v42').mkdir(parents=True,exist_ok=True)
Path('qa/v42/ssr.json').write_text(json.dumps(rows,indent=2))
print(len(rows),[r for r in rows if r['findings'] or r['nul']][:3])
assert all(not r['findings'] and not r['nul'] for r in rows)

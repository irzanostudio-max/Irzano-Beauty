"""Local interactive account flows. Use through sandbox.py."""
import os,sys,uuid,time
from playwright.sync_api import sync_playwright,expect
base=sys.argv[1]
assert base=='http://127.0.0.1:4396' and os.environ['TURSO_DATABASE_URL']=='file:.tmp-e2e.db'
def run(browser):
    page=browser.new_page(viewport={'width':390,'height':844},reduced_motion='reduce')
    page.set_default_timeout(6000)
    loc=page.locator
    failures=[]
    page.on('pageerror',lambda err:failures.append(str(err)))
    email=uuid.uuid4().hex+'@example.test'
    def go(route):
        assert page.goto(base+route).ok
    def post(action,**fields):
        reply=page.request.post(base+'/api/customer',headers={'Origin':base,'Accept':'application/json'},form=dict(action=action,**fields))
        assert 'no-store' in reply.headers['cache-control']
        return reply.json()
    def ok(title):
        print(title,flush=True)
    go('/account')
    expect(loc('main h1')).to_have_count(1)
    expect(loc('main .recent')).to_have_count(0)
    ok('01 guest account')
    for url in ('terms','privacy'):
        expect(loc('main a[href="/'+url+'"]')).to_be_visible()
        go('/'+url)
        expect(loc('main h1')).to_be_visible()
        ok('02 terms' if url=='terms' else '03 privacy')
        go('/account')
    auth=loc('[data-auth-inline]')
    auth.locator('[data-channel=whatsapp]').click()
    expect(auth.locator('[name=phone]')).to_be_enabled()
    ok('04 WhatsApp tab')
    auth.locator('[data-channel=email]').click()
    expect(auth.locator('[name=email]')).to_be_enabled()
    ok('05 email tab')
    auth.locator('[data-mode]').click()
    expect(auth.locator('[name=password]')).to_be_visible()
    ok('06 password mode')
    auth.locator('[data-forgot]').click()
    expect(auth.locator('[name=email]')).to_be_visible()
    ok('07 password recovery entry')
    code=post('otp-send',email=email)['devCode']
    ok('08 challenge')
    assert not post('otp-verify',email=email,code=str((int(code)+1)%1000000).zfill(6))['success']
    ok('09 wrong code')
    assert post('otp-verify',email=email,code=code)['success']
    ok('10 verify')
    go('/account')
    expect(loc('.acct-dash')).to_be_visible()
    ok('11 overview')
    loc('.account-menu').click()
    expect(loc('#account-list a')).to_have_count(8)
    ok('12 navigation')
    page.keyboard.press('Escape')
    expect(loc('#account-list')).to_be_hidden()
    ok('13 escape')
    go('/account/profil')
    loc('[data-open-edit]').click()
    dlg=loc('[data-edit-profile]')
    expect(dlg).to_be_visible()
    assert page.evaluate("!!document.querySelector('[inert]')")
    ok('14 modal inert')
    save=dlg.locator('[data-profile-save]')
    expect(save).to_be_disabled()
    ok('15 clean profile')
    first=dlg.locator('[name=firstName]')
    first.fill('<abc>')
    save.click()
    expect(first).to_have_attribute('aria-invalid','true')
    ok('16 inline validation')
    first.fill('Sara')
    expect(first).not_to_have_attribute('aria-invalid','true')
    ok('17 error recovery')
    page.keyboard.press('Escape')
    expect(loc('[data-drop-changes]')).to_be_visible()
    ok('18 dirty guard')
    loc('[data-drop-changes]').click()
    expect(dlg).to_be_hidden()
    ok('19 discard')
    loc('[data-open-edit]').click()
    expect(first).to_have_value('')
    ok('20 rollback')
    first.fill('Sara')
    dlg.locator('[name=phone]').fill('+994501112233')
    page.evaluate('window.profileDocument=1')
    save.click()
    expect(dlg).to_be_hidden()
    expect(loc('[data-profile-value=phone]')).to_have_text('+994 50 ••• •• 33')
    assert page.evaluate('window.profileDocument')==1
    expect(loc('.acct-nav__name strong')).to_have_text('Sara')
    page.reload()
    expect(loc('.acct-dash__content')).to_contain_text('Sara')
    ok('21 profile persistence')
    with page.expect_response('**/api/account') as r:
        loc('select[name=locale]').select_option('ru')
    assert r.value.ok
    ok('22 locale')
    go('/account/unvanlarim')
    loc('.acct-disclosure summary').first.click()
    form=loc('.acct-disclosure form').first
    for key,value in dict(recipient='Sara',city='Baku',line1='Studio 1',postal='AZ1000').items():
        form.locator('[name='+key+']').fill(value)
    ok('23 postal input')
    form.locator('[type=submit]').click()
    expect(loc('.acct-addr')).to_have_count(1)
    ok('24 new address')
    loc('[data-edit-address]').click()
    addr=loc('[data-address-editor]')
    expect(addr.locator('[name=postal]')).to_have_value('AZ1000')
    ok('25 shared editor')
    addr.locator('[name=line1]').fill('Studio 2')
    addr.locator('[type=submit]').click()
    expect(loc('.acct-addr')).to_contain_text('Studio 2')
    ok('26 update address')
    go('/account/bildirisler')
    with page.expect_response('**/api/account') as r:
        loc('label.acct-switch').first.click()
    assert r.value.ok
    ok('27 notifications')
    go('/account/tehlukesizlik')
    password='TestPassword451!'
    loc('.acct [name=newPassword]').fill(password)
    loc('[name=confirmPassword]').fill(password)
    with page.expect_response('**/api/account') as r:
        loc('.acct form:has([name=newPassword]) [type=submit]').click()
    assert r.value.ok
    expect(loc('[data-recovery]')).to_be_visible()
    ok('28 first password')
    assert post('logout')['success']
    ok('29 logout')
    assert post('login',email=email,password=password)['success']
    ok('30 password login')
    go('/account/tehlukesizlik')
    loc('[data-recovery]').click()
    modal=loc('[data-auth-modal]')
    expect(modal.locator('[name=email]')).to_have_value(email)
    with page.expect_response(lambda r:r.url==base+'/api/customer' and r.request.method=='POST') as sent:
        modal.locator('[data-auth-submit]').click()
    code=sent.value.json()['devCode']
    ok('31 reset challenge')
    updated=dict(email=email,code=code,newPassword='AnotherTestPassword12!')
    modal.locator('[name=code]').fill(code)
    modal.locator('[name=newPassword]').fill(updated['newPassword'])
    with page.expect_response(lambda r:r.url==base+'/api/customer' and r.request.method=='POST') as changed:
        modal.locator('[data-auth-submit]').click()
    assert changed.value.ok
    page.wait_for_url('**/account**')
    expect(loc('main [data-auth-inline] [name=password]')).to_be_visible()
    expect(loc('.acct-dash')).to_have_count(0)
    ok('32 password reset')
    assert not post('reset-confirm',**updated)['success']
    ok('33 reject replay')
    assert not page.request.get(base+'/api/customer').json()['active']
    ok('34 revoke sessions')
    assert post('login',email=email,password=updated['newPassword'])['success']
    ok('35 new password login')
    assert not failures,failures
with sync_playwright() as pw:
    for driver in (pw.chromium,pw.webkit,pw.firefox):
        # Keep the real per-IP mutation budget active across engines.
        if driver==pw.firefox: time.sleep(61)
        print(driver.name,flush=True)
        browser=driver.launch()
        try: run(browser)
        finally: browser.close()

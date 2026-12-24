"""Local browser smoke test with synthetic records and no Codex connection."""
from playwright.sync_api import sync_playwright
from test_privacy import Privacy
from unittest.mock import Mock
t=Privacy('test_locked')
t.setUp()
s=t.s
s.snapshot=Mock()
s.snapshot.read.return_value=dict(id='demo',title='Private demo',projects=[],chats=[],brief=dict(version='1',status='ok',metrics=[],tasks=[],decision='',next=''),version='1',day='2030-01-01',also=[],parent=None)
s.desk=Mock()
try:
    with sync_playwright() as p:
        browser=p.chromium.launch()
        page=browser.new_context().new_page()
        page.set_default_timeout(5000)
        errors=[]
        page.on('pageerror',lambda err:errors.append(str(err)))
        page.goto('http://127.0.0.1:'+str(s.server_port))
        assert not page.locator('#atlas').count()
        page.locator('#loginLanguage').click()
        assert 'Sign in to Atlas.OG' in page.locator('#gate').inner_text()
        for code in ['wrong',s.access.issue()]:
            page.locator('#gate input[type=password]').fill(code)
            with page.expect_response('**/login') as login:page.locator('#gate button:not([type=button])').click()
            if code=='wrong':assert login.value.status==403
        page.locator('#atlas').wait_for()
        print('Errors',errors,'API calls',s.snapshot.read.call_count)
        assert not errors and s.snapshot.read.call_count and s.access.key
        assert page.locator('#atlas').is_visible(),page.locator('body').inner_text()[:150]
        assert any(c['httpOnly'] and c['sameSite']=='Strict' for c in page.context.cookies())
        url=page.url
        page.reload()
        page.locator('#atlas').wait_for()
        context=page.context
        other=context.new_page()
        other.goto(url)
        other.locator('#atlas').wait_for(timeout=3000)
        page.close()
        page=context.new_page()
        page.set_default_timeout(4000)
        page.goto(url)
        page.locator('#atlas').wait_for()
        page.locator('#lockMap').click()
        other.locator('#gate').wait_for(timeout=3000)
        other.close()
        page.locator('#gate').wait_for()
        assert not s.access.key
        page.clock.install()
        page.reload()
        page.locator('#gate input[type=password]').fill(s.access.issue())
        page.locator('#gate button:not([type=button])').click()
        page.locator('#atlas').wait_for()
        page.clock.fast_forward(601000)
        assert page.locator('#atlas').is_visible()
        page.clock.fast_forward(43200000)
        page.locator('#gate').wait_for()
        assert not s.access.key
        browser.close()
        print('Browser OK')
finally:t.doCleanups()

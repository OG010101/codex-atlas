"""Optional browser test. Only a synthetic session and localhost are used."""
from threading import Thread
from playwright.sync_api import sync_playwright
from server import make_server


def check():
    with make_server(0) as server, sync_playwright() as playwright:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = playwright.chromium.launch()
        try:
            page = browser.new_page(viewport={'width':960, 'height':850})
            page.set_default_timeout(4500)
            errors = []
            page.on('pageerror',lambda error: errors.append(str(error)))
            page.on('response',lambda r: errors.append(r.url) if r.status>=400 else None)
            origin = f'http://127.0.0.1:{server.server_port}'
            auth_requests = []
            page.on('request',lambda r: auth_requests.append(r.url) if r.url.endswith(('/login','/session/restore')) else None)
            page.goto(origin)
            assert not page.locator('#gate').is_visible()
            assert not page.locator('#lockMap').is_visible()
            page.locator('#atlas').wait_for()
            assert page.title() == 'Atlas.OG', page.title()
            assert page.locator('#homeLabel').text_content() == 'Atlas.OG'
            brand = page.locator('#home svg.brandmark')
            assert brand.is_visible()
            emblem = page.locator('#home svg.emblem')
            assert emblem.is_visible() and emblem.locator('circle').count() == 6
            assert emblem.bounding_box()['width'] == 39
            assert emblem.bounding_box()['x'] > brand.bounding_box()['x'] + brand.bounding_box()['width']
            language = page.locator('#language')
            language.click(timeout=1500)
            assert page.locator('html').get_attribute('lang') == 'en'
            page.get_by_text('3 projects · 11 chats',exact=True).wait_for()
            page.get_by_role('button',name='Open project · Orbit Planetarium').click()
            page.locator('#grid').click()
            page.get_by_text('Opening night script',exact=True).first.wait_for()
            page.locator('.fullChat').first.click()
            page.get_by_text('What did we decide about “Opening night script”?',exact=True).wait_for()
            page.locator('.dclose').click()
            field = page.locator('.tile textarea').first
            field.fill('Мой черновик')
            language.click()
            assert field.input_value() == 'Мой черновик'
            language.click()
            assert field.input_value() == 'Мой черновик'
            page.reload()
            page.get_by_text('3 projects · 11 chats',exact=True).wait_for()
            language.click()
            for mode in ('grid','tree','map'):
                page.locator('#'+mode).click()
                assert page.locator('#'+mode).get_attribute('aria-pressed')=='true'
            page.locator('#theme').click()
            page.get_by_role('button',name='Открыть проект · Планетарий «Орбита»').click()
            page.locator('.hub').wait_for()
            assert page.title().endswith(' · Atlas.OG'), page.title()
            assert not brand.is_visible() and not emblem.is_visible()
            page.locator('#grid').click()
            page.locator('.briefTabs').get_by_text('Задачи').click()
            page.get_by_text('Провести репетицию под куполом').first.wait_for()
            page.locator('.expand').first.click()
            page.locator('dialog[open]').wait_for()
            page.locator('#close').click()
            page.locator('#home').click()
            page.locator('#atlas').wait_for()
            assert brand.is_visible()
            page.reload()
            page.locator('#atlas').wait_for()
            assert not auth_requests
            assert not page.context.cookies()
            assert not page.locator('#lockMap').count()
            print('Demo browser OK')
        finally:
            browser.close()
            server.shutdown()
            assert not errors, errors


if __name__=='__main__':
    check()

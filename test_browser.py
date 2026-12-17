"""Offline regression test. No production Firebase or Cloudinary writes.
Run: python test_browser.py (requires playwright and Chromium).
"""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright, expect
import os, shutil

ROOT=Path(__file__).resolve().parent
os.chdir(ROOT)
server=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}/'
mock=r"""
let data=[
{id:'east',collection:'liveries',title:"Eastar Jet HL8764 <test>",addon:'iFly 737 MAX 8',category:'ifly737max',version:'v1.0',image:'https://example.test/cover.png',moreLink:'https://example.test/shot.png,https://example.test/shot2.png',link:'https://example.test/download',simulator:'msfs2024',createdAt:1700000000000,updatedAt:1700000000000},
{id:'legacy',collection:'liveries',title:'Legacy Fenix',addon:'Fenix A320',type:'fenix',image:'https://example.test/cover.png',link:'https://example.test/download',createdAt:1600000000000},
{id:'old',collection:'liveries',title:'Old PMDG',addon:'PMDG 737-800',category:'pmdg738',simulator:'msfs2020',image:'https://example.test/cover.png',link:'https://example.test/download',createdAt:1500000000000}
];
let notice={siteNoticeEnabled:true,siteNoticeTitle:{en:'Welcome',ko:'환영'},siteNoticeBody:{en:'<strong>Notice</strong><img src=x onerror="window.BAD=true"><script>window.BAD=true</script>',ko:'안내'},siteNoticeVersion:9};let user=null;let watcher;
window.mockState={calls:[],failSave:false,failLoad:false,get data(){return data},get notice(){return notice}};
export const supportsDrafts=true;
export async function listPublic(){if(window.mockState.failLoad)throw new Error('offline');return data.filter(x=>x.collection==='liveries');}
export async function listAdmin(){return data.slice();}
export async function isAdmin(u=user){return !!u;}
export function watchAuth(fn){watcher=fn;fn(user);}
export async function login(){user={uid:'admin'};watcher(user);return user;}
export async function logout(){user=null;watcher(null);}
export async function getNotice(){return notice;}
export async function saveNotice(n){notice=n;}
export async function saveLivery(old,payload,published){window.mockState.calls.push(old?.id||null);if(window.mockState.failSave){window.mockState.failSave=false;throw new Error('test failure');}const item={...old,...payload,id:old?.id||'new',collection:published?'liveries':'liveryDrafts',createdAt:old?.createdAt||Date.now(),updatedAt:Date.now()};data=data.filter(x=>x.id!==item.id);data.push(item);return item.id;}
export async function removeLivery(item){data=data.filter(x=>x.id!==item.id);}
"""
checks=[]
def ok(name):checks.append(name);print('PASS',name,flush=True)
with sync_playwright() as p:
    executable=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium') or shutil.which('google-chrome')
    browser=p.chromium.launch(executable_path=executable,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1280,'height':900})
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    # Every external route is intercepted; no production traffic.
    def route(r):
        u=r.request.url
        if u==base+'firebase.js':r.fulfill(status=200,content_type='text/javascript',body=mock)
        elif u.startswith(base):r.continue_()
        elif 'api.cloudinary.com' in u:
            r.fulfill(status=200,content_type='application/json',body='{"secure_url":"https://example.test/upload.png"}')
        elif u.startswith('https://example.test/'):
            r.fulfill(status=200,content_type='image/svg+xml',body='<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="#bbb"/></svg>')
        else:r.abort()
    page.route('**/*',route)
    page.goto(base)
    expect(page.locator('#noticeDialog')).to_be_visible()
    assert not page.evaluate('Boolean(window.BAD)')
    expect(page.locator('#noticeBody strong')).to_have_text('Notice')
    page.locator('#noticeDismiss').check();page.locator('#noticeDialog [data-close]').last.click()
    expect(page.locator('.livery-card')).to_have_count(2)
    assert 'Request Livery' not in page.locator('body').inner_text()
    ok('stage 1: request UI removed, notice retained and sanitized')
    page.locator('#lang-ko').click()
    expect(page.locator('#lang-ko')).to_have_class('active')
    expect(page.locator('#liveryGrid .card-title').first).to_contain_text('<test>')
    page.locator('#liveryGrid article[data-id=east] .cover').click()
    expect(page.locator('#galleryCount')).to_have_text('1 / 2')
    expect(page.locator('#galleryOriginal')).to_have_attribute('href','https://example.test/shot.png')
    page.keyboard.press('ArrowRight');expect(page.locator('#galleryCount')).to_have_text('2 / 2')
    page.keyboard.press('Escape');expect(page.locator('#galleryDialog')).not_to_be_visible()
    page.locator('article[data-id=legacy] .cover').click()
    expect(page.locator('#galleryCount')).to_have_text('1 / 1')
    expect(page.locator('#galleryOriginal')).to_have_attribute('href','https://example.test/cover.png')
    expect(page.locator('#galleryNext')).not_to_be_visible()
    page.keyboard.press('Escape')
    page.locator('article[data-id=east] .card-buttons button').first.click()
    expect(page.locator('#installBody')).to_contain_text('Community')
    expect(page.locator('#downloadLink')).to_have_attribute('href','https://example.test/download')
    page.keyboard.press('Escape')
    ok('stage 2: literal title, gallery single/multi image, installation guide')
    page.locator('[data-sim=msfs2020]').click();expect(page.locator('.livery-card')).to_have_count(1)
    page.locator('[data-sim=msfs2024]').click();page.locator('[data-category=ifly737max]').click();expect(page.locator('.livery-card')).to_have_count(1)
    page.locator('[data-category=all]').click();page.locator('#search').fill('hl-8764');expect(page.locator('.livery-card')).to_have_count(1)
    page.locator('#search').fill('');page.locator('#sort').select_option('name')
    expect(page.locator('.livery-card').first).to_have_attribute('data-id','east')
    ok('stage 3: simulator, aircraft, normalized search and sort')
    page.locator('#adminAccess').click();page.locator('#adminEmail').fill('admin@example.test');page.locator('#adminPassword').fill('test');page.locator('#loginBtn').click()
    expect(page.locator('.admin-row')).to_have_count(3)
    page.locator('.admin-row').filter(has_text='Eastar Jet').locator('.actions button').first.click()
    page.locator('#upTitle').fill('Eastar Jet HL8764 v2');page.evaluate('window.mockState.failSave=true')
    page.locator('#saveLivery').click();expect(page.locator('#editError')).to_contain_text('test failure')
    expect(page.locator('#editDialog')).to_be_visible()
    page.locator('#upPublished').uncheck();page.locator('#saveLivery').click()
    expect(page.locator('#editDialog')).not_to_be_visible();expect(page.locator('.admin-row')).to_have_count(3)
    assert page.evaluate('window.mockState.calls')==['east','east']
    assert page.evaluate("window.mockState.data.filter(x=>x.id==='east').length")==1
    ok('stage 2/3: edit retry keeps ID and private transition')
    page.locator('.admin-row').filter(has_text='Eastar Jet').locator('.actions button').first.click()
    page.locator('#upPublished').check();page.locator('#saveLivery').click();expect(page.locator('#editDialog')).not_to_be_visible()
    page.locator('#newLivery').click();expect(page.locator('#upTitle')).to_have_value('')
    expect(page.locator('#editTitle')).to_have_text('새 리버리 추가')
    page.locator('#fileMain').set_input_files({'name':'test.png','mimeType':'image/png','buffer':b'png'})
    expect(page.locator('#mainImgStatus')).to_contain_text('1 / 1')
    expect(page.locator('#upImage')).to_have_value('https://example.test/upload.png')
    page.locator('#editDialog [data-close]').click()
    assert page.evaluate("document.body.classList.contains('modal-open')")
    page.locator('[data-tab=settings]').click();expect(page.locator('#noticeTitleKo')).to_have_value('환영')
    page.locator('#noticeTitleKo').fill('새 공지');page.locator('#saveNotice').click()
    expect(page.locator('#toast')).to_contain_text('공지를 발행')
    assert page.evaluate('window.mockState.notice.siteNoticeTitle.ko')=='새 공지'
    page.locator('[data-tab=liveries]').click()
    page.locator('.admin-row').filter(has_text='Old PMDG').locator('.actions button').last.click()
    page.locator('#confirmDelete').click();expect(page.locator('.admin-row')).to_have_count(2)
    page.locator('#logout').click();expect(page.locator('#adminDialog')).not_to_be_visible()
    ok('stage 2/3: upload, nested modal, notice publishing, delete, logout')
    page.goto(base+'?livery=east');expect(page.locator('.livery-card')).to_have_count(1)
    expect(page.locator('#lang-ko')).to_have_class('active')
    expect(page.locator('#noticeDialog')).not_to_be_visible()
    ok('stage 3: deep link, language persistence, notice dismissal')
    page.set_viewport_size({'width':390,'height':844})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.locator('#sharedBanner button').click();expect(page.locator('.livery-card')).to_have_count(2)
    page.screenshot(path=str(ROOT.parent/'mobile-test.png'),full_page=True)
    page.set_viewport_size({'width':1280,'height':900})
    page.screenshot(path=str(ROOT.parent/'desktop-test.png'),full_page=True)
    assert not errors,errors
    ok('stage 4: mobile overflow and browser console errors')
    browser.close()
server.shutdown()
print(f'{len(checks)} regression groups passed.')

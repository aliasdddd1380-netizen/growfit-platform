from playwright.sync_api import sync_playwright
from pathlib import Path
import json,mimetypes
root=Path(__file__).resolve().parents[1]/'source/dist'; out=[]; errors=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 c=b.new_context(service_workers='block',viewport={'width':1440,'height':900})
 def route(r):
  from urllib.parse import urlparse
  u=urlparse(r.request.url)
  if u.hostname!='growfit.test':return r.abort()
  f=root/(u.path.lstrip('/') or 'index.html')
  if f.is_file():return r.fulfill(status=200,body=f.read_bytes(),content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
  return r.fulfill(status=404,body='missing')
 c.route('**/*',route)
 page=c.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://growfit.test/login.html?role=coach',wait_until='domcontentloaded',timeout=10000)
 page.locator('#password').fill('1234');page.locator('#confirmPin').fill('1234');page.locator('#submitBtn').click();page.wait_for_url('**/coach.html')
 page.locator('.nx-board').wait_for(timeout=3000)
 page.screenshot(path=str(root.parent.parent/'desktop.png'))
 page.locator('#next-menu').click();assert page.locator('body').evaluate("e=>e.classList.contains('next-compact')");page.locator('#next-menu').click()
 page.locator('#next-theme').click();assert page.locator('html').evaluate("e=>e.classList.contains('next-light')");page.locator('#next-theme').click()
 page.locator('.nx-heading button').click();assert page.evaluate('DB.clients.length')==1;page.evaluate("go({screen:null,cid:null})")
 for w in [320,360,390,430,768,1024,1280,1440,1920]:
  page.set_viewport_size({'width':w,'height':900});page.wait_for_timeout(250)
  out.append({'width':w,'scrollWidth':page.evaluate('document.documentElement.scrollWidth'),'overflow':page.evaluate('document.documentElement.scrollWidth>innerWidth')})
 page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(250);page.screenshot(path=str(root.parent.parent/'mobile.png'));page.locator('#next-menu').click();assert page.locator('#side').is_visible();page.keyboard.press('Escape');assert not page.locator('#side').is_visible()
 page.goto('http://growfit.test/student.html',wait_until='domcontentloaded');page.evaluate("DB.role='student';save();render(false)");assert page.locator('.nx-onboard').is_visible();out.append({'student_empty':True});b.close()
print(json.dumps({'checks':out,'page_errors':errors},ensure_ascii=False,indent=2))

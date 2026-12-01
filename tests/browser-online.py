"""Real Chromium + isolated temporary backend integration test."""
import os,sys,tempfile,subprocess,time,socket,urllib.request,json
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as temp:
    with socket.socket() as s: s.bind(('127.0.0.1',0));port=s.getsockname()[1]
    url=f'http://127.0.0.1:{port}'
    proc=subprocess.Popen([sys.executable,'-m','uvicorn','app:app','--host','127.0.0.1','--port',str(port)],cwd=root/'backend',env={**os.environ,'GROWFIT_DB_PATH':temp+'/test.sqlite'},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        for i in range(100):
            try: urllib.request.urlopen(url+'/api/v1/health',timeout=.2);break
            except Exception: time.sleep(.1)
        else: raise RuntimeError('Server unavailable')
        with sync_playwright() as p:
            b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
            context=b.new_context(viewport={'width':1440,'height':900},service_workers='block');page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            context.route('**/*',lambda route:route.continue_() if route.request.url.startswith(url+'/') else route.abort())
            page.goto(url+'/coach.html');page.wait_for_url('**/login.html');page.locator('#email').wait_for()
            page.locator('button',has_text='حساب ندارم').click();page.locator('#email').fill('coach@example.com');page.locator('#password').fill('correct horse battery');page.locator('#submitBtn').click();page.wait_for_url('**/coach.html');page.locator('.nx-board').wait_for(timeout=8000)
            assert page.evaluate('UI.unlocked && DB.role==="coach"'); assert page.evaluate('KEY.startsWith("growfit_account_")')
            page.evaluate("localStorage.setItem('growfit_full_v2',JSON.stringify({role:'coach',pin:'legacy',student:{},clients:[{id:'a'}]}))")
            page.locator('a',has_text='حساب و انتقال اطلاعات').click();page.wait_for_url('**/migration.html');page.on('dialog',lambda d:d.accept());page.locator('#fromLocal').click();page.locator('#list button').wait_for();assert 'انتقال موفق' in page.locator('#status').inner_text();assert page.evaluate("JSON.parse(localStorage.getItem('growfit_full_v2')).pin")=='legacy'
            page.locator('#logout').click();page.wait_for_url('**/login.html');page.goto(url+'/coach.html');page.wait_for_url('**/login.html');page.locator('#roleStudent').click();page.locator('button',has_text='حساب ندارم').click();page.locator('#email').fill('student@example.com');page.locator('#password').fill('correct horse battery');page.locator('#submitBtn').click();page.wait_for_url('**/student.html');page.locator('.nx-onboard').wait_for(timeout=8000);assert page.evaluate('DB.role')=='student';page.goto(url+'/coach.html');page.wait_for_url('**/student.html');page.locator('a',has_text='حساب و انتقال اطلاعات').click();page.wait_for_url('**/migration.html');assert page.locator('#list button').count()==0
            assert not errors,errors
            print('PASS: real Chromium registration, coach and student panel, protected routing, migration, legacy retention, logout, account isolation; no uncaught page errors')
            b.close()
    finally:
        proc.terminate();proc.wait(timeout=10)

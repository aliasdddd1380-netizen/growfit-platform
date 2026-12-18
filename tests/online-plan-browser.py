"""G01 delivery smoke test: real pages, separate role cookies, throwaway DB.
Run after source/build.py. Requires playwright and Chromium. No production writes.
"""
import os, shutil, socket, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PASSWORD = 'GrowFit-G01-Local-Test!'

def main():
    with tempfile.TemporaryDirectory(prefix='growfit-plan-qa-') as tmp:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        base = f'http://127.0.0.1:{port}'
        env = {**os.environ, 'GROWFIT_DB_PATH': str(Path(tmp)/'qa.sqlite3'), 'GROWFIT_PORT': str(port)}
        # This smoke test uses loopback, not the public Codespaces proxy.
        for key in ('CODESPACES','CODESPACE_NAME','GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN','GROWFIT_TRUST_PROXY_HEADERS'):
            env.pop(key, None)
        with open(Path(tmp)/'server.log', 'w+', encoding='utf-8') as log:
            proc = subprocess.Popen([sys.executable,'-m','uvicorn','app:app','--host','127.0.0.1','--port',str(port)],cwd=ROOT/'backend',env=env,stdout=log,stderr=subprocess.STDOUT)
            try:
                for _ in range(120):
                    if proc.poll() is not None:
                        raise RuntimeError('Test server exited')
                    try:
                        urllib.request.urlopen(base+'/api/v1/ready',timeout=1).close()
                        break
                    except OSError:
                        time.sleep(.25)
                else:
                    raise RuntimeError('Test server not ready')
                with sync_playwright() as p:
                    exe=shutil.which('chromium') or shutil.which('chromium-browser')
                    browser=p.chromium.launch(headless=True,args=['--no-sandbox','--disable-dev-shm-usage'],**({'executable_path':exe} if exe else {}))
                    ctx=browser.new_context(service_workers='block',viewport={'width':1440,'height':900})
                    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
                    def post(path,data,role=None):
                        headers={'Origin':base}
                        if role: headers['X-GrowFit-Role']=role
                        r=ctx.request.post(base+'/api/v1/'+path,data=data,headers=headers)
                        assert r.ok,(path,r.status,r.text())
                        return r.json()
                    ids={}
                    for role in ('coach','student'):
                        email=role+'@example.com'
                        post('auth/register',{'email':email,'password':PASSWORD,'role':role,'first_name':'آرمان','last_name':'آزادی','phone':'09121234567','gender':'male','privacy_consent':True})
                        ids[role]=post('auth/browser-login',{'email':email,'password':PASSWORD,'role':role})['id']
                    post('links/invite',{'email':'student@example.com'},'coach')
                    post(f'links/{ids["coach"]}/{ids["student"]}/decision',{'accept':True},'student')
                    coach, student=ctx.new_page(),ctx.new_page()
                    errors=[]
                    for page in (coach,student):
                        page.on('pageerror',lambda e:errors.append(str(e)))
                        page.on('dialog',lambda d:d.accept())
                    coach.goto(base+'/coach.html');student.goto(base+'/student.html')
                    assert coach.evaluate('GF_ACCOUNT.role')=='coach'
                    assert student.evaluate('GF_ACCOUNT.role')=='student'
                    coach.evaluate("A.newClient(); C().name='QA athlete'; go({ctab:'plan'})")
                    coach.locator('#np-t').fill('G01 delivery');coach.locator('#np-w').fill('2');coach.locator('#np-d').fill('1')
                    coach.evaluate("A.createPlan(); A.addEx(); curEx()[0].name='اسکوات'; save(); go({ctab:'send'})")
                    def send():
                        coach.locator('button[data-gf-intake="send-plan"]').click()
                        coach.locator('dialog select').select_option(ids['student'])
                        coach.locator('dialog button',has_text='ارسال آنلاین برنامه').click()
                        coach.locator('dialog').wait_for(state='detached',timeout=10000)
                    send()
                    student.wait_for_function("S().plan?.title==='G01 delivery'",timeout=15000)
                    student.locator('#app').get_by_text('اسکوات',exact=True).first.wait_for(timeout=8000)
                    delivery=student.evaluate('S().onlineDeliveryId')
                    assert delivery
                    student.reload();student.wait_for_function("S().plan?.title==='G01 delivery'")
                    assert student.evaluate('S().onlineDeliveryId')==delivery
                    student.evaluate("S().logs={'0-0':{fin:true,sets:{},date:iso()}}; save(); go({sTab:'diet'})")
                    coach.evaluate("C().plan.title='G01 update'; save(); render(false)")
                    send()
                    student.locator('#gf-online-plan-card').get_by_text('برنامه جدید: G01 update').wait_for(timeout=15000)
                    assert student.evaluate('S().plan.title')=='G01 delivery'
                    student.locator('#gf-online-plan-card button[data-gf-intake="online-accept"]').click()
                    student.wait_for_function("S().plan?.title==='G01 update'")
                    assert student.evaluate('S().onlinePlanArchive[0].logs["0-0"].fin')
                    assert not errors,errors
                    browser.close()
                    print('PASS: online send, student render, reload, update notification, archive, independent roles')
            except Exception:
                log.seek(0)
                print(log.read()[-4000:],file=sys.stderr)
                raise
            finally:
                proc.terminate();proc.wait(timeout=10)

if __name__=='__main__':
    main()

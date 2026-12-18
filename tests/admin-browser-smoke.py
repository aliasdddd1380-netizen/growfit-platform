import os,sys,time,socket,tempfile,subprocess,shutil
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp:
 env=os.environ.copy()
 env["GROWFIT_DB_PATH"]=str(Path(tmp)/"qa.sqlite")
 env["PYTHONPATH"]=str(root/"backend")
 env["GROWFIT_ADMIN_EMAIL"]="qa@example.test"
 env["GROWFIT_ADMIN_PASSWORD"]=os.urandom(24).hex()
 subprocess.run([sys.executable,str(root/"backend/admin_bootstrap.py")],cwd=root,env=env,check=True)
 s=socket.socket();s.bind(("127.0.0.1",0));port=s.getsockname()[1];s.close()
 proc=subprocess.Popen([sys.executable,"-m","uvicorn","app:app","--port",str(port)],cwd=root/"backend",env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 base="http://127.0.0.1:"+str(port)
 try:
  for _ in range(80):
   try:
    if urlopen(base+"/api/v1/health",timeout=1).status==200:break
   except Exception:time.sleep(.25)
  else:raise RuntimeError("server startup timeout")
  with sync_playwright() as p:
   system_chromium=shutil.which("chromium") or shutil.which("chromium-browser") or shutil.which("google-chrome")
   browser=p.chromium.launch(**({"executable_path":system_chromium} if system_chromium else {}))
   page=browser.new_page()
   errors=[]
   csp_events=[]
   page.expose_binding("__gfQaAdminCsp", lambda source, event: csp_events.append(event))
   page.add_init_script("""document.addEventListener('securitypolicyviolation', e => {
     window.__gfQaAdminCsp({directive:e.effectiveDirective,disposition:e.disposition}).catch(()=>{});
   });""")
   page.on("pageerror",lambda e:errors.append(str(e)+" | "+str(e.stack)))
   page.on("request",lambda q:print("ADMIN_REQUEST_AUTH",bool(q.headers.get("authorization"))) if "/api/v1/admin/accounts" in q.url else None)
   page.on("response",lambda q:print("ADMIN_RESPONSE",q.status,q.url) if "/api/v1/admin/accounts" in q.url else None)
   response=page.goto(base+"/admin.html",wait_until="networkidle")
   assert response and "default-src 'none'" in response.headers["content-security-policy"]
   assert "script-src-attr 'none'" in response.headers["content-security-policy-report-only"]
   page.locator("#app").wait_for(state="hidden")
   page.locator("#login").wait_for(state="visible")
   page.locator('#loginForm [name=email]').fill(env["GROWFIT_ADMIN_EMAIL"])
   page.locator('#loginForm [name=password]').fill(env["GROWFIT_ADMIN_PASSWORD"])
   with page.expect_response(lambda r: r.url == base+"/api/v1/admin/browser-login" and r.request.method == "POST") as login_response:
    page.locator("#loginForm button").click()
   assert login_response.value.status == 200, login_response.value.status
   page.locator("#app").wait_for(state="visible")
   page.locator("#login").wait_for(state="hidden")
   assert not page.evaluate("Boolean(sessionStorage.getItem('gf_admin_token'))")
   cookies=page.context.cookies(base+"/api/v1/admin/me")
   assert any(c["name"]=="gf_admin_session" and c["httpOnly"] and c["sameSite"]=="Strict" for c in cookies)
   page.locator('[data-view=accounts]').click()
   page.locator("#add").click()
   f=page.locator("#accountForm")
   for k,v in {"first_name":"Arman","last_name":"QA","email":"qa-user@example.test","phone":"09121234567","password":os.urandom(16).hex()}.items():f.locator('[name='+k+']').fill(v)
   f.locator('[name=role]').select_option("coach")
   f.locator('[name=gender]').select_option("male")
   with page.expect_response(lambda r: r.url == base+"/api/v1/admin/accounts" and r.request.method == "POST") as created_response:
    page.locator("#save").click()
   assert created_response.value.status == 201, (created_response.value.status, page.locator("#formError").inner_text())
   page.locator("#editor").wait_for(state="hidden")
   page.locator("#toast.show").wait_for(state="visible")
   page.get_by_text("qa-user@example.test", exact=True).wait_for(state="visible")
   found=page.evaluate("""async()=>{const r=await fetch('/api/v1/admin/accounts');return await r.json()}""")
   assert found["total"]==1,{"accounts":found,"toast":page.locator("#toast").inner_text(),"form_error":page.locator("#formError").inner_text()}
   account_id=found["items"][0]["id"]
   disabled=page.evaluate("""async(id)=>{const r=await fetch('/api/v1/admin/accounts/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({disabled:true})});return r.status}""",account_id)
   assert disabled==200
   # Reload and logout are part of normal functionality, with zero CSP violations.
   page.reload(wait_until="networkidle")
   page.locator("#app").wait_for(state="visible")
   page.locator("#logout").click()
   page.locator("#login").wait_for(state="visible")
   assert page.evaluate("async()=> (await fetch('/api/v1/admin/me')).status") == 401
   page.wait_for_timeout(250)
   print("ADMIN_FUNCTIONAL_CSP_VIOLATIONS",csp_events)
   assert not csp_events,csp_events
   # Deliberately trigger one inline script only AFTER zero-violation functional QA.
   # The intentional negative probe is not a functional regression.
   blocked=page.evaluate("""() => new Promise(resolve => {
      const timeout=setTimeout(()=>resolve(false),2000);
      document.addEventListener('securitypolicyviolation', e=>{
        if(e.disposition==='enforce' && e.effectiveDirective==='script-src-elem'){
          clearTimeout(timeout); resolve(!window.__gfUnexpectedInline);
        }
      });
      const script=document.createElement('script');script.textContent='window.__gfUnexpectedInline=true';document.body.append(script);
   })""")
   assert blocked, "Admin inline script was not demonstrably blocked"
   page.wait_for_timeout(250)
   assert any(e.get("disposition")=="enforce" for e in csp_events),csp_events
   assert all(e.get("directive")=="script-src-elem" and e.get("disposition") in ("enforce","report") for e in csp_events),csp_events
   print("ADMIN_EXPECTED_NEGATIVE_CSP_PROBE",csp_events)
   print("BROWSER_PAGE_ERRORS",errors)
   assert not errors,errors
   browser.close()
 finally:
  proc.terminate()
  try:proc.wait(timeout=8)
  except subprocess.TimeoutExpired:proc.kill()
print("GrowFit admin browser smoke passed")

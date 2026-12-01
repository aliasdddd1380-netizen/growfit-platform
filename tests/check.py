from pathlib import Path
from html.parser import HTMLParser
import subprocess,tempfile,json
from urllib.parse import urlsplit
root=Path(__file__).resolve().parents[1]/'source/dist'
class Parser(HTMLParser):
 def __init__(self): super().__init__(); self.ins=False; self.scripts=[]; self.buf=''
 def handle_starttag(self,t,a):
  if t=='script' and not dict(a).get('src') and dict(a).get('type','') in ('','text/javascript','application/javascript','module'): self.ins=True;self.buf=''
 def handle_data(self,d):
  if self.ins:self.buf+=d
 def handle_endtag(self,t):
  if t=='script' and self.ins:self.scripts.append(self.buf);self.ins=False
checks=[]
for f in sorted(root.glob('*.html')):
 p=Parser();p.feed(f.read_text())
 for i,s in enumerate(p.scripts):
  with tempfile.NamedTemporaryFile(suffix='.js',mode='w') as tmp:
   tmp.write(s);tmp.flush();r=subprocess.run(['node','--check',tmp.name],capture_output=True,text=True)
  checks.append({'file':f.name,'script':i,'pass':r.returncode==0,'error':r.stderr})
for f in root.glob('manifest*.json'):
 m=json.loads(f.read_text()); paths=[m['start_url']]+[i['src'] for i in m['icons']]
 for x in paths:checks.append({'file':f.name,'asset':x,'pass':(root/x).is_file()})
r=subprocess.run(['node','--check',str(root/'sw.js')],capture_output=True,text=True);checks.append({'file':'sw.js','pass':r.returncode==0,'error':r.stderr})
energy=subprocess.run(['node',str(Path(__file__).with_name('exercise-energy-engine.js'))],capture_output=True,text=True);print(energy.stdout,end='');checks.append({'file':'exercise-energy-engine.js','pass':energy.returncode==0,'error':energy.stderr})
manual=subprocess.run(['node',str(Path(__file__).with_name('phase3-manual-estimate-ui-smoke.js'))],capture_output=True,text=True);print(manual.stdout,end='');checks.append({'file':'phase3-manual-estimate-ui-smoke.js','pass':manual.returncode==0,'error':manual.stderr})
phase43=subprocess.run(['node',str(Path(__file__).with_name('phase4.3-resistance-adapter-smoke.js'))],capture_output=True,text=True);print(phase43.stdout,end='');checks.append({'file':'phase4.3-resistance-adapter-smoke.js','pass':phase43.returncode==0,'error':phase43.stderr})
phase44=subprocess.run(['node',str(Path(__file__).with_name('phase4.4-resistance-model-validation.js'))],capture_output=True,text=True);print(phase44.stdout,end='');checks.append({'file':'phase4.4-resistance-model-validation.js','pass':phase44.returncode==0,'error':phase44.stderr})
phase45=subprocess.run(['node',str(Path(__file__).with_name('phase4.5-bodyweight-validation.js'))],capture_output=True,text=True);print(phase45.stdout,end='');checks.append({'file':'phase4.5-bodyweight-validation.js','pass':phase45.returncode==0,'error':phase45.stderr})
phase461=subprocess.run(['node',str(Path(__file__).with_name('phase4.6.1-locomotion-validation.js'))],capture_output=True,text=True);print(phase461.stdout,end='');checks.append({'file':'phase4.6.1-locomotion-validation.js','pass':phase461.returncode==0,'error':phase461.stderr})
phase462=subprocess.run(['node',str(Path(__file__).with_name('phase4.6.2-cycling-validation.js'))],capture_output=True,text=True);print(phase462.stdout,end='');checks.append({'file':'phase4.6.2-cycling-validation.js','pass':phase462.returncode==0,'error':phase462.stderr})
phase463=subprocess.run(['node',str(Path(__file__).with_name('phase4.6.3-aerobic-validation.js'))],capture_output=True,text=True);print(phase463.stdout,end='');checks.append({'file':'phase4.6.3-aerobic-validation.js','pass':phase463.returncode==0,'error':phase463.stderr})
phase464=subprocess.run(['node',str(Path(__file__).with_name('phase4.6.4-interval-validation.js'))],capture_output=True,text=True);print(phase464.stdout,end='');checks.append({'file':'phase4.6.4-interval-validation.js','pass':phase464.returncode==0,'error':phase464.stderr})
phase465=subprocess.run(['node',str(Path(__file__).with_name('phase4.6.5-sport-validation.js'))],capture_output=True,text=True);print(phase465.stdout,end='');checks.append({'file':'phase4.6.5-sport-validation.js','pass':phase465.returncode==0,'error':phase465.stderr})
phase466=subprocess.run(['node',str(Path(__file__).with_name('phase4.6.6-mixed-validation.js'))],capture_output=True,text=True);print(phase466.stdout,end='');checks.append({'file':'phase4.6.6-mixed-validation.js','pass':phase466.returncode==0,'error':phase466.stderr})
phase51=subprocess.run(['node',str(Path(__file__).with_name('phase5.1-panel-integration.js'))],capture_output=True,text=True);print(phase51.stdout,end='');checks.append({'file':'phase5.1-panel-integration.js','pass':phase51.returncode==0,'error':phase51.stderr})
phase52=subprocess.run(['node',str(Path(__file__).with_name('phase5.2-panel-integration.js'))],capture_output=True,text=True);print(phase52.stdout,end='');checks.append({'file':'phase5.2-panel-integration.js','pass':phase52.returncode==0,'error':phase52.stderr})
domain=subprocess.run(['node',str(Path(__file__).with_name('domain-smoke.js'))],capture_output=True,text=True);print(domain.stdout,end='');checks.append({'file':'domain-smoke.js','pass':domain.returncode==0,'error':domain.stderr})
print(json.dumps(checks,indent=2));raise SystemExit(not all(c['pass'] for c in checks))

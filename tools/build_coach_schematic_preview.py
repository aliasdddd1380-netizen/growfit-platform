"""Generate optional coach-only bundle from the existing internal preview."""
import json,re,subprocess,sys,tempfile
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8")
root=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp:
 p=Path(tmp)/'preview.html'
 subprocess.run([sys.executable,str(root/'tools/build_schematic_standalone.py'),str(p)],check=True)
 html=p.read_text(encoding='utf-8')
# Bridge only the selection ID, never any user/plan data. Existing preview retains its standalone behavior.
needle='render();for(const b of $(\'results\').children)'
assert html.count(needle)==1
html=html.replace(needle,"render();if(parent!==window)parent.postMessage({channel:'growfit-coach-schematic-v1',type:'selection',id},'*');for(const b of $('results').children)",1)
needle='refresh();window.GROWFIT_MVP_PREVIEW={engine,picker};'
assert html.count(needle)==1
html=html.replace(needle,needle+"if(parent!==window){window.addEventListener('message',e=>{if(e.source===parent&&e.data?.channel==='growfit-coach-schematic-v1'&&e.data.type==='select'&&engine.search().some(x=>x.exerciseId===e.data.id))choose(e.data.id)});parent.postMessage({channel:'growfit-coach-schematic-v1',type:'ready'},'*');}",1)
cat=json.loads((root/'source/src/exercise-intelligence/exercise-catalog.v1.json').read_text(encoding='utf-8'))
records=[{'id':r['exerciseId'],'name':r['names']['fa'],'m':r['legacy']['legacyPrimaryCategory'],'s':r['legacy']['legacySecondaryCategory']} for r in cat['records']]
def js(v):return json.dumps(v,ensure_ascii=False).replace('<','\\u003c').replace('\u2028','\\u2028').replace('\u2029','\\u2029')
css='.gf-coach-schematic-dialog{width:min(1200px,96vw);max-width:96vw;height:92vh;max-height:92vh;overflow:auto;border:1px solid #64748b;border-radius:16px;padding:12px;background:#111b2a;color:#edf3f9;direction:rtl}.gf-coach-schematic-dialog::backdrop{background:#0009}.gf-coach-schematic-bar{display:flex;justify-content:space-between;align-items:center;gap:8px}.gf-coach-schematic-dialog iframe{width:100%;height:65vh;border:0;border-radius:8px;background:#09111e}.gf-coach-schematic-dialog p{font-size:13px;margin:8px 0}.gf-coach-schematic-trigger{margin:8px 0}'
code=(root/'source/src/exercise-intelligence/coach-schematic-preview.js').read_text(encoding='utf-8')
assert not re.search(r'</script',code,re.I)
# Use a late script so legacy lexical bindings are initialized. The source HTML is escaped.
print('<style>'+css+'</style><script>const GF_COACH_PREVIEW_HTML='+js(html)+';const GF_COACH_PREVIEW_RECORDS='+js(records)+';\n'+code+'</script>')

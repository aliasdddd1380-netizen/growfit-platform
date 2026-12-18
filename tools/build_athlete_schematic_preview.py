"""Generate read-only, opt-in student bundle, with no remote dependencies."""
import json,re,sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
root=Path(__file__).resolve().parents[1]
dev=root/'source/dev/exercise-intelligence'
html=(dev/'mvp.html').read_text(encoding='utf-8')
# Use the exact detail panel and styles; omit all exercise search / selection controls.
head=html.split('</head>',1)[0]+'</head>'
section=html.split('<section class="panel"><h2>۲. نمایش عضلات تمرین</h2>',1)[1].split('</section>',1)[0]
section=section.replace('<p id="exerciseTitle">یک تمرین از فهرست انتخاب کن.</p>','<h2 id="exerciseTitle">در حال دریافت حرکت…</h2>')
section=re.sub(r'<div id="variantBar".*?</div>','',section,count=1)
html=head+'<body><main class="page"><p class="notice">پیش‌نمایش داخلی و تقریبی؛ داده علمی و مجوز تصویر هنوز تأیید نهایی نشده‌اند. برای تشخیص پزشکی یا تجویز تمرین نیست.</p><div id="error" class="error" role="alert"></div><section class="panel">'+section+'</section></main>'+''.join('<script src="'+p+'"></script>' for p in ['prototype-assets-data.js','mvp-data.js','../../src/exercise-intelligence/muscle-map-core.js','../../src/exercise-intelligence/schematic-engine.js','athlete-mvp-preview.js'])+'</body></html>'
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(dev/m[1]).read_text(encoding='utf-8')+'</style>',html)
def inline(m):
 content=(dev/m[1]).read_text(encoding='utf-8')
 assert not re.search(r'</script',content,re.I)
 return '<script data-gf-athlete-code>\n'+content+'\n</script>'
html=re.sub(r'<script src="([^"]+)"></script>',inline,html)
cat=json.loads((root/'source/src/exercise-intelligence/exercise-catalog.v1.json').read_text(encoding='utf-8'))
records=[{'id':r['exerciseId'],'name':r['names']['fa'],'m':r['legacy']['legacyPrimaryCategory'],'s':r['legacy']['legacySecondaryCategory']} for r in cat['records']]
def js(v):return json.dumps(v,ensure_ascii=False).replace('<','\\u003c').replace('\u2028','\\u2028').replace('\u2029','\\u2029')
css='.gf-athlete-schematic-dialog{width:min(760px,96vw);max-width:96vw;height:90vh;height:90dvh;max-height:92vh;overflow:auto;border:1px solid #64748b;border-radius:16px;padding:12px;background:#111b2a;color:#edf3f9;direction:rtl}.gf-athlete-schematic-dialog::backdrop{background:#0009}.gf-athlete-schematic-bar{display:flex;justify-content:space-between;align-items:center;gap:8px}.gf-athlete-schematic-dialog iframe{width:100%;height:68vh;height:68dvh;border:0;border-radius:8px;background:#09111e}.gf-athlete-schematic-dialog p{font-size:13px;margin:8px 0}.gf-athlete-schematic-trigger{margin:8px 0}'
code=(root/'source/src/exercise-intelligence/athlete-schematic-preview.js').read_text(encoding='utf-8')
assert not re.search(r'</script',code,re.I)
print('<style>'+css+'</style><script>const GF_ATHLETE_PREVIEW_HTML='+js(html)+';const GF_ATHLETE_PREVIEW_RECORDS='+js(records)+';\n'+code+'</script>')

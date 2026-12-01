from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]/'source'
source=root/'src/exercise-intelligence'; draft=source/'mvp-draft'
files={'catalog':source/'exercise-catalog.v1.json','registry':source/'muscle-registry.v1.json','variantCatalog':draft/'exercise-variants.v1.draft.json','relationCatalog':draft/'exercise-muscle-relations.v2.draft.json','profileCatalog':draft/'base-execution-profiles.draft.json'}
data={k:json.loads(p.read_text(encoding='utf-8')) for k,p in files.items()}
(root/'dev/exercise-intelligence/mvp-data.js').write_text('window.GROWFIT_MVP_DATA = '+json.dumps(data,ensure_ascii=True,separators=(',',':'))+';\n',encoding='utf-8')

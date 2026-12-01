from pathlib import Path
import re, sys
root=Path(__file__).resolve().parents[1]/'source/dev/exercise-intelligence'
html=(root/'mvp.html').read_text(encoding='utf-8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (root/m[1]).read_text(encoding='utf-8')+'</style>',html)
def inline(m):
    content=(root/m[1]).read_text(encoding='utf-8')
    if re.search(r'</script',content,re.I): raise ValueError('Unexpected script terminator in '+m[1])
    return '<script>\n'+content+'\n</script>'
html=re.sub(r'<script src="([^"]+)"></script>',inline,html)
Path(sys.argv[1]).write_text(html,encoding='utf-8')

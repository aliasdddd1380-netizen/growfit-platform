#!/usr/bin/env python3
"""Post-build integration for the GrowFit Phase 7.1 energy engine + schematic + set timer."""
from pathlib import Path
import subprocess, sys, os, shutil, re, tempfile

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "source"
DIST = SRC / "dist"
TOOLS = ROOT / "tools"
os.chdir(ROOT)

def run(script, capture=False):
    cmd=[sys.executable, str(TOOLS/script)]
    if capture:
        fd, temp_path = tempfile.mkstemp(prefix="gf-athlete-bundle-", suffix=".html")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as output:
                subprocess.run(cmd, check=True, stdout=output)
            return Path(temp_path).read_text(encoding="utf-8")
        finally:
            try: os.remove(temp_path)
            except FileNotFoundError: pass
    subprocess.run(cmd, check=True)

# Build internal-preview schematic data bundles from the reviewed source assets.
run("build_body_heat_bundle.py")
run("build_exercise_workspace_assets.py")
coach_path = DIST / "coach.html"
student_path = DIST / "student.html"
coach = coach_path.read_text(encoding="utf-8")
student = student_path.read_text(encoding="utf-8")

# Mount the integrated schematic picker inside the existing coach plan tab.
old_section = """${day.ex.map((e,i)=>exCard(e,i)).join('')||'<div class="empty sm">حرکتی اضافه نشده</div>'}
 ${dayExtras(c)}<div class="card"><h3>افزودن حرکت</h3>${fld('سیستم تمرینی',`<select onchange="UI.nsys=this.value;render()">${sp.sys.map(k=>`<option value="${k}"${k===nsys?' selected':''}>${SYS[k].n}</option>`).join('')}</select>`)}<p class="mut sm" style="margin-bottom:10px">${ns.h}</p><button class="btn pri" style="margin:0" onclick="A.addEx()">${ns.g?'+ افزودن گروه ('+fa(ns.g)+' حرکت)':'+ افزودن حرکت'}</button></div>"""
new_section = """<div id="gf-exercise-workspace-root"></div>
 ${day.ex.map((e,i)=>exCard(e,i)).join('')||'<div class="empty sm">حرکتی اضافه نشده</div>'}
 ${dayExtras(c)}"""
if coach.count(old_section) == 1:
    coach = coach.replace(old_section, new_section, 1)
elif coach.count('id="gf-exercise-workspace-root"') == 1:
    # This source package already contains the workspace mount point.
    pass
else:
    raise SystemExit(f"Coach plan insertion anchor mismatch: {coach.count(old_section)}; existing workspace roots: {coach.count('id=\\"gf-exercise-workspace-root\\"')}")

replacements = [
    ("sy.g?fld('گروه',sel(b+'.g',e.g||'A',LETTERS.map(l=>[l,l]),1))",
     "sy.g?fld('گروه',`<span class=\"chip\">${esc(e.g||'A')}</span>`)"),
    ("${fld('سیستم تمرینی',`<select data-gf-plan=\"system\" data-gf-i=\"${i}\">${opts.map(o=>`<option value=\"${o}\"${o===key?' selected':''}>${SYS[o].n}</option>`).join('')}</select>`)}",
     "${fld('سیستم تمرینی',sy.g?`<span class=\"chip\">${esc(sy.n)}</span>`:`<select data-gf-plan=\"system\" data-gf-i=\"${i}\">${opts.map(o=>`<option value=\"${o}\"${o===key?' selected':''}>${SYS[o].n}</option>`).join('')}</select>`)}"),
    ("f==='rest'&&sy.g?['rest','استراحت دور (ث)',1]",
     "f==='rest'&&sy.g?['rest','استراحت پس از گروه (ث)',1]"),
    ("if(isPy(e))F=F.filter(x=>x[0]!=='sets');",
     "if(isPy(e))F=F.filter(x=>x[0]!=='sets');if(sy.g&&pos!==mem.length)F=F.filter(x=>x[0]!=='rest');"),
    ("const X=(sy.x||[]);",
     "const X=(sy.x||[]).filter(([f])=>!(sy.g&&f==='ir'&&pos===mem.length));"),
    ("$('#app').innerHTML=view();if(keep)scrollTo(0,y);",
     "$('#app').innerHTML=view();if(globalThis.GrowFitExerciseWorkspace)globalThis.GrowFitExerciseWorkspace.afterRender();if(keep)scrollTo(0,y);"),
]
for old,new in replacements:
    old_count = coach.count(old)
    if old_count == 1:
        coach = coach.replace(old,new,1)
    elif old_count == 0 and coach.count(new) >= 1:
        # The same integration rule is already present in this source revision.
        continue
    else:
        raise SystemExit(f"Coach integration anchor mismatch ({old[:65]}): old={old_count}, new={coach.count(new)}")

# Internal-preview-only styles and data modules. No schematic scripts load on the athlete plan editor.
head_tags = ('<link rel="stylesheet" href="/gf-body-heat-map.css">'
             '<link rel="stylesheet" href="/gf-exercise-workspace.css">'
             '<script src="/gf-body-heat-assets.js"></script>'
             '<script src="/gf-body-heat-data.js"></script>'
             '<script src="/gf-body-heat-map.js"></script>'
             '<script src="/gf-exercise-workspace-rules.js"></script>')
if coach.count('</head>') != 1:
    raise SystemExit("Coach head insertion anchor mismatch")
if 'gf-body-heat-map.css' not in coach:
    coach = coach.replace('</head>', head_tags + '</head>', 1)
coach_scripts = '<script src="/gf-exercise-workspace.js"></script><script src="/growfit-exercise-timer-v9.js"></script>'
if coach.count('</body>') != 1:
    raise SystemExit("Coach body insertion anchor mismatch")
for tag in coach_scripts.split('<script src="')[1:]:
    src = tag.split('"',1)[0]
    if src not in coach:
        coach = coach.replace('</body>', '<script src="'+src+'"></script></body>', 1)

# Add the read-only athlete schematic trigger to exercise blocks; keep the student picker disabled.
old_exblock = 'function exBlock(e,L){return exBlockX(e,L)}'
if student.count(old_exblock) == 1:
    student = student.replace(old_exblock,
        'function exBlock(e,L){return exBlockX(e,L)+(globalThis.GrowFitAthleteSchematicTrigger?.(e)||"")}', 1)
elif student.count('GrowFitAthleteSchematicTrigger?.(e)') == 0:
    raise SystemExit("Student exercise-block anchor mismatch: no existing athlete schematic trigger")
student_heat_tags = ('<script src="/gf-body-heat-assets.js"></script>'
                     '<script src="/gf-body-heat-data.js"></script>'
                     '<script src="/gf-body-heat-map.js"></script>')
if student.count('</head>') != 1:
    raise SystemExit("Student head insertion anchor mismatch")
if 'gf-body-heat-assets.js' not in student:
    student = student.replace('</head>', student_heat_tags + '</head>', 1)
athlete_bundle = run("build_athlete_schematic_preview.py", capture=True)
if 'GF_ATHLETE_PREVIEW_HTML' not in student:
    student = student.replace('</body>', athlete_bundle + '</body>', 1)
if 'growfit-exercise-timer-v9.js' not in student:
    student = student.replace('</body>', '<script src="/growfit-exercise-timer-v9.js"></script></body>', 1)
student_path.write_text(student, encoding="utf-8")
coach_path.write_text(coach, encoding="utf-8")

# Copy timer script to the served dist folder.
shutil.copy2(TOOLS / "growfit-exercise-timer-v9.js", DIST / "growfit-exercise-timer-v9.js")

# Update offline cache manifest for the new internal-preview assets.
sw = (SRC / "static" / "sw.js").read_text(encoding="utf-8")
sw = sw.replace("const V='growfit-next-04-6-4-energy-3-2';", "const V='growfit-next-04-6-4-phase7-schematic-timer-1';")
assets = [
    'gf-body-heat-assets.js','gf-body-heat-data.js','gf-body-heat-map.js',
    'gf-body-heat-map.css','gf-exercise-workspace.js','gf-exercise-workspace.css',
    'gf-exercise-workspace-rules.js','gf-schematic-map-assets.js',
    'gf-schematic-map-data.js','gf-schematic-map-core.js',
    'gf-schematic-map-picker.js','gf-schematic-engine.js',
    'growfit-exercise-timer-v9.js'
]
match = re.search(r"const FILES=\[(.*?)\];", sw, re.S)
if not match:
    raise SystemExit('Service-worker precache array not found')
existing = set(re.findall(r"'([^']+)'", match.group(1)))
missing = [name for name in assets if name not in existing]
if missing:
    replacement = match.group(1) + ',' + ','.join("'" + name + "'" for name in missing)
    sw = sw[:match.start(1)] + replacement + sw[match.end(1):]
(SRC / "static" / "sw.js").write_text(sw, encoding="utf-8")
shutil.copy2(SRC / "static" / "sw.js", DIST / "sw.js")

print("Integrated schematic picker, athlete read-only schematic, body heat map, and v9 set timer.")

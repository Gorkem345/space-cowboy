# Builds race/steps/stepNN.js (N = 1..15) from src/game.js and race/steps-code.js (the code shown on the slides).
# Markers: a line ending in //@a or //@a-b exists only in steps a..b; a block between //#a or //#a-b and //#end likewise.
import re, json, difflib, sys, os
SRC, OUT = (sys.argv[1], sys.argv[2]) if len(sys.argv) > 2 else ('race/_build/game.src.js', 'race')   # run from the Week09 folder
TITLES = {1: 'the bare race: a track, a car, a camera', 2: 'texture maps: asphalt, grass, kerbs', 3: 'pictures: billboards, banners, livery',
  4: 'cylindrical mapping: tyres and tyre walls', 5: 'spherical mapping: sky, globe, helmet', 6: 'environment map: reflections of the sky',
  7: 'dynamic environment map: a cube camera', 8: 'render to texture: the TV screen', 9: 'post-processing: speed blur, bloom, vignette',
  10: 'minimap: one more camera, composited', 11: 'blob shadow', 12: 'planar projected shadow', 13: 'shadow mapping',
  14: 'shadow-map quality: size, bias, filtering', 15: 'cascaded shadow maps'}
PANEL = {14: "'panel on the right'"}
TSL = ['vec2', 'vec3', 'vec4', 'float', 'atan', 'asin', 'fract', 'select', 'abs', 'dFdx', 'dFdy', 'texture', 'positionGeometry', 'positionWorld',
       'cameraPosition', 'reflect', 'normalWorld', 'pass', 'uniform', 'screenUV']
src = open(SRC).read().split('\n')
def rng(t):
    a, _, b = t.partition('-'); return int(a), int(b) if b else 99
def step_lines(n):
    out, stack = [], []
    for line in src:
        m = re.match(r'^\s*//#(\d+(?:-\d+)?|end)\s*$', line)
        if m:
            if m.group(1) == 'end': stack.pop()
            else: stack.append(rng(m.group(1)))
            continue
        if not all(a <= n <= b for a, b in stack): continue
        m = re.search(r'\s*//@(\d+(?:-\d+)?)\s*$', line)
        if m:
            a, b = rng(m.group(1))
            if not (a <= n <= b): continue
            line = line[:m.start()]
        if line.lstrip().startswith('// ── STEP') and out and out[-1].strip(): out.append('')
        line = line.rstrip()
        out.append(line)
    text = '\n'.join(out).replace('$N', str(n)).replace('$TITLE', TITLES[n]).replace('$PANEL', PANEL.get(n, 'null'))
    body = text.split('/*TSL*/', 1)
    used = [t for t in TSL if re.search(r'(?<![\w.])' + t + r'\b', body[1])]
    imp = f"import {{ {', '.join(used)} }} from 'three/tsl';" if used else ''
    text = body[0] + imp + body[1]
    text = re.sub(r'\n{3,}', '\n\n', text).replace('\n\n\n', '\n\n')
    return text.split('\n')
os.makedirs(OUT + '/steps', exist_ok=True)

# ---- lib.js: the source of each exported function / class / constant, and of each paint.* picture
LIB = open(os.path.join(OUT, 'lib.js')).read().split('\n')
def code_only(line):                                   # a line without strings and // comments, for brace counting
    line = re.sub(r"'(?:[^'\\]|\\.)*'|\"(?:[^\"\\]|\\.)*\"|`[^`]*`", '""', line)
    return line.split('//')[0]
def block(start):                                      # last line of the statement / block starting at `start`
    depth, opened = 0, False
    for k in range(start, len(LIB)):
        c = code_only(LIB[k])
        for ch in c:
            if ch == '{': depth += 1; opened = True
            elif ch == '}': depth -= 1
        if opened and depth == 0: return k
        if not opened and c.rstrip().endswith(';'): return k
    return len(LIB) - 1
def lead(start, indent=''):                            # include the comment / code lines directly above (up to a blank line)
    k = start
    while k > 0 and LIB[k - 1].strip() and (not indent or LIB[k - 1].startswith(indent + '//')): k -= 1
    return k
SECTIONS = {}
for k, line in enumerate(LIB):
    m = re.match(r'^export (?:function|class|const) (\w+)', line)
    if m and m.group(1) != 'paint':
        SECTIONS[m.group(1)] = (lead(k), block(k))
    m = re.match(r'^  (\w+)\(.*\) \{$', line)          # a member of `export const paint = {`
    if m and any(l.startswith('export const paint') for l in LIB[:k]):
        SECTIONS['paint.' + m.group(1)] = (lead(k, '  '), block(k))
helpers = []
for name in ('rng', 'canvas', 'speckle', 'noise3'):
    for k, line in enumerate(LIB):
        if re.match(r'^(?:function|const) ' + name + r'\b', line): helpers.append((lead(k), block(k)))
RACE_LIB = {n: {'nos': list(range(a + 1, b + 2)), 'lines': LIB[a:b + 1]} for n, (a, b) in SECTIONS.items()}
hl_lines, hl_nos = [], []
for a, b in sorted(helpers):
    if hl_lines: hl_lines.append(''); hl_nos.append(0)
    hl_lines += LIB[a:b + 1]; hl_nos += list(range(a + 1, b + 2))
RACE_LIB['paint helpers'] = {'nos': hl_nos, 'lines': hl_lines}
ORDER = ['makeTrack', 'makeCar', 'makeScenery', 'buildScenery', 'Driver', 'CameraRig', 'run', 'SUN_DIR'] + \
        [k for k in SECTIONS if k.startswith('paint.')] + ['paint helpers', 'panel']
def lib_used(lines):
    body = '\n'.join(l for l in lines if not l.startswith('import'))
    used = set()
    for name in ORDER:
        if name == 'paint helpers': continue
        pat = re.escape(name) + (r'\(' if name.startswith('paint.') else r'\b(?!\s*:)')
        if re.search(r'(?<![\w.])' + pat, body): used.add(name)
    if any(u.startswith('paint.') for u in used): used.add('paint helpers')
    return used

steps, prev, all_steps, all_uses = [], [], {}, {}
for n in range(1, 16):
    L = step_lines(n)
    open(f'{OUT}/steps/step{n:02d}.js', 'w').write('\n'.join(L) + '\n')
    base = all_steps[{11: 6, 15: 13}[n]] if n in (11, 15) else prev   # Thursday starts from Monday's step 6
    norm = lambda X: ['// header' if k == 0 else x for k, x in enumerate(X)]   # the title line always changes: ignore it
    sm = difflib.SequenceMatcher(a=norm(base), b=norm(L), autojunk=False)
    rows = []
    for group in sm.get_grouped_opcodes(1):
        if rows: rows.append([0, '', 'gap'])
        for tag, i1, i2, j1, j2 in group:
            if tag == 'equal':
                for j in range(j1, j2): rows.append([j + 1, L[j], 'ctx'])
            else:
                for i in range(i1, i2):
                    if base[i].strip(): rows.append([0, base[i], 'del'])
                for j in range(j1, j2):
                    if L[j].strip(): rows.append([j + 1, L[j], 'add'])
    uses = lib_used(L); all_uses[n] = uses
    new = uses if n == 1 else uses - all_uses[{11: 6, 15: 13}.get(n, n - 1)]
    tabs = [x for x in ORDER if x in new]
    steps.append({'n': n, 'title': TITLES[n], 'file': f'steps/step{n:02d}.js', 'lines': len(L), 'rows': rows, 'lib': tabs})
    print(n, len(L), 'lines;', sum(r[2] == 'add' for r in rows), 'added,', sum(r[2] == 'del' for r in rows), 'removed; lib tabs:', ', '.join(tabs))
    prev = L; all_steps[n] = L
open(f'{OUT}/steps-code.js', 'w').write('/* generated by build_steps.py from src/game.js — the diff of each step against the previous one */\nwindow.RACE_STEPS = ' + json.dumps(steps, ensure_ascii=False) + ';\nwindow.RACE_LIB = ' + json.dumps(RACE_LIB, ensure_ascii=False) + ';\n')

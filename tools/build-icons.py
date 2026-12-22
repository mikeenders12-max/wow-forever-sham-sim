#!/usr/bin/env python3
"""Baut die Icon-Sprite für die Oberfläche (web/icons.jpg + src/data/icons.json).

Item-Icons: Namen aus dem Forever-Loot-Addon (ForeverLoot/Data.lua), Bilder aus
github.com/Gethe/wow-ui-textures (ICONS). Talent-Icons aus src/data/talentLayout.ts.
Aufruf: python3 tools/build-icons.py <cache-ordner>
"""
import concurrent.futures, io, json, os, re, subprocess, sys, urllib.request
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cache = sys.argv[1] if len(sys.argv) > 1 else '/tmp/icon-cache'
os.makedirs(cache, exist_ok=True)
SIZE, COLS = 36, 32

def fetch(url, path):
    if not os.path.exists(path):
        urllib.request.urlretrieve(url, path)
    return path

data = open(fetch('https://raw.githubusercontent.com/eelliott4517/forever-loot/main/ForeverLoot/Data.lua', os.path.join(cache, 'Data.lua')), encoding='utf8').read()
item_icon = {m.group(1): m.group(2).lower() for m in re.finditer(
    r'\[(\d+)\] = \{ "(?:[^"\\]|\\.)*", \d+, "[^"]*", \d+, "[^"]*", "Interface\\\\Icons\\\\([^"]+)"', data)}
loot = json.load(open(os.path.join(ROOT, 'src/data/loot.json')))
item_icon = {i: n for i, n in item_icon.items() if i in loot['items']}
talent_icons = re.findall(r"icon: '([a-z0-9_]+)'", open(os.path.join(ROOT, 'src/data/talentLayout.ts')).read())

listing = os.path.join(cache, 'iconlist.txt')
if not os.path.exists(listing):
    tex = os.path.join(cache, 'tex')
    if not os.path.exists(tex):
        subprocess.run(['git', 'clone', '-q', '--filter=blob:none', '--no-checkout', '--depth', '1', 'https://github.com/Gethe/wow-ui-textures.git', tex], check=True)
    out = subprocess.run(['git', '-C', tex, 'ls-tree', '--name-only', 'HEAD', 'ICONS/'], check=True, capture_output=True, text=True).stdout
    open(listing, 'w').write(out)
files = {l.split('/')[-1].rsplit('.', 1)[0].lower(): l for l in open(listing).read().split()}

names = sorted(set(item_icon.values()) | set(talent_icons))
names = [n for n in names if n in files]

def get(n):
    p = os.path.join(cache, n + '.png')
    try:
        fetch('https://raw.githubusercontent.com/Gethe/wow-ui-textures/live/' + files[n], p)
        return n, p
    except Exception as e:
        return n, None

with concurrent.futures.ThreadPoolExecutor(16) as ex:
    got = dict(ex.map(get, names))
names = [n for n in names if got.get(n)]
rows = (len(names) + COLS - 1) // COLS
sheet = Image.new('RGB', (COLS * SIZE, rows * SIZE), (20, 20, 20))
for i, n in enumerate(names):
    im = Image.open(got[n]).convert('RGB')
    # Rand der Original-Icons abschneiden wie bei Wowhead
    w, h = im.size
    im = im.crop((int(w * 0.07), int(h * 0.07), int(w * 0.93), int(h * 0.93))).resize((SIZE, SIZE), Image.LANCZOS)
    sheet.paste(im, ((i % COLS) * SIZE, (i // COLS) * SIZE))
sheet.save(os.path.join(ROOT, 'web/icons.jpg'), quality=82, optimize=True)
index = {n: i for i, n in enumerate(names)}
json.dump({'size': SIZE, 'cols': COLS, 'icons': index, 'items': {i: index[n] for i, n in item_icon.items() if n in index}},
          open(os.path.join(ROOT, 'src/data/icons.json'), 'w'), separators=(',', ':'))
print(f'{len(names)} Icons, {os.path.getsize(os.path.join(ROOT, "web/icons.jpg")) // 1024} KB')

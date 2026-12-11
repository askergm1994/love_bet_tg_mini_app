import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('CONTENT_WORK', os.path.join(HERE, '.work'))  # скачанные исходники (не в git)
import sys, os, json, glob
from PIL import Image, ImageOps
REPO = sys.argv[1]
meta = json.load(open(WORK + '/img/meta.json'))
crop = json.load(open(WORK + '/img/crop.json')) if os.path.exists(WORK + '/img/crop.json') else {}
W, H = 480, 360
total = 0
for key in meta:
    tid, oid = key.split('/')
    raw = WORK + f'/img/raw/{tid}_{oid}.img'
    if not os.path.exists(raw): continue
    im = ImageOps.exif_transpose(Image.open(raw)).convert('RGB')
    cy = crop.get(key, 0.5)  # вертикальное положение кадра 0..1
    w, h = im.size
    if w / h > W / H:
        nw = int(h * W / H); x = (w - nw) // 2; im = im.crop((x, 0, x + nw, h))
    else:
        nh = int(w * H / W); y = int((h - nh) * cy); im = im.crop((0, y, w, y + nh))
    im = im.resize((W, H), Image.LANCZOS)
    out = f'{REPO}/public/img/know_me/{tid}/{oid}.webp'
    os.makedirs(os.path.dirname(out), exist_ok=True)
    q = 72
    while True:
        im.save(out, 'WEBP', quality=q, method=6)
        if os.path.getsize(out) <= 40_000 or q <= 45: break
        q -= 7
    total += os.path.getsize(out)
print('files', len(glob.glob(f'{REPO}/public/img/know_me/*/*.webp')), 'total KB', total // 1024)

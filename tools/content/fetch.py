import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('CONTENT_WORK', os.path.join(HERE, '.work'))  # скачанные исходники (не в git)
import json, sys, time, re, urllib.request, urllib.parse, os
sys.path.insert(0, HERE)
from content import TOPICS
UA = "ImageFetchScript/1.0 (https://meta.wikimedia.org/wiki/User-Agent_policy) curl/8"
OK = re.compile(r'^(CC0|Public domain|PD|CC BY(-SA)? \d)', re.I)
import subprocess
def get(url):
    for a in range(25):
        r = subprocess.run(["curl","-sf","-m","40","-A",UA,url],capture_output=True)
        if r.returncode == 0: return r.stdout
        print("retry", url[:90], r.returncode, file=sys.stderr); time.sleep(min(30*(a+1), 300))
    raise RuntimeError(url)
def get_old(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for a in range(4):
        try:
            with urllib.request.urlopen(req, timeout=30) as r: return r.read()
        except Exception as e:
            print("retry", url[:80], e, file=sys.stderr); time.sleep(10 * (a + 1))
    raise RuntimeError(url)
def strip(s): return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', s or '')).strip()
def search(q, n=12):
    p = dict(action="query", format="json", generator="search", gsrnamespace=6, gsrsearch=q + " filetype:bitmap",
             gsrlimit=n, prop="imageinfo", iiprop="url|extmetadata|size|mime", iiurlwidth=960)
    d = json.loads(get("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(p)))
    pages = sorted(d.get("query", {}).get("pages", {}).values(), key=lambda p: p["index"])
    out = []
    for p in pages:
        ii = p["imageinfo"][0]; md = ii.get("extmetadata", {})
        lic = md.get("LicenseShortName", {}).get("value", "")
        if not OK.match(lic) or ii["mime"] not in ("image/jpeg", "image/png", "image/webp"): continue
        if ii["width"] < 700 or ii["width"] < ii["height"] * 0.9: continue
        out.append(dict(file=p["title"], page=ii["descriptionurl"], lic=lic, licurl=md.get("LicenseUrl", {}).get("value", ""),
                        artist=strip(md.get("Artist", {}).get("value", ""))[:120], thumb=ii.get("thumburl", "").split("?")[0].replace("thumb.wikimedia.org", "upload.wikimedia.org")))
    return out
only = sys.argv[1:]  # topic/option ids to (re)fetch, with optional =N candidate index or ="query"
db_path = WORK + "/img/meta.json"
db = json.load(open(db_path)) if os.path.exists(db_path) else {}
for tid, title, s, g, opts in TOPICS:
    for oid, label, emoji, q in opts:
        key = f"{tid}/{oid}"; idx = 0
        sel = [a for a in only if a.split("=")[0] == key]
        if only and not sel: continue
        if sel and "=" in sel[0]:
            v = sel[0].split("=", 1)[1]
            if v.isdigit(): idx = int(v)
            else: q = v
        if not only and key in db: continue
        cands = search(q)
        if len(cands) <= idx: print("NO", key, q); continue
        c = cands[idx]
        raw = WORK + f"/img/raw/{tid}_{oid}.img"
        open(raw, "wb").write(get(c["thumb"]))
        c["query"] = q; c["alts"] = [x["file"] for x in cands[:6]]
        db[key] = c; json.dump(db, open(db_path, "w"), ensure_ascii=False, indent=1)
        print("OK", key, c["file"], c["lic"], flush=True); time.sleep(30)

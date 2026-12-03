# -*- coding: utf-8 -*-
"""
Fetch official exit (出入口) information for our stations from the public Guangzhou Metro
customer-service map API (the same data cs.gzmtr.com shows), for content authoring only.
    python -I pipeline/fetch_exits.py
Writes data/research/exits_official.json. Polite: one request per station per endpoint, 1 s apart.
"""
import json, os, sys, time, urllib.parse, urllib.request

sys.stdout.reconfigure(encoding="utf-8")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://apis.gzmtr.com"
# public front-end parameters embedded in cs.gzmtr.com's own page script
Q = "?auto_type=key&acccesskey=247919A174804353AE72BAB00981C6E8"
HDR = {"Content-Type": "application/json", "Authorization": "Bearer 38c7e7b3ka1f3k44dak8707k806a1f8bf978",
       "Referer": "http://cs.gzmtr.com/", "User-Agent": "Mozilla/5.0 (GZL1 content research)"}
STATIONS = {"XL": "西塱", "CJC": "陈家祠", "XMK": "西门口", "LSLY": "烈士陵园", "DSK": "东山口", "TYXL": "体育西路"}


def post(path, name):
    # curl instead of urllib: the API's TLS stack drops Python's default handshake
    import subprocess
    url = BASE + path + urllib.parse.quote(name) + Q
    cmd = ["curl", "-s", "-m", "20", "-X", "POST", url, "-d", "{}"]
    for k, v in HDR.items():
        cmd += ["-H", f"{k}: {v}"]
    out = subprocess.run(cmd, capture_output=True, timeout=30).stdout.decode("utf-8")
    return json.loads(out)


out = {}
for key, name in STATIONS.items():
    rec = {}
    for label, path in (("letters", "/app-map/station/getLetter/"), ("entrances", "/app-map/entrance/list/"), ("station", "/app-map/station/getByNameOrCode/")):
        try:
            rec[label] = post(path, name).get("businessObject")
        except Exception as e:  # keep going; report per endpoint
            rec[label] = {"error": str(e)}
        time.sleep(1.0)
    out[key] = rec
    n = len(rec["letters"]) if isinstance(rec["letters"], list) else rec["letters"]
    print(key, name, "letters:", n)
os.makedirs(os.path.join(ROOT, "data", "research"), exist_ok=True)
p = os.path.join(ROOT, "data", "research", "exits_official.json")
json.dump(out, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(p)

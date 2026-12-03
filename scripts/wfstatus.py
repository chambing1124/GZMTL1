# Print the agent status of workflow runs from their journals:  python -I scripts/wfstatus.py <runId> [<runId>...]
import json, os, sys

sys.stdout.reconfigure(encoding="utf-8")
BASE = r"C:\Users\18312\.claude\projects\C--Users-18312\07bd640f-8fad-4feb-a295-68cc3e33f42a\subagents\workflows"
for run in sys.argv[1:]:
    p = os.path.join(BASE, run, "journal.jsonl")
    print("==", run)
    if not os.path.exists(p):
        print("  (no journal)")
        continue
    lab = {}
    for line in open(p, encoding="utf-8"):
        e = json.loads(line)
        t = e.get("type")
        k = e.get("key")
        if t == "started":
            lab[k] = e.get("label")
            print("  started  ", e.get("label"))
        elif t in ("failed", "completed", "result", "finished"):
            print("  " + t.ljust(9), lab.get(k, (k or "")[:16]))
        elif t not in ("launched",):
            print("  " + str(t))

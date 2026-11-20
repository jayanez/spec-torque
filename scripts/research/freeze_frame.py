"""Freeze lineages from pinned public GitHub directory listings without reading documents."""
import argparse
from hashlib import sha256
import json
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("listings", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
sources = {"en-us": "content", "es": "translated-content"}
rev = {loc: json.loads((args.listings / f"{repo}-revision.json").read_text())["sha"]
       for loc, repo in sources.items()}
rows = []
for area in ("headers", "methods", "status"):
    members = {}
    for locale in sources:
        entries = json.loads((args.listings / f"{locale}-{area}.json").read_text())
        for entry in entries:
            if entry["type"] == "dir":
                group = f"http/{area}/{entry['name'].casefold()}"
                members.setdefault(group, {})[locale] = [entry["path"] + "/index.md", entry["sha"]]
    # Rank within each reference section and bilingual availability stratum.
    for bilingual in (True, False):
        eligible = [(group, docs) for group, docs in members.items() if ("es" in docs and "en-us" in docs) == bilingual]
        ranked = sorted(eligible, key=lambda item: sha256(f"spectorque-38-natural-v1/{item[0]}".encode()).digest())
        for index, (group, docs) in enumerate(ranked):
            rows.append([group, "development" if index % 5 == 0 else "reserve", docs])

with args.output.open("x") as handle:
    header = {"version": 1, "sources": {loc: {"repo": f"mdn/{repo}", "revision": rev[loc]}
                                          for loc, repo in sources.items()}}
    handle.write(json.dumps(header, separators=(",", ":"))[:-1] + ',\n"lineages":[\n')
    handle.write(",\n".join(json.dumps(row, separators=(",", ":")) for row in rows))
    handle.write("\n]}\n")

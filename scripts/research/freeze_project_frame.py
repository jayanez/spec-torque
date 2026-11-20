"""Freeze an English project-specification extension using Git tree metadata."""
import argparse
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import re

parser = argparse.ArgumentParser()
parser.add_argument("listings", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()


def lineage(repo, path):
    if repo == "rfcs":
        match = re.fullmatch(r"text/(\d+)-[^/]+\.md", path)
        return match[1] if match else None
    if repo == "enhancements":
        match = re.fullmatch(r"keps/[^/]+/(\d+)-[^/]+/README\.md", path)
        return match[1] if match else None
    if path.startswith("specification/") and path.endswith(".md") and not path.endswith("/README.md"):
        sections = path.split("/")
        return sections[1] if len(sections) > 2 else "foundations"
    return None


sources = {}
rows = []
for name in ("opentelemetry-specification", "enhancements", "rfcs"):
    metadata = json.loads((args.listings / f"{name}-repo.json").read_bytes())
    revision = json.loads((args.listings / f"{name}-revision.json").read_bytes())
    tree = json.loads((args.listings / f"{name}-tree.json").read_bytes())
    if tree["truncated"] or tree["sha"] != revision["tree"]:
        raise ValueError(f"Unusable Git tree for {name}")
    sources[name] = {"repo": metadata["full_name"], "revision": revision["sha"], "tree": tree["sha"]}
    groups = defaultdict(list)
    for entry in tree["tree"]:
        if entry["type"] != "blob":
            continue
        group = lineage(name, entry["path"])
        if group is not None:
            groups[group].append([entry["path"], entry["sha"]])
    ranked = sorted(groups, key=lambda group: sha256(f"spectorque-38-project-frame-v1/{name}/{group}".encode()).digest())
    development = min(12, (len(ranked) + 4) // 5)
    for index, group in enumerate(ranked[:development + 80]):
        partition = "development" if index < development else "reserve"
        rows.append([f"{name}/{group}", partition, sorted(groups[group])])

with args.output.open("x", encoding="utf-8") as handle:
    header = {"version": 1, "language": "en", "sources": sources}
    handle.write(json.dumps(header, separators=(",", ":"))[:-1] + ',\n"lineages":[\n')
    handle.write(",\n".join(json.dumps(row, separators=(",", ":")) for row in rows))
    handle.write("\n]}\n")

"""Build a blind packet from pinned public development sources only."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha1, sha256
import json
from pathlib import Path
import re
from urllib.request import urlopen

parser = argparse.ArgumentParser()
parser.add_argument("frame", type=Path)
parser.add_argument("packet", type=Path)
parser.add_argument("--project-frame", action="store_true")
args = parser.parse_args()
frame_bytes = args.frame.read_bytes()
frame = json.loads(frame_bytes)


def item(group, locale, path, source, blob=None):
    url = f'https://raw.githubusercontent.com/{source["repo"]}/{source["revision"]}/{path}'
    with urlopen(url, timeout=20) as response:
        data = response.read(1_000_001)
    if len(data) > 1_000_000:
        raise ValueError(f"Document exceeds the engine limit: {path}")
    if blob and sha1(f"blob {len(data)}\0".encode() + data).hexdigest() != blob:
        raise ValueError(f"Pinned Git blob mismatch: {path}")
    text = data.decode("utf-8")
    lines = text.split("\n")
    ranked = []
    for number, line in enumerate(lines, 1):
        if not re.search(r"[^\W\d_]{2}", line, re.UNICODE):
            continue
        rank = sha256(f"spectorque-38-line-v1/{locale}/{group}/{number}".encode()).digest()
        ranked.append((rank, number))
    # Use a fixed-size per-document sample and let labels determine applicability.
    # A module lineage may contain more than one document.
    key = sha256(path.encode()).hexdigest()[:16] if blob else None
    prefix = f"{locale}/{group}/{key}" if key else f"{locale}/{group}"
    units = [{"id": f"{prefix}/{number}/{rule}", "line": number, "rule": rule}
             for _, number in sorted(ranked)[:12] for rule in ("E1.4", "E1.2")]
    local_path = f"{source['repo']}/{path}" if blob else path
    return {"path": local_path, "url": url, "sha256": sha256(data).hexdigest(), "group": group,
            "lang": "en" if locale == "en-us" else "es", "role": "spec", "text": text, "units": units}


if args.project_frame:
    work = [(group, "en-us", path, frame["sources"][group.split("/", 1)[0]], blob)
            for group, partition, documents in frame["lineages"] if partition == "development"
            for path, blob in documents]
else:
    work = [(group, locale, path, frame["sources"][locale])
            for group, partition, settings in frame["lineages"] if partition == "development"
            for locale, (path, _) in settings.items()]
with ThreadPoolExecutor(6) as pool:
    docs = list(pool.map(lambda args: item(*args), work))
packet = {
    "version": 1,
    "partition": "development",
    "frameSha256": sha256(frame_bytes).hexdigest(),
    "documents": docs,
}
with args.packet.open("x", encoding="utf-8") as handle:
    json.dump(packet, handle, indent=2, ensure_ascii=False)
    handle.write("\n")
print(f"{len(docs)} documents, {sum(len(doc['units']) for doc in docs)} unlabeled targets")

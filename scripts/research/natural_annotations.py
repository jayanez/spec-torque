"""Batch the public development packet and verify blind annotation receipts."""
import argparse
from collections import Counter, defaultdict
from hashlib import sha256
import json
from pathlib import Path

LABELS = {"positive", "negative", "unknown", "unsupported"}


def digest(data):
    return sha256(data).hexdigest()


def write_json(path, value):
    with path.open("x", encoding="utf-8") as handle:
        json.dump(value, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


def read_packet(path):
    data = path.read_bytes()
    packet = json.loads(data)
    if packet["version"] != 1 or packet["partition"] != "development":
        raise ValueError("Expected the public development packet")
    units = {}
    for doc in packet["documents"]:
        if digest(doc["text"].encode()) != doc["sha256"]:
            raise ValueError(f"Source hash mismatch: {doc['path']}")
        for unit in doc["units"]:
            key = unit["id"]
            if key in units or set(unit) != {"id", "line", "rule"}:
                raise ValueError(f"Duplicate or pre-labeled unit: {key}")
            units[key] = doc, unit
    return digest(data), packet, units


def split(packet_hash, packet, output):
    groups = defaultdict(list)
    for doc in packet["documents"]:
        groups[doc["group"]].append(doc)
    batches = []
    docs = []
    size = 0
    for group in groups.values():
        group_size = len(json.dumps(group, ensure_ascii=False).encode())
        if docs and size + group_size > 36_000:
            batches.append(docs)
            docs, size = [], 0
        docs.extend(group)
        size += group_size
    if docs:
        batches.append(docs)
    output.mkdir()
    ledger = []
    for number, docs in enumerate(batches, 1):
        path = output / f"batch-{number:02d}.json"
        write_json(path, {"version": 1, "partition": "development", "packetSha256": packet_hash, "documents": docs})
        ledger.append({"file": path.name, "sha256": digest(path.read_bytes()),
                       "documents": len(docs), "targets": sum(len(doc["units"]) for doc in docs)})
    write_json(output / "manifest.json", {"packetSha256": packet_hash, "batches": ledger})
    print(f"{len(batches)} batches, {sum(batch['targets'] for batch in ledger)} targets")


def read_reviews(directory, target_map, packet_hash, required=None):
    annotations = {}
    reviewers = set()
    files = sorted(directory.glob("*.json"))
    for path in files:
        receipt = json.loads(path.read_bytes())
        if receipt["packetSha256"] != packet_hash:
            raise ValueError(f"Packet mismatch: {path}")
        identity = (receipt["reviewer"], receipt["model"])
        if not all(isinstance(text, str) and text.strip() for text in identity):
            raise ValueError(f"Missing reviewer identity: {path}")
        reviewers.add(identity)
        for row in receipt["annotations"]:
            key = row["id"]
            if key not in target_map or (required is not None and key not in required) or key in annotations:
                raise ValueError(f"Unexpected or duplicate unit: {key}")
            label = row["label"]
            if label not in LABELS or not row["reason"].strip():
                raise ValueError(f"Invalid label or missing reason: {key}")
            doc, _ = target_map[key]
            lines = doc["text"].split("\n")
            if not row["evidence"]:
                raise ValueError(f"Missing evidence: {key}")
            for span in row["evidence"]:
                line, quote = span["line"], span["quote"]
                if type(line) is not int or not 1 <= line <= len(lines) or not quote.strip() or quote not in lines[line - 1]:
                    raise ValueError(f"Evidence does not occur at the cited line: {key}")
            annotations[key] = row
    if len(reviewers) != 1:
        raise ValueError(f"Expected one reviewer identity in {directory}")
    return next(iter(reviewers)), annotations


def compare(packet_hash, packet, target_map, args):
    reviewer_a, left = read_reviews(args.left, target_map, packet_hash)
    reviewer_b, right = read_reviews(args.right, target_map, packet_hash)
    if reviewer_a[0] == reviewer_b[0]:
        raise ValueError("Expected two independent reviewer IDs")
    paired = left.keys() & right.keys()
    agreements = {key for key in paired if left[key]["label"] == right[key]["label"]}
    conflicts = paired - agreements
    missing = target_map.keys() - paired
    stats = {"targets": len(target_map), "paired": len(paired), "agreements": len(agreements),
             "disagreements": len(conflicts), "missing": len(missing)}
    if args.command == "adjudication":
        docs = []
        for doc in packet["documents"]:
            units = [{**unit, "opinions": [left[unit["id"]], right[unit["id"]]]}
                     for unit in doc["units"] if unit["id"] in conflicts]
            if units:
                docs.append({**doc, "units": units})
        write_json(args.output, {"packetSha256": packet_hash, "reviewers": [reviewer_a, reviewer_b],
                                 "stats": stats, "documents": docs})
    else:
        if missing:
            raise ValueError(f"Initial annotations missing for {len(missing)} targets")
        resolutions = {}
        if conflicts:
            if args.adjudicated is None:
                raise ValueError(f"Adjudication required for {len(conflicts)} targets")
            adjudicator, resolutions = read_reviews(args.adjudicated, target_map, packet_hash, conflicts)
            if adjudicator[0] in (reviewer_a[0], reviewer_b[0]) or resolutions.keys() != conflicts:
                raise ValueError("Expected an independent adjudicator and a resolution for each disagreement")
        labels = {key: left[key]["label"] for key in agreements}
        labels.update({key: row["label"] for key, row in resolutions.items()})
        docs = [{**doc, "units": [{**unit, "reference": labels[unit["id"]]} for unit in doc["units"]]}
                for doc in packet["documents"]]
        write_json(args.output, docs)
        stats["labels"] = dict(Counter(labels.values()))
    print(json.dumps(stats, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("packet", type=Path)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("split").add_argument("output", type=Path)
    for name in ("adjudication", "join"):
        command = commands.add_parser(name)
        command.add_argument("left", type=Path)
        command.add_argument("right", type=Path)
        command.add_argument("output", type=Path)
        if name == "join":
            command.add_argument("--adjudicated", type=Path)
    args = parser.parse_args()
    packet_hash, packet, target_map = read_packet(args.packet)
    if args.command == "split":
        split(packet_hash, packet, args.output)
    else:
        compare(packet_hash, packet, target_map, args)


if __name__ == "__main__":
    main()

"""Summarize paired public lab outcomes by rule and language."""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import random

parser = argparse.ArgumentParser()
parser.add_argument("report", type=Path)
args = parser.parse_args()
report = json.loads(args.report.read_text())
pairs = defaultdict(dict)
cells = defaultdict(Counter)
for row in report["rows"]:
    arm = row["arm"]
    unit, lang, rule, label, prediction = (row[key] for key in ("id", "lang", "rule", "reference", "prediction"))
    if arm in pairs[unit]:
        raise ValueError(f"Duplicate result for {unit} / {arm}")
    pairs[unit][arm] = row
    cell = cells[lang, rule, arm]
    cell["total"] += 1
    if label == "unknown":
        cell["referenceUnknown"] += 1
        cell["positiveOnUnknown"] += prediction == "positive"
    elif label == "unsupported":
        cell["referenceUnsupported"] += 1
    else:
        cell["known"] += 1
        outcome = {
            ("positive", "positive"): "tp",
            ("negative", "positive"): "fp",
            ("negative", "negative"): "tn",
            ("positive", "negative"): "fn",
            ("positive", "unknown"): "positiveAbstention",
            ("negative", "unknown"): "negativeAbstention",
        }[label, prediction]
        cell[outcome] += 1


def loss(row):
    return int(row["reference"] == "positive" and row["prediction"] != "positive"
               or row["reference"] == "negative" and row["prediction"] == "positive")


cluster_deltas = {arm: defaultdict(lambda: [0, 0]) for arm in ("C0", "C1")}
for pair in pairs.values():
    if set(pair) != {"A", "B", "C0", "C1"}:
        raise ValueError("Unpaired report")
    b = pair["B"]
    identity = ["id", "lang", "rule", "reference", "path", "group", "line"]
    if any(any(row[key] != b[key] for key in identity) for row in pair.values()):
        raise ValueError("Paired units disagree")
    if (b["lang"], b["rule"]) == ("en", "E1.4") and b["reference"] in ("positive", "negative"):
        for arm, clusters in cluster_deltas.items():
            sums = clusters[b["group"]]
            sums[0] += loss(b) - loss(pair[arm])
            sums[1] += 1

primary = {}
for arm, clusters in cluster_deltas.items():
    data = sorted(clusters.items())
    known = sum(n for _, (_, n) in data)
    if known:
        primary[arm] = {"known": known, "clusters": len(data),
                        "lossReduction": sum(delta for _, (delta, _) in data) / known}
    # A minimum protects against interpreting a degenerate percentile interval.
    if len(data) >= 20:
        rng = random.Random(38)
        draws = []
        for _ in range(10000):
            draw = rng.choices([counts for _, counts in data], k=len(data))
            draws.append(sum(delta for delta, _ in draw) / sum(n for _, n in draw))
        draws.sort()
        primary[arm]["clusterPercentile95"] = [draws[249], draws[9749]]

table = []
for (lang, rule, arm), counts in sorted(cells.items()):
    known = counts["known"]
    coverage = (known - counts["positiveAbstention"] - counts["negativeAbstention"]) / known if known else None
    table.append({"lang": lang, "rule": rule, "arm": arm, **{key: counts[key] for key in (
        "total", "known", "tp", "fp", "tn", "fn", "positiveAbstention", "negativeAbstention",
        "referenceUnknown", "referenceUnsupported", "positiveOnUnknown")}, "knownCoverage": coverage})
print(json.dumps({"cells": table, "primary": primary, "profiles": report["profiles"]}, indent=2))

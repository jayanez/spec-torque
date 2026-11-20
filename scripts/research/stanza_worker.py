"""Read bounded public development passages and emit Stanza features on stdout."""
import errno
import hashlib
import json
import resource
import signal
import socket
import sys
from pathlib import Path
from time import perf_counter

started = perf_counter()
mode, model_dir = sys.argv[1:]
if mode not in ("C0", "C1"):
    raise ValueError("Unknown arm")


def check_isolation():
    cap = Path("/sys/fs/cgroup/memory.max").read_text().strip()
    if cap != "2147483648":
        raise RuntimeError("Expected a 2 GiB memory limit")
    for family, address in [(socket.AF_INET, "1.1.1.1"), (socket.AF_INET6, "2606:4700:4700::1111")]:
        with socket.socket(family) as probe:
            probe.settimeout(1)
            status = probe.connect_ex((address, 443))
            if status not in (errno.ENETUNREACH, errno.EHOSTUNREACH, errno.EADDRNOTAVAIL):
                raise RuntimeError("Network isolation probe failed")


def expire(_signum, _frame):
    raise TimeoutError("Worker time limit")


def annotate(pipeline, passage):
    tokens = []
    for sentence in pipeline(passage).sentences:
        for token in sentence.tokens:
            start, end = token.start_char, token.end_char
            tokens.append({
                "text": token.text, "start": start, "end": end,
                "byteStart": len(passage[:start].encode("utf-8")),
                "byteEnd": len(passage[:end].encode("utf-8")),
                "words": [{"pos": word.upos, "lemma": word.lemma, "relation": word.deprel,
                           "head": word.head, "id": word.id} for word in token.words],
            })
    return {"status": "ok", "hash": hashlib.sha256(passage.encode()).hexdigest(), "tokens": tokens}


signal.signal(signal.SIGALRM, expire)
signal.alarm(60)
check_isolation()
from stanza import Pipeline
from stanza.pipeline.core import DownloadMethod

raw = sys.stdin.buffer.read(65537)
if len(raw) > 65536:
    raise ValueError("Batch too large")
units = json.loads(raw)
if not 1 <= len(units) <= 64 or any(len(unit["text"].encode()) > 4096 for unit in units):
    raise ValueError("Passage bounds exceeded")
pipelines = {}
for lang in sorted({unit["lang"] for unit in units}):
    family = {"en": "ewt", "es": "ancora"}[lang]
    processors = {name: family + "_nocharlm" for name in ("tokenize", "pos", "lemma")}
    processors["mwt"] = family
    if mode == "C1":
        processors["depparse"] = family + "_nocharlm"
    pipeline = Pipeline(lang=lang, dir=model_dir, package=None, processors=processors,
                        use_gpu=False, download_method=DownloadMethod.NONE)
    if set(pipeline.processors) != processors.keys():
        raise RuntimeError("Processor mismatch")
    pipelines[lang] = pipeline

startup_ms = (perf_counter() - started) * 1000
batch_times = []
passages = None
stable = True
for _ in range(4):
    signal.alarm(10)
    batch_start = perf_counter()
    results = [annotate(pipelines[unit["lang"]], unit["text"]) for unit in units]
    batch_times.append((perf_counter() - batch_start) * 1000)
    if passages is None:
        passages = results
    else:
        stable &= results == passages
signal.alarm(0)
print(json.dumps({"version": 2, "passages": passages, "startupMs": startup_ms,
                  "batchMs": batch_times, "stable": stable,
                  "peakRssKiB": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}, ensure_ascii=False))

"""Read one bounded JSON batch and return aligned candidate features."""
import hashlib
import json
import resource
import sys

from stanza import Pipeline
from stanza.pipeline.core import DownloadMethod

mode, model_dir = sys.argv[1:]
if mode not in ("C0", "C1"):
    raise ValueError("Unknown arm")
resource.setrlimit(resource.RLIMIT_AS, (2 * 1024**3, 2 * 1024**3))
raw = sys.stdin.buffer.read(65537)
if len(raw) > 65536:
    raise ValueError("Batch too large")
units = json.loads(raw)
if len(units) > 64:
    raise ValueError("Too many passages")

pipelines = {}
output = []
for unit in units:
    lang, passage = unit["lang"], unit["text"]
    data = passage.encode("utf-8")
    if len(data) > 4096 or lang not in ("en", "es"):
        output.append({"status": "unsupported"})
        continue
    if lang not in pipelines:
        family = {"en": "ewt", "es": "ancora"}[lang]
        processors = {name: family + "_nocharlm" for name in ("tokenize", "pos", "lemma")}
        processors["mwt"] = family
        if mode == "C1":
            processors["depparse"] = family + "_nocharlm"
        pipelines[lang] = Pipeline(lang=lang, dir=model_dir, package=None,
                                   processors=processors, use_gpu=False,
                                   download_method=DownloadMethod.NONE)
    tokens = []
    for sentence in pipelines[lang](passage).sentences:
        for token in sentence.tokens:
            start, end = token.start_char, token.end_char
            tokens.append({
                "text": token.text, "start": start, "end": end,
                "byteStart": len(passage[:start].encode("utf-8")),
                "byteEnd": len(passage[:end].encode("utf-8")),
                "words": [{"pos": word.upos, "lemma": word.lemma, "relation": word.deprel,
                           "head": word.head} for word in token.words],
            })
    output.append({"status": "ok", "hash": hashlib.sha256(data).hexdigest(), "tokens": tokens})
print(json.dumps({"version": 1, "passages": output}, ensure_ascii=False))

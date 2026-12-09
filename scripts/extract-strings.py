#!/usr/bin/env python3
"""
Extract UI candidate strings from the live Antigravity frontend bundle (/main.js)
served by the local language server.
"""
import os
import re
import sys
import urllib.request
from collections import Counter

def main():
    addr = os.environ.get("ANTIGRAVITY_LS_ADDRESS", "localhost:25166")
    url = f"http://{addr}/main.js"
    if len(sys.argv) > 1:
        url = sys.argv[1]

    print(f"Fetching {url} ...")
    try:
        with urllib.request.urlopen(url, timeout=15) as resp:
            code = resp.read().decode("utf-8", errors="replace")
    except Exception as e:
        print(f"ERROR fetching {url}: {e}", file=sys.stderr)
        sys.exit(1)

    print(f"Bundle size: {len(code):,} bytes")

    # 1. Extract React jsx children / labels / placeholders / titles / aria-labels
    patterns = [
        # children:"..." or children:'...'
        re.compile(r'children\s*:\s*"([^"\\]{2,80})"'),
        re.compile(r"children\s*:\s*'([^'\\]{2,80})'"),
        # label:"..." or title:"..." or placeholder:"..." or description:"..."
        re.compile(r'(?:label|title|placeholder|aria-label|tooltip|header|heading|subtitle|emptyText|buttonText)\s*:\s*"([^"\\]{2,100})"'),
        re.compile(r"(?:label|title|placeholder|aria-label|tooltip|header|heading|subtitle|emptyText|buttonText)\s*:\s*'([^'\\]{2,100})'"),
    ]

    counts = Counter()
    for pat in patterns:
        for m in pat.finditer(code):
            s = m.group(1).strip()
            if not s:
                continue
            # Filter out obvious non-UI strings: CSS classes, URLs, paths, hex, single lowercase identifiers
            if re.match(r'^(https?:|/|#|\.|[a-z0-9_-]+$)', s):
                continue
            if any(c in s for c in ['{', '}', '=>', ';', 'px', 'rem', 'var(--']):
                continue
            if not re.search(r'[A-Za-z]{2,}', s):
                continue
            counts[s] += 1

    print(f"Extracted {len(counts)} unique UI candidate strings.")
    out_path = sys.argv[2] if len(sys.argv) > 2 else None
    if out_path:
        with open(out_path, "w", encoding="utf-8") as f:
            for s, c in counts.most_common():
                f.write(f"{c}\t{s}\n")
        print(f"Wrote candidates to {out_path}")
    else:
        print("\n=== Top 150 UI Candidate Strings ===")
        for s, c in counts.most_common(150):
            print(f"[{c:>3}] {s}")

if __name__ == "__main__":
    main()

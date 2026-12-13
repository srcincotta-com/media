"""Local, read-only topic inventory. Emits no titles, messages or identifiers."""
import collections
import json
import re
import sys

topics = ('gwasai', 'srcincotta', 'silvia', 'cloudflare', 'github', 'media',
          'booking', 'registry', 'architecture', 'preferences', 'venmo', 'oauth')
totals = collections.Counter()
seen = set()
for path in sys.argv[1:]:
    with open(path, encoding='utf-8') as source:
        rows = json.load(source)
    if not isinstance(rows, list):
        raise SystemExit('Expected a JSON array of conversations')
    for row in rows:
        key = row.get('conversation_id') or row.get('id')
        if key and key in seen:
            continue
        if key:
            seen.add(key)
        words = set(re.findall('[a-z]+', (row.get('title') or '').lower()))
        for node in (row.get('mapping') or {}).values():
            msg = node.get('message') or {}
            if (msg.get('author') or {}).get('role') != 'user':
                continue
            for part in (msg.get('content') or {}).get('parts') or []:
                if isinstance(part, str):
                    words.update(re.findall('[a-z]+', part.lower()))
        totals.update(words.intersection(topics))
        totals['conversations'] += 1
print(json.dumps(totals, indent=2, sort_keys=True))

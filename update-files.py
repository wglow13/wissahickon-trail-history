"""Rewrites files.json, the list that tells phones which files to save. Run it after changing anything."""
import hashlib, json, os

HERE = os.path.dirname(os.path.abspath(__file__))
SKIP = {'sw.js', 'files.json', 'README.md', 'LICENSES.md', '.nojekyll', 'update-files.py'}
found = {}
for folder, dirs, names in os.walk(HERE):
    dirs[:] = [d for d in dirs if not d.startswith('.')]
    for name in names:
        path = os.path.relpath(os.path.join(folder, name), HERE).replace(os.sep, '/')
        if path in SKIP or path.endswith('.txt') or name.startswith('.'):
            continue
        with open(os.path.join(HERE, path), 'rb') as f:
            data = f.read()
        found[path] = [len(data), hashlib.sha256(data).hexdigest()[:10]]
order = sorted(found, key=lambda p: (p.startswith('data/topo'), p.startswith('data/'), p))
row = lambda p: json.dumps(p) + ':' + json.dumps(found[p], separators=(',', ':'))
with open(os.path.join(HERE, 'files.json'), 'w') as f:
    f.write('{"files":{\n' + ',\n'.join(map(row, order)) + '\n}}\n')
print(len(found), 'files,', round(sum(v[0] for v in found.values()) / 1e6, 1), 'MB')

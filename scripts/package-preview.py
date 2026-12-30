"""Publish the browser preview without distributing archived compiler packages."""
from pathlib import Path
import hashlib
import json
import shutil
import sys

root = Path(__file__).resolve().parents[1] / 'public'
out = Path(sys.argv[1])
out.mkdir()
assert json.loads((root / 'latest-preview.json').read_text())['path'] == '/preview/0.9.0/'
manifest = json.loads((root / 'DEPLOYMENT-MANIFEST.json').read_text())
rows = []
for row in manifest['files']:
    name = row['path']
    if name.startswith(('downloads/', '0.8.0/downloads/', 'preview/0.7.5/downloads/')):
        continue
    source = root / name
    # Old bookmarks should reach the same preview as the main address.
    if source.parent in (root/'0.8.0', root/'preview/0.7.5') and source.suffix == '.html':
        source = root / source.name
        if not source.exists():
            source = root / 'index.html'
        data = source.read_bytes()
        row = dict(path=name, bytes=len(data), sha256=hashlib.sha256(data).hexdigest())
    dest = out / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, dest)
    rows.append(row)
manifest.update(files=rows, totalBytes=sum(row['bytes'] for row in rows))
(out/'DEPLOYMENT-MANIFEST.json').write_text(json.dumps(manifest, indent=2)+'\n')
for prefix in ('', '0.8.0/', 'preview/0.7.5/'):
    assert not (out / prefix / 'downloads').exists()
    assert '/preview/0.9.0/' in (out / prefix / 'install.html').read_text()

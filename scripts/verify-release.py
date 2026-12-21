"""Verify the downloadable, browser and benchmark identities together."""
from pathlib import Path
import gzip, hashlib, html, json, math, re, zipfile

root = Path(__file__).resolve().parents[1] / 'public/0.8.0'
def load(name):
    return json.loads((root / name).read_bytes())
def sha(data):
    return hashlib.sha256(data).hexdigest()

release = load('release.json')
compiler = load('runtime/current-compiler-release.json')
bench = load('benchmarks/results.json')
base = root/'runtime/playground/canonical'
assert compiler['release_version'] == release['version'] == '0.8.0'
binding = compiler['browser_binding']
assert release['binding'] == bench['linux']['binding'] == bench['windows']['binding'] == binding
assert (base/'binding.txt').read_text().strip() == binding
for name,item in compiler['files'].items():
    data = (base/name).read_bytes()
    assert len(data)==item['bytes'] and sha(data)==item['sha256'],name
assert gzip.decompress((base/'compiler.wasm.gz.data').read_bytes()) == (base/'compiler.wasm').read_bytes()
assert {p['id'] for p in release['packages']} == {'linux','windows','wasm'}
for item in release['packages']:
    target=item['id']
    path=root/'downloads'/item['file']
    result=bench['windows'] if target=='windows' else bench['linux']['artifact'][target]
    assert sha(path.read_bytes())==item['sha256']==result['archive'],path
    assert path.stat().st_size==item['bytes']
    with zipfile.ZipFile(path) as files:
        assert files.testzip() is None
        assert sha(files.read({'linux':'vkf','windows':'vkf.exe','wasm':'compiler.wasm'}[target])) == result['compiler']
        if target=='wasm':
            for name in compiler['files']:
                if not name.endswith('.gz.data'):
                    assert files.read(name)==(base/name).read_bytes(),name
for line in (root/'downloads/SHA256SUMS.txt').read_text().splitlines():
    digest,name=line.split()
    assert sha((root/'downloads'/name).read_bytes())==digest,name
preview = load('runtime/gallery-compiler.json')
assert preview['status'] == 'preview'
for name,digest in preview['sha256'].items():
    assert sha((base/'preview'/name).read_bytes()) == digest,name
gallery = load('examples.json')
assert set(release['examples']) == {str(f.relative_to(root/'examples')) for f in (root/'examples').rglob('*.vkf')}
# The curated gallery is a subset of the full downloadable collection.
assert len(gallery)==len({e['file'] for e in gallery})
assert {e['file'] for e in gallery} <= set(release['examples'])
for name in release['examples']:
    assert not re.search(r'room|office|house|floor.plan',name,re.I),name
    data=(root/'examples'/name).read_bytes()
    assert sha(data)==release['examples'][name]['sha256'] and release['examples'][name]['frames']>0,name
    image=(root/'output'/(name+'.jpg')).read_bytes()
    assert image.startswith(b'\xff\xd8') and sha(image)==release['examples'][name]['image'],name
assert set(release['studio'])=={str(f.relative_to(root)) for f in (root/'studio').rglob('*.vkf')}
with zipfile.ZipFile(root/'downloads/vkf-0.8.0-examples.zip') as package:
    assert not any(name.startswith('liquid/') for name in package.namelist())
    for name,digest in release['studio'].items():
        assert sha(package.read(name))==digest==sha((root/name).read_bytes()),name
    for name,evidence in release['examples'].items():
        assert sha(package.read('examples/'+name))==evidence['sha256'],name
for name in root.rglob('*'):
    if not name.is_file():continue
    body=name.read_bytes()
    assert not re.search(rb'/home/viktor/|attic-room|north-room|private-runs/|172\.26\.114\.|192\.168\.122\.|[A-Z]:\\Users\\',body,re.I),name
    if name.suffix=='.vkf':
        assert not re.search(rb'\w+_visible\s*:|\badd_camera\(',body),name
for group in ('linux','windows'):
    assert len(bench[group]['results'])==4
    for row in bench[group]['results']:
        assert row['sha256']==sha((root/'benchmarks/programs'/(row['name']+'.vkf')).read_bytes())
        samples=[row['samples']] if group=='windows' else list(row['compile'].values())+list(row['execution'].values())
        for series in samples:
            assert len(series)>=7 and all(math.isfinite(x) and x>0 for x in series)
assert len(bench['latex']['results'])==5
assert bench['latex']['compiler']==compiler['files']['compiler.wasm']['sha256']
for row in bench['latex']['results']:
    assert len(row['samples'])>=5 and all(s['ms']>=s['draw']>0 for s in row['samples'])
ink=load('studio/latex/ink.json')
assert ink['solver']['sourceBinding']==binding
for section in [*ink['sections'],ink['smoke']]:
    path=root/'studio/latex'/(section['name'].lower()+'.vkf')
    assert path.read_text()==section['program']
    assert section['scene']['transition']=='morph'
    assert section['scene']['duration']>0
    assert len(section['scene']['views'])==section['program'].count('.push(')
for name in ['views','mixed','curves','latex/graphs','latex/fields','latex/polygons','latex/waves']:
    src=(root/'studio'/(name+'.vkf')).read_text()
    meta=load('studio/'+('meta' if name=='views' else name)+'.json')
    arena=(root/'studio'/(('arena' if name=='views' else name)+'.bin')).read_bytes()
    assert arena,name
    if name=='latex/waves':
        assert all(t['offset']+math.prod(t['size'])*t['channels']<=len(arena) for t in meta['textures'])
        scene=meta['scene']
    else:
        assert len(meta)==1,name
        scene=meta[0]['scene']
        for view in scene.get('views',[]):
            for mesh in view['meshes']:
                for descriptor in mesh.values():
                    if isinstance(descriptor,dict) and 'byte_offset' in descriptor:
                        assert 0<=descriptor['byte_offset']<=len(arena),name
    if name!='curves':
        assert scene['duration']>0 and sorted(scene['navigation'].values())==[-1,1],name
        assert len(scene['views'])==src.count('.push('),name
        if name!='latex/waves':
            assert scene['transition']=='morph',name
assert {e['file'] for e in gallery if e['kind']=='LaTeX'}=={r['file'] for r in bench['latex']['results']}
with zipfile.ZipFile(root/'downloads/vkf-0.8.0-benchmarks.zip') as archive:
    for source in (root/'benchmarks').rglob('*'):
        if source.is_file():
            assert archive.read(str(source.relative_to(root)))==source.read_bytes(),source
assert {r['name'] for r in bench['linux']['results']}=={r['name'] for r in bench['windows']['results']}
for row in bench['linux']['results']:
    assert set(row['compile'])=={'wasm','linux'}
    assert row['modules']['linux']==row['modules']['wasm']
    assert row['modules']['linux']==next(w['module'] for w in bench['windows']['results'] if w['name']==row['name'])
    assert set(row['execution'])=={'wasm','linux','cpp','python','js'}
    win=next(w for w in bench['windows']['results'] if w['name']==row['name'])
    assert math.isclose(win['value'],row['expected'],rel_tol=1e-11,abs_tol=1e-11)
print('PASS 0.8.0 downloads, browser compiler, benchmark identities and',len(gallery),'example outputs')

# Each page identifies the release once in the header.
for page in ('index','syntax','stdlib','background','compiler','install','performance','examples'):
    body = (root / (page+'.html')).read_text()
    assert body.count('<span class="release-version">'+release['version']+'</span>') == 1, page
    assert release['version'] not in re.sub(r'<[^>]+>', '', body.split('</header>',1)[1]), page
    assert 'class="site-nav"' in body and 'website-layout.css' in body, page
    assert 'href="performance.html"' in body and 'href="install.html"' in body, page
assert 'href="examples.html"' in (root/'index.html').read_text()
assert 'id="current-qualification"' in (root/'performance.html').read_text()
examples = (root/'examples.html').read_text()
assert 'src="examples.mjs"' in examples and not re.search(r'<(iframe|button|textarea|select)\b', examples)
blocks = re.findall(r'<section id="([^"]+)" class="program">(.*?)</section>', examples, re.S)
assert len(blocks) == len(gallery)
chapters = examples.split('<section class="chapter"')[1:]
assert len(chapters) == 8
for number, chapter in enumerate(chapters, 1):
    titles = re.findall(r'<h3>(.*?)</h3>', chapter)
    assert titles and all(title.startswith(f'Example {number}.{i} · ') for i, title in enumerate(titles, 1))
assert {key for key, _ in blocks} == {e['file'][:-4].replace('/', '-') for e in gallery}
for key, block in blocks:
    name = re.search(r'<img [^>]*src="output/([^"]+)\.jpg"', block)[1]
    assert name[:-4].replace('/', '-') == key
    source = (root/'examples'/name).read_text()
    assert '<code class="language-vkf">'+html.escape(source, quote=False)+'</code>' in block, name
    interactive = bool(re.search(r'\b(?:draggable|selectable):\s*true', source))
    assert '<div class="readme-example-viewport" hidden></div>' in block, name
    if interactive:
        packets = load('output/scenes/'+key+'.json')
        assert any(mesh.get('draggable') or mesh.get('selectable')
                   for packet in packets for mesh in packet['metadata']['scene']['meshes']), name
for package in release['packages']:
    assert 'downloads/'+package['file'] in (root/'install.html').read_text()

checks = load('scheduled/compilers.json')
assert checks['binding'] == binding and checks['version'] == release['version']
assert len(checks['workloads']) == 24
performance = (root/'performance.html').read_text()
for name, record in checks['workloads'].items():
    source = f'scheduled/{name}.vkf'
    assert sha((root/source).read_bytes()) == record['source_sha256'], name
    assert re.fullmatch('[a-f0-9]{64}', record['module_sha256']), name
    assert f'href="{source}"' in performance, name

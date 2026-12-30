"""Generate root navigation for a checked release or a preview."""
from pathlib import Path
import json,html
ROOT=Path(__file__).resolve().parents[1]/'public'
def generated():
 config=json.loads((ROOT/'latest-preview.json').read_text())
 target=config['path']
 release=config['policy']=='official-release'
 preview=ROOT/target.lstrip('/')
 if release:
  assert target=='/0.8.0/'
  manifest=json.loads((preview/'release.json').read_text())
  assert manifest['version']=='0.8.0' and manifest['status']=='release'
 else:
  assert config['policy']=='latest-qualified-preview-before-1.0'
  assert target.startswith('/preview/') and target.endswith('/') and '..' not in target
  manifest=json.loads((preview/'preview-manifest.json').read_text())
  assert manifest['preview'] is True and manifest['stable'] is False
 entries={}
 if release:
  compiler=json.loads((preview/'runtime/current-compiler-release.json').read_text())
  compiler['package']={k:target+'runtime/'+v.removeprefix('./') for k,v in compiler['package'].items()}
  entries[ROOT/'current-compiler-release.json']=json.dumps(compiler,indent=2)+'\n'
 for p in sorted(ROOT.glob('*.html')):
  dest=target+(p.name if p.name not in ['index.html','404.html'] and (preview/p.name).is_file() else '')
  if release and p.name not in ['index.html','404.html']:
   aliases={'results.html':'performance.html','releases.html':'install.html#downloads'}
   if p.name in aliases:
    dest=target+aliases[p.name]
   elif not (preview/p.name).is_file() and (ROOT/'preview/0.7.5'/p.name).is_file():
    dest='/preview/0.7.5/'+p.name
  if target=='/preview/0.9.0/':
   aliases={
    'about':'background','origins':'background','browser-architecture':'compiler','build':'compiler',
    'editor':'studio','browser':'studio','getting-started':'syntax','results':'performance',
    'testing':'performance','reference':'stdlib','concepts':'background','learn':'syntax','language':'syntax','guide':'syntax',
   }
   if p.stem in aliases:dest=target+aliases[p.stem]+'.html'
  canonical='https://vektorflow.org'+dest
  robots='<meta name="robots" content="noindex,follow">' if p.name=='404.html' else ''
  entries[p]='''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Vektor Flow — latest preview</title>
'''+robots+'\n<link rel="canonical" href="'+html.escape(canonical)+'">\n'+'''<script>
// Generated from latest-preview.json. Replace avoids a back-button redirect loop.
const destination = new URL('''+json.dumps(dest)+''', location.origin);
destination.search = location.search;
if (location.hash) destination.hash = location.hash;
if (destination.href !== location.href) location.replace(destination.href);
</script>
<noscript><meta http-equiv="refresh" content="0;url='''+html.escape(dest)+'''"></noscript>
</head><body><p><a href="'''+html.escape(dest)+'''">Open the latest Vektor Flow preview</a></p></body></html>
'''
  if release:
   entries[p]=entries[p].replace(" — latest preview","").replace("Open the latest Vektor Flow preview","Open Vektor Flow")
 entries[ROOT/'sitemap.xml']='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join('<url><loc>https://vektorflow.org'+target+(p.name if p.name!='index.html' else '')+'</loc></url>' for p in sorted(preview.glob('*.html')) if p.name not in ('404.html','example-output.html'))+'</urlset>\n'
 return entries
if __name__=='__main__':
 for p,s in generated().items():p.write_text(s)

"""Export the reviewed preview compiler's namespace and signature inventory."""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(sys.argv[1]) / 'compiler/self_hosted/hello/stdlib'))
from inventory import inventory

modules, functions = inventory()
catalog = {name: [] for name in sorted(modules)}
for qualified, signatures in sorted(functions.items()):
    owner = max((name for name in modules if qualified.startswith(name + '.')), key=len)
    member = qualified[len(owner) + 1:]
    catalog[owner].extend(member + signature for signature in signatures)
Path(__file__).with_suffix('.json').write_text(json.dumps(catalog, indent=2) + '\n')

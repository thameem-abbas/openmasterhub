"""Print a candidate config with just the four OpenCode/Main keys inserted."""
from pathlib import Path
import re
import sys
import tomllib


def stage(text):
    snippet = Path(__file__).with_name('keys.toml').read_text()
    expected = tomllib.loads(text)
    profile, = [p for p in expected['profile'] if p['name'] == 'OpenCode']
    page, = [p for p in profile['page'] if p['name'] == 'Main']
    keys = tomllib.loads(snippet)['profile']['page']['key']
    slots = {k['index'] for k in keys}
    if any(k['index'] in slots for k in page['key']):
        raise ValueError('OpenCode/Main keys 5–8 must be empty')
    # Only emit a candidate if reparsing proves everything else remains identical.
    page['key'][:0] = keys
    for m in re.finditer(r'^\[\[profile\.page\.key\]\]', text, re.M):
        candidate = text[:m.start()] + snippet + '\n\n' + text[m.start():]
        if tomllib.loads(candidate) == expected:
            return candidate
    raise ValueError('Could not locate OpenCode/Main key table; merge keys.toml manually')


if __name__ == '__main__':
    sys.stdout.write(stage(Path(sys.argv[1]).read_text()))

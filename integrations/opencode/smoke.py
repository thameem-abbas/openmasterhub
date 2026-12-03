"""Opt-in Linux runtime proof: python3 integrations/opencode/smoke.py (opencode V2, git, tmux)."""
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
import secrets
from contextlib import ExitStack


def check(root):
    oc = shutil.which('opencode')
    plugin = Path(__file__).resolve().parent
    env = dict(HOME=str(root), PATH=os.environ['PATH'], XDG_RUNTIME_DIR=str(root), TERM='xterm-256color', LANG='C.UTF-8')
    config = root / '.config/opencode/cli.json'
    config.parent.mkdir(parents=True)
    config.write_text(json.dumps({'plugins': [str(plugin)]}))
    scope = os.environ.get('SMOKE_SCOPE', 'local')

    def run(args):
        return subprocess.check_output(args, cwd=root, env=env, text=True, timeout=45)

    ids = []
    for name in ['Aster', 'Birch']:
        project = root / name
        project.mkdir()
        run(['git', 'init', '-q', str(project)])
        run(['git', '-C', str(project), '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
             'commit', '--allow-empty', '-qm', name])
        body = json.dumps({'title': name, 'location': {'directory': str(project)}})
        ids.append(json.loads(run([oc, 'api', '--standalone', 'post', '/api/session', '-d', body]))['data']['id'])

    tmux = ['tmux', '-S', str(root / 'tmux.sock')]
    with ExitStack() as stack, socket.socket(socket.AF_UNIX) as server:
        args = [oc, '--standalone', str(root)]
        if scope == 'remote':
            # Real engine with a different kernel hostname, reached from a laptop TUI
            # over loopback as with the SSH forward. No injected label or live SSH.
            with socket.socket() as reserve:
                reserve.bind(('127.0.0.1', 0))
                port = reserve.getsockname()[1]
            url = f'http://127.0.0.1:{port}'
            env['OPENCODE_PASSWORD'] = secrets.token_urlsafe(24)
            (config.parent / 'service.json').write_text(json.dumps({'password': env['OPENCODE_PASSWORD']}))
            engine = subprocess.Popen(['unshare', '--user', '--map-root-user', '--uts', 'sh', '-c',
                'hostname csb-woowee && exec "$@"', 'sh', oc, 'serve', '--hostname', '127.0.0.1', '--port', str(port)],
                env=env, cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            stack.callback(lambda: (engine.terminate(), engine.wait(timeout=8)))
            for _ in range(100):
                try:
                    info = run([oc,'api','--server',url,'get','/api/info'])
                    assert json.loads(info)['hostname'] == 'csb-woowee'
                    break
                except subprocess.CalledProcessError:
                    if engine.poll() is not None: raise
                time.sleep(.1)
            else: raise RuntimeError('isolated engine not ready')
            args = [oc, str(root), '--server', url]
        server.bind(str(root / 'openmasterhub.sock'))
        server.listen()
        server.settimeout(35)
        run(tmux + ['new-session', '-d', '-x', '110', '-y', '32', '-s', 'test', *args])
        try:
            for reconnect in [False, True]:
                conn, _ = server.accept()
                with conn, conn.makefile('rwb') as wire:
                    conn.settimeout(15)
                    for expected, activate in ([(ids[::-1], None)] if reconnect else
                                               [([], ids[0]), ([ids[0]], ids[1]), (ids[::-1], None)]):
                        req = json.loads(wire.readline())
                        assert req['params']['scope'] == scope
                        assert set(r['id'] for r in req['params']['sessions']) == set(ids)
                        assert req['params']['recent'] == expected, req['params']['recent']
                        wire.write(json.dumps({'type': 'response', 'id': req['id'], 'result': {'activate': activate}}).encode() + b'\n')
                        wire.flush()
        finally:
            run(tmux + ['send-keys', '-t', 'test', 'C-c', 'C-c'])
            for _ in range(50):
                if subprocess.run(tmux + ['has-session', '-t', 'test'], env=env, capture_output=True).returncode:
                    break
                time.sleep(0.1)
            else:
                run(tmux + ['kill-server'])


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='openmasterhub-tui-') as temp:
        check(Path(temp))
    print('Two projects: routing, real visits, and socket reconnect passed')

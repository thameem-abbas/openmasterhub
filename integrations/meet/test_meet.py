import asyncio
import json
from pathlib import Path
import tempfile
import unittest

from websockets.asyncio.client import connect
from websockets.asyncio.server import serve

from meet import Bridge, ORIGINS


class ProtocolTest(unittest.IsolatedAsyncioTestCase):
    async def test_two_tabs_and_unix_commands(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            bridge = Bridge(directory)
            uds = directory / 'control.sock'

            async def command(key):
                r, w = await asyncio.open_unix_connection(uds)
                w.write(key.encode() + b'\n')
                reply = await r.readline()
                w.close()
                await w.wait_closed()
                return reply

            async def state(**expected):
                async with asyncio.timeout(2):
                    while not expected.items() <= json.loads((directory / 'state.json').read_text()).items():
                        await asyncio.sleep(0.005)

            # OS-selected loopback port; never use the extension's production port.
            async with serve(bridge.browser, '127.0.0.1', 0, origins=ORIGINS) as server, \
                    await asyncio.start_unix_server(bridge.command, uds) as unix:
                url = f'ws://127.0.0.1:{server.sockets[0].getsockname()[1]}'
                async with connect(url, origin=ORIGINS[0]) as a:
                    await a.send('{"event":"micMutedState","muted":true}')
                    await a.send('{"event":"cameraMutedState","muted":false}')
                    await a.send('{"event":"handMutedState","muted":false}')
                    await a.send('{"event":"captionsMutedState","muted":true}')
                    await state(mic='off', camera='on', hand='on', captions='off')
                    async with connect(url, origin=ORIGINS[0]) as b:
                        await b.send('{"event":"cameraMutedState","muted":true}')
                        await state(camera='mixed', mic='off')  # lobby tab has no mic report
                        reports = json.loads(await command('status'))['clients']
                        self.assertEqual([r.get('mic', {}).get('muted') for r in reports], [True, None])
                        await b.send('{"event":"micMutedState","muted":false}')
                        await state(mic='mixed')
                        for k in ('Mic', 'Camera', 'Hand', 'Captions'):
                            self.assertEqual(await command(k.lower()), b'sent\n')
                            for tab in (a, b):
                                self.assertEqual(json.loads(await asyncio.wait_for(tab.recv(), 1)), {'event': 'toggle' + k})
                    await state(mic='off')
                await state(mic='offline', camera='offline', hand='offline', captions='offline')
                self.assertEqual(await command('mic'), b'unavailable\n')

    async def test_conflict_preserves_existing_owner(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp) / 'untouched'
            async with await asyncio.start_server(lambda *_: None, '127.0.0.1', 0) as owner:
                with self.assertRaises(OSError):
                    await Bridge(directory).run(owner.sockets[0].getsockname()[1])
                self.assertFalse(directory.exists())

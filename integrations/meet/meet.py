#!/usr/bin/python3
"""Google Meet extension bridge. TCP accepts state only; toggles are Unix-socket only."""
import argparse
import asyncio
import json
import os
from pathlib import Path
import re
import socket
import time

from websockets.asyncio.server import serve
from websockets.asyncio.connection import broadcast
from websockets.exceptions import ConnectionClosed

CONTROLS = ('mic', 'camera', 'hand', 'captions')
EVENTS = {k + 'MutedState': k for k in CONTROLS}
ORIGINS = ['https://meet.google.com', re.compile(r'(?:chrome|moz)-extension://[\w-]+')]


class Bridge:
    def __init__(self, directory):
        self.directory = directory
        self.clients = {}  # websocket -> control -> (state, last report)
        self.previous = None

    def states(self):
        result = {}
        now = time.monotonic()
        for key in CONTROLS:
            values = set()
            for client in self.clients.values():
                report = client.get(key)
                if report and now - report[1] < 12:
                    values.add(report[0])
            result[key] = ('offline' if not self.clients else 'unknown' if not values
                           else 'mixed' if len(values) > 1 else values.pop())
        return result

    def publish(self, heartbeat=False):
        state = self.states()
        path = self.directory / 'state.json'
        if state != self.previous:
            tmp = path.with_suffix('.tmp')
            tmp.write_text(json.dumps(state) + '\n')
            tmp.replace(path)
            self.previous = state
        elif heartbeat:
            path.touch()

    async def browser(self, ws):
        self.clients[ws] = {}
        self.publish()
        try:
            async for raw in ws:
                try:
                    msg = json.loads(raw)
                except (ValueError, UnicodeError):
                    continue
                if not isinstance(msg, dict) or not isinstance(msg.get('event'), str):
                    continue
                key = EVENTS.get(msg['event'])
                if key and msg.get('disconnected') is True:
                    self.clients[ws].pop(key, None)
                elif key and isinstance(msg.get('muted'), bool):
                    self.clients[ws][key] = ('off' if msg['muted'] else 'on', time.monotonic())
                else:
                    continue
                self.publish()
        except ConnectionClosed:
            pass
        finally:
            del self.clients[ws]
            self.publish()

    async def command(self, reader, writer):
        try:
            key = (await asyncio.wait_for(reader.readline(), 1)).decode('ascii').strip()
            if key == 'status':
                now = time.monotonic()
                reports = [{k: {'muted': v == 'off', 'age_s': round(now - t, 1)}
                            for k, (v, t) in client.items()} for client in self.clients.values()]
                writer.write((json.dumps({'states': self.states(), 'clients': reports}) + '\n').encode())
            elif key in CONTROLS and self.clients:
                broadcast(list(self.clients), json.dumps({'event': 'toggle' + key.title()}))
                writer.write(b'sent\n')
            else:
                writer.write(b'unavailable\n')
            await writer.drain()
        except (TimeoutError, ValueError, OSError):
            pass
        finally:
            writer.close()

    async def run(self, port=2394):
        # Acquire the exclusive browser port *before* touching any existing runtime files.
        async with serve(self.browser, '127.0.0.1', port, origins=ORIGINS, max_size=4096):
            self.directory.mkdir(mode=0o700, exist_ok=True)
            path = self.directory / 'control.sock'
            path.unlink(missing_ok=True)
            async with await asyncio.start_unix_server(self.command, path, limit=64):
                while True:
                    self.publish(heartbeat=True)
                    for key in CONTROLS:
                        broadcast(list(self.clients), json.dumps({'event': 'get' + key.title() + 'State'}))
                    await asyncio.sleep(4)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('serve', 'status', *CONTROLS))
    args = parser.parse_args()
    directory = Path(os.environ['XDG_RUNTIME_DIR']) / 'masterhub-meet'
    if args.command == 'serve':
        os.umask(0o077)
        asyncio.run(Bridge(directory).run())
    else:
        with socket.socket(socket.AF_UNIX) as sock:
            sock.settimeout(2)
            sock.connect(str(directory / 'control.sock'))
            sock.sendall(args.command.encode() + b'\n')
            response = sock.makefile('rb').readline()
            if args.command == 'status':
                print(response.decode().strip())
            elif response != b'sent\n':
                raise SystemExit('Meet extension unavailable')


if __name__ == '__main__':
    main()

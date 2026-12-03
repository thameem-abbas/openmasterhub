# Google Meet keys (Linux)

Select the manual **OpenCode setup → OpenCode profile → Main page**. The four native keys
are Mic (5), Camera (6), Raise hand (7) and Captions (8). Their press commands belong to
the page, exactly like other `cmd` actions; the adapter never subscribes to device input or
claims any surface. The daemon draws the four icons, labels and state colors; there are no
image files to install. The OpenCode dial and MRU keys need no changes.

## Browser and OpenDeck

Enable Chris Regado’s **Stream Deck Google Meet Actions** browser extension in the browser
profile you use for Meet and allow it on `https://meet.google.com/*`. See [upstream browser
installation](https://github.com/ChrisRegado/streamdeck-googlemeet#browser-extension) for
Chrome/Firefox. Reload the Meet tab after enabling it. The content script reconnects to
`ws://127.0.0.1:2394` every two seconds; no browser credentials or browser automation required.

**Exactly one process can serve the extension.** Before starting the adapter, run
`ss -ltnp 'sport = :2394'`. If OpenDeck’s `com.chrisregado.googlemeet` backend owns the
port, leave it running and use the existing OpenDeck controls. Both stock backends cannot
control the same extension concurrently: the plugin has no Unix control API. To support both
decks simultaneously, the plugin itself would need to expose the Unix interface and snapshot
below. If this adapter owns the port first, OpenDeck’s Meet backend cannot subsequently
bind it either. Other OpenDeck plugins do not use this port. No service is stopped automatically.

## Deploy from the repo root

The commands below target this host’s existing user service (`~/.cargo/bin/masterhubd`).
They require Python 3.11+ and `websockets` 15 or 16 in `/usr/bin/python3` (Fedora package
`python3-websockets`). First stage and check the new config without changing the live one:

```bash
set -e
/usr/bin/python3 -c 'from websockets.asyncio.connection import broadcast; from websockets.asyncio.server import serve'
cfg=$HOME/.config/openmasterhub/config.toml
staged=$(mktemp "${cfg}.candidate.XXXXXX")
original=$(sha256sum "$cfg")
python3 integrations/meet/stage_config.py "$cfg" > "$staged"
cargo build --release --locked -p masterhubd
target/release/masterhubd --check --config "$staged"
diff -u "$cfg" "$staged" || test $? = 1
ss -ltnp 'sport = :2394'
```

`stage_config.py` writes only to stdout; it refuses occupied slots and verifies the parsed
candidate differs only by those four entries. If other profile work was just applied, generate
a fresh candidate from that version. Once the port is free and the diff is correct, in the
same shell:

```bash
test -z "$(ss -H -ltn 'sport = :2394')"
install -Dm755 integrations/meet/meet.py "$HOME/.local/bin/masterhub-meet"
install -Dm644 integrations/meet/masterhub-meet.service "$HOME/.config/systemd/user/masterhub-meet.service"
install -Dm755 target/release/masterhubd "$HOME/.cargo/bin/masterhubd"
systemctl --user daemon-reload
systemctl --user enable --now masterhub-meet
test "$(sha256sum "$cfg")" = "$original"
cp -p "$cfg" "${cfg}.before-meet.$(date +%s)"
mv "$staged" "$cfg"
systemctl --user restart masterhubd
```

If using the graphical profile editor, rebuild it from this same tree before editing a
config containing `kind = "meet"`; older clients may not understand the new widget type.

## Read-only checks

```bash
systemctl --user status masterhub-meet --no-pager
ss -ltnp 'sport = :2394'
cat "$XDG_RUNTIME_DIR/masterhub-meet/state.json"
"$HOME/.local/bin/masterhub-meet" status  # last muted value and age per reporting client; no browser actions
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s integrations/meet -v
```

No Meet tab: gray **Offline**. With a Meet tab open: compare the four keys to its UI.
Green = live/on/raised, coral = muted/off/down. Only tabs with a fresh report for that
control contribute to the display; a silent lobby tab does not mask a reporting call.
No fresh report from any connected tab = **Unknown**. Conflicting
tab reports = **Mixed**. The browser extension can report captions off even when the button
is absent (e.g. pre-join); states describe the extension’s reports, not hardware privacy
switches. Switching back to Desktop restores its own layout. Mock tests use temporary sockets
and an OS-assigned port; they do not contact real Meet tabs.

**Single-call / broadcast:** the adapter sends `toggleMic`, `toggleCamera`, `toggleHand`, or
`toggleCaptions` to **all** connected clients when the matching Unix command is invoked.
There is no active-window targeting or optimistic state change. Each browser reports
`{ "event": "micMutedState", "muted": true }` (likewise `camera`, `hand`, `captions`);
`muted: false` means on/raised. Read-only `getMicState`, `getCameraState`, `getHandState`,
`getCaptionsState` refresh cached reports every four seconds. Reports expire after 12 seconds.
The private `control.sock` takes one control name plus newline; `sent` means broadcast, not
acknowledgment of a Meet UI change. To relinquish port ownership, `systemctl --user disable
--now masterhub-meet`; remove just the four key entries if retiring the integration.

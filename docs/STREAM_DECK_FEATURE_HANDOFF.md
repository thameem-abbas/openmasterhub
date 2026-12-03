# MasterHUB features to recreate on Stream Deck / OpenDeck

Updated: 2026-12-02. Host user: `/home/thibrahi`.

## Purpose

This is a handoff for another agent to recreate selected working MasterHUB
features on the user's Elgato Stream Deck through OpenDeck. It records what was
actually implemented, installed, and observed. It does not authorize replacing
the working configuration, running media capture, or publishing changes.

Read applicable `AGENTS.md` files before editing. There is substantial local,
uncommitted feature work in the repositories below: do not reset, clean, or
overwrite it. An upstream clone alone will not contain these integrations.

## Final MasterHUB layout

Dedicated **OpenCode setup → OpenCode profile → Main**, selected manually.
Indexes are zero-based, row-major, five columns by three rows:

| Row | Column 1 | Column 2 | Column 3 | Column 4 | Column 5 |
| --- | --- | --- | --- | --- | --- |
| Top | 0 Recent 1 | 1 Recent 2 | 2 Recent 3 | 3 Recent 4 | 4 Recent 5 |
| Middle | 5 Meet mic | 6 Meet camera | 7 Meet hand | 8 Meet captions | 9 unused |
| Bottom | 10 Screenshot | 11 Hex Annotate | 12 Hex Dictate | 13 Hex Record | 14 Hex Transcribe |

The user confirmed all **five** recent-session slots populate. Earlier handoffs
and some documentation describe four slots; five is the final implementation.
The original Desktop profile remains separate. The user does not need every
key filled and explicitly does not want to migrate the OpenDeck clock.

### Rotary controls

- IPS dial: independently browse all eligible OpenCode sessions; clockwise
  previous, counterclockwise next; press opens the displayed session.
- Dial text was reduced approximately 10% for readability/fit.
- Top knob (index 2): volume up/down, click mute.
- Bottom-left knob (index 0): click media play/pause; turns unassigned.
- Bottom-right knob (index 1): clockwise Right, counterclockwise Left.
- Left roller: away Up, toward Down.
- Right roller: away PageUp, toward PageDown.

The Stream Deck here is a 15-key MK.2, not a dial-equipped Stream Deck+. Port
the session browser to a folder/page with Previous, display/select, and Next
keys if wanted; do not assume encoder hardware exists. Preserve the five MRU
keys independently of any browser page.

## 1. Native OpenCode sessions

### Behavior to preserve

- Five MRU keys reflect actual session-route visits in the owning TUIs, not tab
  order, creation order, or background activity. Child visits map to their root.
- Keys show title and execution/review status. Press uses the identity attached
  to the displayed frame, not a fresh lookup of a possibly reordered slot.
- Dial browsing is independent of MRU keys: one detent moves one session.
- Enumeration spans projects on each connected engine. It is bounded to 1,024
  non-archived root sessions per engine, prioritizing recent and pending roots.
- Root status includes child execution and outstanding permissions/forms.
  States include Idle, Working, Needs review, Done, Failed, and Interrupted.
- Pending input makes the dial bright yellow with **NEEDS REVIEW** and the
  session title. Multiple waiting roots queue; clearing one request does not
  clear other pending requests for the same root.
- Turning manually overrides automatic attention selection until the pending
  batch clears. Press only navigates for review: it never approves or answers.
- Completion is historical, not an unread flag. Opening a session does not
  clear its outcome. An ordinary assistant-text question is not necessarily a
  structured form and may not produce an attention event.
- Current CLI permission behavior is `autoaccept`; do not change this as part
  of a port. Those requests may never be visible as pending.

### Two engines, both clients on the laptop

- `opencode-local` connects to the laptop engine.
- The shell's `opencode` alias invokes `opencode-remote`, which uses the existing
  SSH tunnel to the separate `csb-woowee` engine.
- Both TUIs run on the laptop. No remote agent/plugin or new network listener
  was needed for the MasterHUB integration.
- Launchers: `~/.local/bin/opencode-local`, `~/.local/bin/opencode-remote`.
- Alias setup: `~/.config/opencode/remote-shell.sh`.
- Remote tab state: `~/.local/state/opencode-remote/csb-woowee`.
- Existing connection-label plugin:
  `~/tools/agent-shed/local/connection-label`.
- The bridge verifies `/api/info` through the same authenticated client used
  to list sessions. Do not classify localhost tunnel URLs as the local engine.
- Displays use **L** for laptop and **R** for remote. Identity includes engine
  scope, session ID, and ownership generation; IDs alone are insufficient.

### Ownership: intentional current limitation

The first accepted bridge per engine owns that engine until it disconnects.
Focusing another terminal does not transfer ownership. Multiple local TUIs
caused presses to reach a different local terminal; closing the other local
TUIs resolved it, and the user accepted one owner per scope for now.

Navigation changes the session in the owning TUI. It does **not** raise its
GNOME window or select a tab in the outer terminal emulator. One local plus
one remote owner can coexist. Do not implement automatic takeover without a
separate UX decision.

### Remote absent/reconnect

Remote availability is optional. Offline remote sessions leave dial browsing
and the attention queue. Their MRU keys can remain as **Offline**, retaining
position but rejecting activation. Fresh state is required on reconnect;
queued presses are never replayed. Local operation is independent of remote
timeouts. MRU is in memory, not a durable activity database.

### Reusable implementation

- `~/tools/openmasterhub/integrations/opencode/`: TUI plugin, snapshot shaping,
  route-visit observation, engine identity, socket bridge and tests.
- `crates/masterhubd/src/opencode.rs`: per-engine ownership, MRU, attention,
  offline behavior, displayed-target validation.
- `crates/masterhub-core/src/ipc.rs`: exact snapshot and response types.
- `crates/masterhubd/src/{controller,worker}.rs`: input routing and attaching
  target identity to the frame that actually reached hardware.
- `crates/masterhub-core/src/render.rs`: key and dial rendering.
- `docs/OPENCODE_SESSIONS.md`: setup and behavior, with some older four-slot
  prose; current code/config and this handoff take precedence for slot count.

The bridge uses newline-delimited JSON over
`$XDG_RUNTIME_DIR/openmasterhub.sock`. `opencode_snapshot` publishes scope,
sessions, recent IDs and visit times; the response can return an `activate`
session ID privately to that owner. Consult current types for exact schema.
Snapshots recur roughly once a second. This is not a general command/event
queue and not an API for automatic approvals.

Global TUI plugin registration is in `~/.config/opencode/cli.json`. Preserve
the connection-label and HUD entries when changing it. Inline
`OPENCODE_CLI_CONFIG_CONTENT` plugin arrays replace global plugin arrays, so
do not casually copy earlier one-off examples that hide existing plugins.

For a Stream Deck port, adapt the presentation/output transport while keeping
authenticated engine access inside the existing local TUIs. If both devices
must work simultaneously, explicitly design shared presentation and activation
routing; do not create competing owners or consume activation messages from
another client's connection. MasterHUB's current snapshot protocol is not a
public multi-display subscription API.

Diagnostics: `$XDG_RUNTIME_DIR/openmasterhub-activation.jsonl` and
`journalctl --user -u masterhubd`. Diagnostic repository changes were retained
during ownership investigation; inspect deployed code rather than assuming
every historical diagnostic version is still active.

## 2. Google Meet controls

Enabled: mic, camera, raise hand, captions, each with a recognizable icon and
reported state. No Hex badge on these icons. States include On/Off, Unknown,
Offline, and Mixed. This uses the browser extension, not foreground-dependent
keyboard injection.

### Components

- Adapter: `~/tools/openmasterhub/integrations/meet/meet.py`.
- Installed CLI: `~/.local/bin/masterhub-meet`.
- User unit: `~/.config/systemd/user/masterhub-meet.service`, enabled.
- Extension server: loopback WebSocket `127.0.0.1:2394`.
- Private control socket: `$XDG_RUNTIME_DIR/masterhub-meet/control.sock`.
- State cache: `$XDG_RUNTIME_DIR/masterhub-meet/state.json`.
- Read-only diagnostic: `~/.local/bin/masterhub-meet status`.
- Detailed protocol/deployment: `integrations/meet/README.md`.

Exact action commands:

```sh
/home/thibrahi/.local/bin/masterhub-meet mic
/home/thibrahi/.local/bin/masterhub-meet camera
/home/thibrahi/.local/bin/masterhub-meet hand
/home/thibrahi/.local/bin/masterhub-meet captions
```

Bind on key-down only. They broadcast `toggleMic`, `toggleCamera`, `toggleHand`,
or `toggleCaptions` to connected extension clients. The user accepts single-call
broadcast behavior; active-window/tab targeting is deferred. Do not add it as
an unsolicited dependency. Replies use `*MutedState` and `muted` polarity; inspect
code because hand/captions also use this naming convention.

Fresh reports are merged per control: a client missing a mic report must not
mask another client's valid mic report. Conflicting valid reports yield Mixed.
State requests run every four seconds; observations expire after 12 seconds.
This refresh interval is not command debounce. Initial camera delay stopped
reproducing; no cooldown change was made.

### Important coexistence constraint

OpenDeck's stock Google Meet plugin and this adapter both want port 2394.
They cannot both serve the extension at once. To recreate controls on Stream
Deck while retaining MasterHUB, prefer an OpenDeck action/plugin that invokes
the existing `masterhub-meet` CLI and reads its state cache. Keep one WebSocket
backend. Do not start another port owner or disable the working adapter blindly.

### Browser extension and captions repairs

Extension: **Stream Deck Google Meet Actions** (Chris Regado), permitted on
`meet.google.com`. Source checkout: `~/tools/streamdeck-googlemeet`.
Installed unpacked copies observed:

- Chrome Default: `~/Downloads/chrome-extension-v1.6.2`.
- Chrome Profile 1: source checkout's browser-extension directory.

The changed handler is
`browser-extension/event_handlers/captions_event_handler.js`, with regressions
in `tests/captions.test.cjs`. Both installed locations received the fix.

Current Meet combines captions and translation behind a hover control:

1. Trigger: `button[aria-label="Captions and translation"]`.
2. Direct synthetic `mouseenter` did not work in the user's live test.
3. Bubbling `mouseover` on that trigger **did** reveal the menu.
4. The actual captions option remains `button[jsname="RrG0hf"]`; older
   `r8qRAd` support is retained.
5. The handler waits for a stable, enabled, reachable option with known actual
   captions state, reacquires it, clicks once, and waits for the opposite state
   before cleanup. Waits are bounded; no blind click retries.
6. Off icon: `closed_caption_off`. New On icon: **`check`**, with label
   `Turn off live captions`. Older On icon `closed_caption` remains supported.
   Recognition of `check` must be scoped to the known captions button, never
   arbitrary check marks or the translation option.
7. For display only: prefer a visible actual captions icon; when hidden, use
   the combined trigger's `aria-pressed`. The user explicitly accepts this
   proxy: active can mean **captions OR translation**. Missing/invalid state is
   unknown, not off. Action readiness/acknowledgment still uses actual captions.
8. Periodic state polling must not open the hover menu.

Both enable and disable were physically verified by the user after these fixes.
Nine extension tests passed. Reloading extension content scripts requires
extension reload and a fresh/refreshed Meet tab; do not interrupt a live call
without coordinating. No browser credentials are needed.

## 3. Hex controls and visual identity

| Key | Command | Color | Icon |
| --- | --- | --- | --- |
| Annotate | `hex annotate toggle` | Purple `#6d28d9` | Annotation pen |
| Dictate | `hex dictation toggle` | Blue `#0369a1` | Microphone |
| Record | `hex meetings record` | Red `#b91c1c` | Recording circle |
| Transcribe | `hex meetings stop` | Green `#047857` | Transcript/document |

Use absolute executable `/home/thibrahi/.local/bin/hex`. Bind only on press,
not release. Dictation toggles recording; stopping normally transcribes and
pastes. Meeting recording uses separate start and stop/transcribe commands.
`hex transcribe <FILE>` is a different operation and is not the configured key.
Annotation follows existing Hex routing/auto-send rules; do not alter them.

The four custom icons have a white **hexagon badge in the top-right**, which
distinguishes them from Meet controls. Reuse SVG sources or PNGs under
`~/tools/openmasterhub/assets/hex/`; PNGs are 144×144. Retain readable labels.
Colors identify actions, not live recording state—these keys are not dynamic
Hex-status widgets.

Hex paths:

- Versions: `~/.local/share/hex/versions/`; current symlink: `~/.local/share/hex/current`.
- Settings: `~/.local/share/hex/settings.json`.
- Models/logs: `~/.local/share/hex/{models,logs}/`.
- Optional transformations: `~/.config/hex/hex.config.ts`.
- User unit: `~/.config/systemd/user/hex.service`.
- Source: `~/hex/`; installed version observed during investigation: 3.5.2.

Read-only service-environment connectivity was verified with `hex status --json`.
End-to-end capture/audio/transcription was not comprehensively verified in this
session. Do not start recording as an automated installation test.

## 4. Screenshot and media

- Screenshot sends Linux **Print Screen**, configured as `keys = "sysrq"` in
  MasterHUB. Existing OpenDeck equivalent was `[k(PrintScr)]`.
- Custom icon: `assets/screenshot.svg` and `.png` in the MasterHUB checkout:
  white camera with capture-frame corners, slate background `#334155`, no Hex
  badge. It opens the desktop's normal screenshot behavior; it is not Hex capture.
- Bottom-left knob click sends `playpause`; top knob controls volume/mute.
  Stream Deck can use existing MPRIS Play/Pause or a key action if desired.

## 5. Existing OpenDeck installation

- Repository: `~/tools/OpenDeck/` (read its `AGENTS.md`).
- Config: `~/.config/opendeck/`.
- Device: `sd-DL36L2A35191`, Stream Deck MK.2.
- Profiles: `profiles/sd-DL36L2A35191/Default.json` and `p2.json`.
- Plugins: `~/.config/opendeck/plugins/`.
- Logs: `~/.local/share/opendeck/logs/`.

Existing functions include F11 fullscreen, Print Screen, three Volume Control
Auto Grid buttons, media Play/Pause and Stop, deck brightness 10%/100%, and
profile switching. Meet also had Open Meet, Leave call, Zen mode, Chat, Party
Popper and Clapping Hands actions. Those extra Meet actions have **not** been
ported to the MasterHUB adapter. The OnAir Clock exists but is unwanted here.

OpenDeck action metadata is under each key's `action`; instance `settings` are
siblings, not inside `action`. Inspect the actual JSON before extracting bindings.
Its plugin protocol uses registered WebSocket clients and willAppear/keyDown/
keyUp events; see repository documentation rather than treating it as the
MasterHUB Unix protocol. Do not edit live OpenDeck profile stores behind the
app without coordinating persistence/backup.

## 6. Installed MasterHUB reference and deferred work

- Repo: `~/tools/openmasterhub`.
- Binaries: `~/.cargo/bin/{masterhubd,openmasterhub}`.
- Config: `~/.config/openmasterhub/config.toml` — source of truth for current layout.
- Daemon: systemd user `masterhubd`; GUI launched as `openmasterhub-app`.
- Backups: `~/.local/state/openmasterhub/backups/`.
- MCP enabled and connected globally in OpenCode using local stdio
  `/home/thibrahi/.cargo/bin/masterhubd mcp`, legacy protocol.
  MCP configures the hub; it does not supply session telemetry or input streams.
- Fedora GNOME Wayland. GNOME focus tracking and terminal-window raising remain
  unimplemented; `docs/GNOME_FOCUS_HANDOFF.md` is a proposal only.
- ChatGPT quota display was researched but **not implemented**. Do not turn
  session tokens into subscription remaining percentages or poll provider APIs
  on every frame. Any quota tile is a separate feature decision.
- Explicit multi-window owner takeover is deferred at the user's request.

## Suggested port sequence and proof

1. Ask which subset the user wants on Stream Deck and whether both devices
   should work concurrently. Back up OpenDeck config and inspect current state.
2. Start with reusable PNGs plus Hex commands, screenshot and media actions.
   Test command routing with stubs before actual capture/recording.
3. Add Meet actions against the **existing adapter**, consuming actual state
   for icons. Check captions both directions with the menu hidden and confirm
   translation-only active status has the agreed display meaning.
4. Design an OpenDeck presentation adapter for OpenCode sessions with an
   explicit ownership/fan-out boundary. Reuse the TUI authenticated API access
   and scope-qualified stable-target rules; never scrape credentials or create
   a second owner per engine silently.
5. Verify five MRU keys independently of session browsing, cross-project and
   local/remote navigation, pending child requests, manual alert override,
   remote disconnect/reconnect, and stale-frame rejection.
6. Verify one local plus one remote owner. Document that window focus does not
   choose the target and that multiple local windows require deliberate ownership.
7. Record actual physical tests separately from fixtures. Leave the working
   MasterHUB controls intact and do not commit/push without a separate request.

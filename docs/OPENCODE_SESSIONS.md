# OpenCode session keys (Linux, OpenCode V2)

Use a keypad key or IPS dial to read a session and open it in the terminal for its engine. Install the app and daemon from this revision together. The TUI plugin uses the existing laptop Unix socket; MCP is independent.

## Start one designated TUI per engine

Keep `integrations/opencode/` from this checkout on disk (or copy that whole directory to a permanent location). Use the existing launchers; no npm install, remote plugin, or new listener is required. For a one-off launch on this laptop:

```sh
OPENCODE_CLI_CONFIG_CONTENT='{"plugins":["/home/thibrahi/tools/openmasterhub/integrations/opencode"]}' opencode-local
# In a second terminal only when you want the remote engine connected:
OPENCODE_CLI_CONFIG_CONTENT='{"plugins":["/home/thibrahi/tools/openmasterhub/integrations/opencode"]}' opencode-remote
```

Alternatively append the absolute plugin path to the existing `plugins` list in `~/.config/opencode/cli.json`, preserving the connection-label plugin and its neighbours. Relaunch all TUIs with the old bridge loaded: an older owner or retrying client can otherwise keep sending the old scope. First successful snapshot owns **that engine** until disconnect. Before publishing, the plugin reads `/api/info` through the same authenticated client used for the session list. An unlabelled local TUI must see the laptop hostname. A nonlocal engine must report `csb-woowee` (optionally qualified) or be reached through the known `REMOTE · csb-woowee` launcher. Unknown or missing identity is never assumed local. Hardware presses navigate the owning TUI; they do not raise its desktop window.

## Configure the hardware

1. In the app, select a keypad key, choose **Widget → OpenCode session**, then select **Session 1**. Repeat for subsequent slots and save. Slot numbers are one-based in the inspector, zero-based in TOML. The widget handles the key's press and release itself; remove the widget to restore configured key actions.
2. With two sessions in the same directory, check both names and press each key. Only the bridge's terminal should navigate. A key whose session has disappeared does nothing.
3. To page, set a rotary direction's action to **OpenCode → Next page** or **Previous page**. Knobs and the IPS dial have clockwise/counterclockwise bindings; rollers have away/toward. An entirely unbound left roller pages OpenCode automatically unless Claude slots are also visible, in which case Claude keeps its original priority.
4. To browse and open sessions on the IPS dial, select **OpenCode session** as its widget. Turn to page, then press to open the displayed session in the designated TUI. The widget consumes the press, hold and release. An empty or offline slot opens nothing. An active picker or live-surface claim retains control of the dial.

```toml
# Inside a [[profile.page.key]]
widget = { kind = "opencode_session", slot = 0 }

# Inside a [[profile.knob]] or [profile.dial]
cw = { opencode_sessions = "next" }
ccw = { opencode_sessions = "prev" }
```

## Recent keys and the independent dial

Choose **Recent OpenCode session** for five keypad keys, slots 1–5 in the app (0–4 in TOML). Entering a session in either owning TUI, including opening it from the hub, counts as a visit. Children count toward their root. The two streams use visit time on the same laptop, not snapshot arrival time. Background work, tab order, dial turns and attention alerts never promote a session. Unfilled slots stay empty. MRU is in memory; restarting both the hub and the TUIs starts fresh.

```toml
[[profile.page.key]]
index = 0
widget = { kind = "opencode_recent", slot = 0 }
# Repeat for indexes 1–4 with slots 1–4.
```

Keep the IPS widget `kind = "opencode_session", slot = 0` and the existing `opencode_sessions = "prev"` / `"next"` directions. One detent moves one session independently of all keypad slots. Ordinary keypad `opencode_session` widgets retain their paged slots.

A pending permission or form shows the session on a bright yellow **NEEDS REVIEW** dial. The first observed root stays until all its requests clear; others wait in arrival order (browse order for ties). The dial then restores the previous browse session if available. Turn to browse away: manual selection wins until a snapshot has no outstanding requests. Press opens the session on the last written frame for review. Nothing is automatically opened, answered or approved. Auto-accepted permissions may never appear; a question in ordinary assistant text is not a structured form.

## What the states mean

The bridge lists non-archived root sessions across projects on its connected OpenCode server, in creation order. The 1,024-root display limit retains the five recent roots first, then pending roots, then the newest remaining roots. Pending permissions and forms are checked across loaded locations. Children contribute to their root, not separate keys. **Needs review** takes priority over **Working**. **Done**, **Failed** and **Interrupted** describe the root's last execution outcome. **Idle** means no recorded outcome. Opening a session does not clear its outcome.

**L** indicates laptop, **R** indicates csb-woowee. Browse order is local roots first, then remote roots, with the limit applied independently to each. **Empty slot** means no session in that slot. **TUI offline** means neither bridge is connected. On a disconnect the engine immediately leaves the dial and attention queue, but its recent keys retain their places as **Offline** until displaced by newer visits. Offline keys cannot open anything. Reconnection requires a fresh snapshot and never replays queued presses. A slow or failing remote read cannot hold up local snapshots or navigation.

For troubleshooting, verify both laptop TUIs use the same `$XDG_RUNTIME_DIR/openmasterhub.sock`, the updated daemon is running, and the absolute plugin path is readable. `opencode-remote` owns its existing SSH tunnel; the hub never connects SSH itself. The terminal queries only its own authenticated V2 API. Press routing checks both session ID and the connection generation that actually rendered the frame.

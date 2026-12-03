# OpenCode session widgets: implementation handoff

Date: 2026-12-01
Investigation baseline: `da089dc081467e826a85b88567a456ce921f10c5`
Status: implemented in this checkout; physical deployment and verification pending. See [installation, controls and state semantics](OPENCODE_SESSIONS.md). The historical investigation and acceptance plan follow.

**Implementation and validation:** `integrations/opencode/` contains the terminal-only V2 plugin and session reducer test. `crates/masterhubd/src/opencode.rs` owns the connection-scoped list; `worker.rs` and `controller.rs` pair key images with activation IDs. The config, renderer, inspector and MCP schemas support the new widget and paging action. Workspace tests, frontend checks/tests and both release builds passed. An isolated 2.2.5 TUI loaded the actual plugin, published two real session titles and navigated to each in response to a test socket. A separate `--no-modules` daemon check exercised mixed Claude/OpenCode config persistence, competing ownership, daemon restart and TUI disconnect. Prompt overlap and child execution precedence were exercised with fixtures. These checks did not touch the installed service or drive the hardware; the physical two-session test below is still required.

## User intent

The user installed OpenMasterHUB, enabled MCP, and connected it to OpenCode.
They then noticed that the widget selector only offers Claude sessions. They
want OpenCode session widgets and associated physical-control integration.
Their latest request is this handoff for another agent to build the feature.

**The required outcome is native, discoverable OpenCode session widgets in
OpenMasterHUB, backed by real OpenCode session state.** Merely connecting MCP,
creating static shortcut keys, or drawing a hidden external live surface does
not satisfy the widget-selector request.

The earlier investigation proposed a live-surface prototype as a low-cost
alternative. It remains a useful protocol example, but native widget support
is the target of this handoff. No implementation has been started.

## Environment and working installation

- Repository: `/home/thibrahi/tools/openmasterhub`.
- Fedora 44 Workstation, GNOME 50 Wayland.
- Investigation reported GNOME Shell/Mutter 50.6, GJS 1.88.1 and OpenCode 2.2.5.
- OpenMasterHUB 2.0.0 built and installed to `~/.cargo/bin/`.
- `masterhubd` is an enabled, running systemd user service.
- Installed desktop launcher:
  `~/.local/share/applications/org.openmasterhub.OpenMasterHub.desktop`.
- User config: `~/.config/openmasterhub/config.toml`.
- Daemon socket: `$XDG_RUNTIME_DIR/openmasterhub.sock`.
- Hardware: Base, 15-key IPS keypad, three knobs, two rollers, IPS dial.
  No fader module was detected.
- Last MCP readback: setup `Work`, profile `Desktop`, page `Main`; no focused
  app reported. Inspect current configuration rather than assuming it is
  unchanged.
- OpenMasterHUB MCP is enabled and verified connected globally in OpenCode.
  Its entry in `~/.config/opencode/opencode.jsonc` is:

  ```json
  {
    "type": "local",
    "protocol": "legacy",
    "command": ["/home/thibrahi/.cargo/bin/masterhubd", "mcp"]
  }
  ```

- MCP successfully returned the connected modules and profiles. It provides
  configuration tools, not live session telemetry or display/input streaming.
- GNOME automatic focus tracking and raising windows are not implemented.
  See `docs/GNOME_FOCUS_HANDOFF.md`; that document is a proposal, not code.

Preserve the user's existing profiles and Claude functionality. Inspect the
working tree for user or concurrent-agent changes before editing. Use absolute
binary paths where needed: `~/.cargo/bin` was not on the shell PATH.

## Acceptance criteria

1. The relevant widget selector visibly offers an **OpenCode session** widget,
   distinct from Claude, with an understandable unavailable/disconnected state.
2. Configuring it persists through save/reload and renders actual session names
   and states on keypad keys. Reuse the current session-widget slot semantics
   where appropriate; determine dial support from the actual rendering model
   rather than promising unsupported display types.
3. OpenCode working, needs-attention, completion, and failure/interruption
   states are represented truthfully. Multiple outstanding prompts and child
   work must not be overwritten by unrelated completion events.
4. Session navigation uses stable session IDs. A physical press opens the
   displayed session for review in an explicitly designated OpenCode client.
   Reordering between display and press must not activate the wrong session.
5. Expose paging/navigation on rotary controls using existing action patterns.
   Prefer parity with the existing session-key paging behavior before adding a
   new dial selector UI. Document exactly which controls are supported.
6. Missing/disconnected OpenCode clients, daemon/plugin restarts, archived or
   deleted sessions, and multiple clients have defined cleanup/recovery behavior.
7. Existing Claude session widgets, discovery, activation, and config remain
   compatible. MCP continues to work.
8. Build and focused tests pass; validate a real two-session workflow on this
   hardware before declaring the integration complete. Do not equate source
   review or mocked events with an end-to-end test.

Do not implement automatic approval as part of this feature. A press is for
review/navigation, not a blind Enter key. Do not include GNOME focus support,
arbitrary agent providers, remote transport infrastructure, or window-manager
migration unless separately requested.

## Findings and code map

The following locations came from Astra's read-only investigation. Recheck
them at the current revision before editing.

| Area | Sources and findings |
| --- | --- |
| Claude hook installation | `app/src-tauri/src/claude_hooks.rs`: installs command hooks into Claude settings, not an encoder plugin. |
| Claude event adapter | `crates/masterhubd/src/claude.rs:60–162`: `claude-hook` reports `claude:<session_id>` status; `:250–343` covers further discovery. |
| Claude Desktop integration | `crates/masterhubd/src/claude/desktop.rs`: names, checked state, deep links, remote-session metadata. |
| Session state and rendering | `crates/masterhubd/src/controller.rs:1439–1649`: PID pruning, Claude discovery, `claude:` filtering, ordering, session rendering and activation. |
| Existing session template | `app/src/lib/templates/data/claude-sessions.json`. |
| Integration UI registry | `app/src/lib/integrations.svelte.ts`: game modes, Claude, live surface. Trace widget-picker components separately; the registry alone is not sufficient. |
| Config/action model | `crates/masterhub-core/src/config.rs:899–970`: rotary controls and action structures. Trace session widget serialization, rendering and schemas from here. |
| Input dispatch | `crates/masterhubd/src/controller.rs:1905–2013`; existing session paging and dial behavior also around `:108–116,238–244,1033–1075`. |
| IPC types | `crates/masterhub-core/src/ipc.rs`: status, claims and events; likely boundary for a narrow native session registration protocol. |
| MCP | `crates/masterhubd/src/mcp.rs`, `crates/masterhubd/src/mcp/tools.rs`, `docs/MCP.md`. |
| Live surface | `docs/LIVE_SURFACE.md`, `crates/masterhubd/src/surface.rs`, `crates/masterhub-games/src/hub.rs` (existing external client). |
| Claude documentation | `docs/CLAUDE_CODE.md`. |

### Important distinctions

- Base status aggregation accepts arbitrary named reporters, including
  `opencode:<session_id>`. Attention wins over ready and working.
- The stock session list, session-key rendering and `session`/`sessions`
  actions explicitly filter to `claude:` and have Claude-specific naming,
  activation and checked-state behavior.
- **Do not spoof `claude:` or simply relax the filter.** That leaves incorrect
  activation, metadata and acknowledgement semantics.
- Three knobs: indexes 0 bottom-left, 1 bottom-right, 2 top; each supports
  clockwise/counterclockwise and press/release, plus an independent LED ring.
  They have no screen or configured long-press action.
- IPS dial: clockwise/counterclockwise, press/release, 600 ms configured long
  press, 240×240 display. Its built-in picker selects profiles/setups, not agent
  sessions.
- Rollers: left/right, away/toward; no press. The left roller can automatically
  page Claude slots if session keys exist and there is no overriding binding.

## Recommended implementation boundaries

Start by tracing the existing Claude widget end-to-end: picker → serialized
config → renderer → session list → physical action. Identify the smallest
shared session representation needed for Claude and OpenCode; preserve the
existing Claude config representation or provide compatible defaults.

### OpenMasterHUB responsibilities

- Add an OpenCode widget option and any narrowly required integration status UI.
- Represent provider-tagged session metadata and stable identity without
  embedding OpenCode discovery rules throughout the controller.
- Accept session snapshot/upsert/removal and lifecycle information from the
  local owning client through a defined IPC seam. Exact method names and
  schema are design work, not existing APIs.
- Render native widgets, provide paging, and dispatch an activation request
  to the client that registered the session.
- Keep Claude file discovery and Claude deep links behind their existing
  adapter. Do not force Claude onto a new external-plugin dependency.
- Expose readiness based on actual client registration/health, not merely an
  enabled toggle or presence of a config file.

### OpenCode responsibilities

- Use an OpenCode V2 plugin/client integration to supply real session metadata,
  execution state and outstanding permission/question state.
- Navigate the owning local TUI on activation. V2 documentation describes
  `context.ui.router.navigate({type:"session",sessionID})` and optional
  `context.ui.tabs.focus(sessionID)`; verify exact APIs against the installed
  version before implementing.
- Designate one hardware-owning client initially. A shared server plugin
  cannot itself assume it owns the user's terminal UI.
- A remote OpenCode server cannot directly use the local Fedora Unix socket;
  the local TUI is the natural bridge for that arrangement. Start with the
  user's local setup and clearly state untested remote behavior.

Prefer a TUI-owned bridge if its documented data/events cover both state and
activation. Add a separate server plugin only if needed. Avoid building two
competing reporters or a separate daemon without evidence that the existing
plugin lifecycle is insufficient.

Load the `opencode` skill and fetch the relevant **V2** docs before coding:

- https://opencode.ai/v2/docs/build/plugins
- https://opencode.ai/v2/docs/build/plugins/server
- https://opencode.ai/v2/docs/build/plugins/cli
- https://opencode.ai/v2/docs/build/plugins/rpc
- https://opencode.ai/v2/openapi.json

The investigation identified `permission.asked`, `form.created`, corresponding
reply/cancel events and execution events as useful inputs. Verify event shapes
and snapshot/reconnect APIs; do not implement against these names alone.

## Lifecycle and state requirements

- Track outstanding permission/form IDs independently from execution state.
  Resolving one of two prompts must not clear attention for the other.
- Track parent/child work without marking the whole session ready when one
  child ends. Distinguish success, failure, interruption and inactivity.
- Define what “ready” means and how it is acknowledged: opening the session,
  an explicit action, or a documented completion interval. Generic reporters
  do not inherit Claude's automatic checked-state behavior.
- Reconcile from a snapshot after reconnect; do not rely solely on events that
  may have been missed during startup or daemon downtime.
- Remove stale sessions on archive/delete and client disconnect as appropriate.
  A shared OpenCode server PID is not a per-session liveness signal.
- Bound duplicate ownership across multiple clients and make activation target
  routing explicit. Session IDs must be scoped to the correct OpenCode instance
  if multiple instances can be connected.
- Keep metadata minimal: session identity, display name and necessary state.
  Do not transfer prompts, transcripts, permission payloads or credentials.
- Never send a generic keystroke into whatever desktop window happens to have
  focus as a substitute for targeted session activation.

## Existing runtime seams (verified source examples)

The Unix socket uses newline-delimited JSON. Generic Base LED status already
works through this shape:

```json
{"id":1,"method":"set_status","params":{"source":"opencode:ses_example","status":"attention"}}
{"id":2,"method":"set_status","params":{"source":"opencode:ses_example","status":null}}
```

These reports survive socket disconnect. Clear them explicitly. An optional
reporter PID supports process-exit pruning, not session-end detection.

Live-surface claims instead end on disconnect. A narrow example from the
investigation is:

```json
{"id":3,"method":"claim","params":{"name":"OpenCode selector","controls":{"knobs":[2],"leds":[{"knob":2}],"keys":[0,1,2]},"apps":[],"priority":0}}
```

This claims the top knob, its ring and three keys, not the Base or IPS dial.
`apps:[]` means always eligible, not “only while OpenCode is focused.” Claimed
keys suppress their configured actions and drawing. Use returned claim IDs
when handling input. Key images are 72×72 JPEG; dial target 255 is 240×240 JPEG.

These existing APIs are useful references and test seams. They do **not**
register native OpenCode session widgets; avoid mistaking a live-surface
demonstration for completion of the user's request.

## Validation plan

1. Add focused tests around new session serialization, provider separation,
   state reduction, stable-ID activation and lifecycle recovery.
2. Verify old Claude configurations still load and behave correctly, including
   paging, checked state, activation and status precedence.
3. Use the isolated `--no-modules` daemon arrangement documented in
   `docs/MCP.md` to exercise IPC/config behavior without altering live profiles.
   Confirm the actual invocation and config isolation from that document.
4. Exercise two OpenCode sessions with overlapping permission/question events,
   child completion, failure, archive/delete, reconnection and crash cleanup.
5. Exercise daemon restart while clients remain open, client restart while the
   daemon remains open, and two candidate clients competing for ownership.
6. Run project-appropriate Rust/frontend checks and build both daemon and UI.
7. Back up the installed user configuration before agreed live changes. Stop
   the service before replacing a running binary; keep a known-good binary
   available for rollback. Coordinate app restart and plugin enablement.
8. On hardware, choose the new widget in the GUI, save/reload, verify names and
   status, page with a rotary control, and press a displayed session key.
9. With two terminal windows on GNOME, verify that only the designated TUI
   navigates to the intended session. No automatic window raising is promised.
10. Disable/disconnect the integration and verify cleanup and normal configured
    control behavior. Record exactly what was tested versus still proposed.

## Stop condition and deliverables

Deliver a working native OpenCode widget, an installable local OpenCode bridge,
documented supported controls and limitations, focused regression proof, and
real hardware verification. Update this document with implementation paths and
results. Do not commit, push or publish unless requested.

If current OpenCode plugin APIs cannot support the chosen activation/lifecycle
contract, report that concrete blocker and obtain a scope decision rather than
silently substituting static shortcuts or an external-only display.

Investigation reference: Astra session `ses_dcda591d0ffe5A6LCWih1Iehug`.

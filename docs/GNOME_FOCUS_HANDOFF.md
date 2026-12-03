# GNOME Wayland focus tracking: implementation handoff

Date: 2026-12-01
Baseline commit: `da089dc081467e826a85b88567a456ce921f10c5`
Status: feasibility investigation complete; implementation not started.

## Goal and authorization

Enable automatic per-application MasterHUB profile switching while retaining
GNOME Wayland. The user requested an Astra feasibility investigation and this
handoff. Implementation, extension installation, and session changes have not
yet been authorized.

The investigation was read-only. Findings below are source-based proposals,
not a working prototype or live-validated GNOME integration.

## Current machine and installation

- Fedora Linux 44 Workstation; GNOME Wayland (`XDG_SESSION_TYPE=wayland`).
- Investigation reported GNOME Shell 50.6, Mutter 50.6, GJS 1.88.1.
- Repository: `/home/thibrahi/tools/openmasterhub`.
- OpenMasterHUB 2.0.0 built from source; checkout is one documentation-only
  commit past the v2.0.0 tag according to the investigation.
- Binaries: `~/.cargo/bin/masterhubd`, `~/.cargo/bin/openmasterhub`.
- User service: `~/.config/systemd/user/masterhubd.service`; enabled at login
  and verified running.
- Desktop launcher:
  `~/.local/share/applications/org.openmasterhub.OpenMasterHub.desktop`.
- USB rule installed at `/etc/udev/rules.d/70-masterhub.rules`.
- Base, keypad, knobs, rollers, and dial were successfully detected.
- App was launched through transient user unit `openmasterhub-app.service`.
- Configuration location: `~/.config/openmasterhub/config.toml`. The daemon
  initially started with an empty configuration because that file was absent;
  inspect its current state before changing anything.
- `~/.cargo/bin` was absent from the current shell PATH; use absolute paths.

GNOME focus tracking is currently unavailable. Existing Linux support targets
Hyprland and KDE. Installing Hyprland alone would not add tracking to GNOME;
using it would require switching desktop sessions. The user chose to explore
native GNOME support instead.

## Feasibility and evidence

Recommended approach: an optional GNOME Shell extension sends the focused
application identity directly to the daemon over the user's session D-Bus.

The extension can observe `global.display`'s `notify::focus-window` signal and
read `Meta.Window.get_wm_class()`. Mutter 50.6 maps native Wayland
`xdg_toplevel` app IDs into window class fields, allowing class-based matching
for both native Wayland and XWayland clients. No window titles are required
for the initial feature.

Sources used by Astra:

- [Meta.Display focus-window](https://mutter.gnome.org/meta/property.Display.focus-window.html)
- [Mutter 50.6 Wayland implementation](https://github.com/GNOME/mutter/blob/50.6/src/wayland/meta-wayland-xdg-shell.c)
- [GNOME Shell 50.6 introspection implementation](https://github.com/GNOME/gnome-shell/blob/50.6/js/misc/introspect.js)

Do not assume a daemon can freely call
`org.gnome.Shell.Introspect.GetWindows`: Shell checks callers against an
allowlist, and OpenMasterHUB is not on it. Do not enable unsafe Shell mode as
a workaround.

The Window Calls extension suggestion in
`app/src/lib/mock/handlers/system.ts:42` is mock UI data. Installing that
extension alone does not connect the current daemon to GNOME.

## Code map

Locations below were reported by the investigation at the baseline commit;
recheck line numbers before editing.

| Location | Relevance |
| --- | --- |
| `crates/masterhubd/src/focus/kde.rs:57–66,152–158` | Existing session-bus receiver owns `org.openmasterhub.Focus`; `ActiveWindow(class)` becomes `Msg::ActiveApp`. Current callback does not verify sender identity. |
| `crates/masterhubd/src/controller.rs:405–410,806–830` | Existing active-app processing, own-window exclusion, claims, and setup/pin-aware switching. Reuse this logic. |
| `crates/masterhubd/src/focus/mod.rs:13–31` | Focus backend integration. |
| `crates/masterhubd/src/focus/mod.rs:20–22,63–65` | Non-Hyprland Linux window-list/raise operations currently fall through to KDE. GNOME needs explicit handling. |
| `crates/masterhubd/src/ipc.rs:348` | Focus status integration. |
| `app/src-tauri/src/system.rs:474–480,499` | Desktop-side status and capability reporting. |

## Proposed minimum implementation

1. Add an optional two-file GNOME extension: `metadata.json` and
   `extension.js`. Choose a repository location and stable UUID consistent
   with existing packaging conventions after inspecting them.
2. Report the current app class immediately on enable, then only changes.
   Watch the daemon's D-Bus name and resend current focus when it returns,
   including when the focused window has not changed.
3. Disconnect signal handlers and D-Bus watches on disable. Define a small
   lifecycle contract for readiness and disablement before implementing it.
4. Extract the KDE session-bus receiver into shared Linux code so only one
   component owns the bus name. Distinguish GNOME and KWin reports.
5. Verify incoming callers against the current unique owner of
   `org.gnome.Shell` or `org.kde.KWin`, as appropriate; track owner changes.
   Confirm actual extension sender identity in the prototype rather than
   assuming it. Reject unrelated callers.
6. Feed valid class reports into existing `Msg::ActiveApp` processing. Retain
   current rules, pinning, setup behavior, and hardware control.
7. Mark GNOME tracking ready only after a live extension report, rather than
   from desktop detection alone. Clear readiness on extension disable or
   Shell owner loss, and show actionable enablement guidance when absent.
8. Expose the latest reported app class for copying into manual profile rules.
9. Return an explicit unsupported capability/result for GNOME window listing
   and window raising in this first release instead of attempting KWin.

Send class-only reports directly to the daemon; do not broadcast desktop
activity. The extension runs inside Shell with the user's trust. No root
access, system-bus policy changes, or unsafe Shell mode should be required.

### Scope boundary

Deliver focus-driven switching using manually entered app rules. Live window
picking, title-based claims, and raising applications are separate features.
Do not expand into a new profile engine or modify hardware protocols.

## Deployment and compatibility

- Begin with `shell-version: ["50"]`; add majors only after validation.
- Package an optional extension ZIP or distro subpackage with explicit
  per-user enablement through GNOME Extensions.
- A manually installed extension may require logout/login before discovery
  on Wayland. Do not log out or restart the user's session automatically.
- Keep manual profile switching usable when extensions are disabled or
  blocked after a Shell upgrade.
- Preserve user configuration and the working installed binaries/service
  until replacement and rollback procedures are agreed.

## Validation and acceptance

First validate in a disposable Fedora 44 GNOME Wayland session. Configure two
visibly distinct profiles and verify reported class, selected profile, and
device output agree when changing focus.

Required cases:

- Native Wayland app, XWayland app, and an unmatched app.
- Pinned profile and existing setup switching semantics.
- OpenMasterHUB's own window, transient dialogs, overview, and lock/unlock.
- Null focus and missing/late app IDs without unintended fallback flicker.
- Extension disable/re-enable and Shell D-Bus owner loss.
- Daemon restart while focus stays unchanged: recover without another Alt-Tab.
- Unrelated D-Bus callers cannot submit focus reports.
- GNOME status accurately distinguishes missing extension from live tracking.
- Unsupported GNOME picker/raise operations do not call KWin.
- Existing KDE and Hyprland behavior remains functional.

Add focused regression tests for shared receiver authorization/lifecycle and
backend routing where repository test seams permit; use live validation for
Shell APIs and actual focus behavior. Run the appropriate Rust and frontend
checks after inspecting the project's test conventions.

Stop the first implementation slice once class-only GNOME switching,
lifecycle recovery, truthful status, and existing-backend regression checks
pass. Record exact versions and observed results, including remaining gaps.

## Open decisions and estimates

- Define behavior for null focus, missing app IDs, dialogs, overview, and
  lock state; avoid fallback-profile flicker without hiding genuine changes.
- Confirm whether focus-only manual rules satisfy the first release; adding
  a live picker materially expands the extension protocol and scope.
- Decide extension UUID, packaging location, distribution mechanism, and
  precise readiness/disablement protocol.
- Validate sender ownership assumptions and GNOME lifecycle APIs live.

Astra's planning estimate: half a day to one engineer-day for a GNOME 50
prototype; two to four engineer-days total for a packaged focus-only release
with lifecycle handling, status, and regression testing. These are estimates,
not measured implementation durations.

## Next operator steps

1. Obtain approval to implement the bounded prototype.
2. Read applicable repository instructions and inspect the mapped code and
   existing tests at the current revision.
3. Agree the null-focus policy and extension/daemon lifecycle contract.
4. Implement and validate in an isolated session before proposing installation
   into the user's working GNOME session.
5. Record verification results and installation/rollback instructions.

Investigation session reference: `ses_dcdadf4d5ffeWisfOE4KmYD7Xh` (Astra).

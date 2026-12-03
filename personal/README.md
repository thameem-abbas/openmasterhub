# Personal working setup — 2026-12-03

This branch preserves the custom OpenMasterHUB source, integrations, icons and
documentation used on the laptop. It is a working snapshot, not an upstream PR.

- `config.toml`: exact live layout at capture time, including current knob
  bindings. Absolute paths refer to `/home/thibrahi`; adjust on another host.
- `../integrations/opencode/`: globally registered TUI plugin; installation is
  described in `../docs/OPENCODE_SESSIONS.md`.
- `../integrations/meet/`: Meet adapter, service and installation instructions.
- `../docs/STREAM_DECK_FEATURE_HANDOFF.md`: feature inventory and deployment
  locations. The captured config takes precedence over older layout descriptions.
- `meet-extension/captions.patch` and `meet-extension/tests/`: companion changes
  from the separate `streamdeck-googlemeet` checkout, based on commit
  `b0487fa5d44fb120cec17c89aadc7c56d201297e`. Apply the patch to that repository and
  copy these tests into its `tests/` directory before reloading the unpacked
  browser extension.

Build the daemon and application from this branch using the repository's build
instructions. Install the integrations, review the captured configuration, and
restore it to `~/.config/openmasterhub/config.toml` when appropriate. Hex is an
external prerequisite. This snapshot does not include credentials, browser
profiles, session histories, external binaries or SSH configuration.

The IPC leak fix is tracked separately in upstream PR #53 and is not included
in this snapshot. The generic session-source design is a proposal; this branch
retains the working custom implementation.

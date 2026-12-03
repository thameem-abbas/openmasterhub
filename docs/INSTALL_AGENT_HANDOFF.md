# OpenMasterHUB installation handoff: csb-woowee

## Objective and current context

The user temporarily moved the physical MasterHUB to `csb-woowee`. Install and
verify OpenMasterHUB on that host. These are instructions for a future agent;
installation on csb-woowee has not been performed or verified in this session.

The previously verified installation was on the Fedora 44 laptop, not
csb-woowee. Do not assume the same OS, user home, desktop session, dependencies,
repository location, or installed version on the new host.

Related feature handoffs:

- `docs/GNOME_FOCUS_HANDOFF.md`
- `docs/OPENCODE_WIDGETS_HANDOFF.md`

Neither feature is implemented by the installation procedure below.

## 1. Inspect the target host

Use the user's existing SSH configuration to reach `csb-woowee`, or work in an
agent session already on that machine. Read applicable `AGENTS.md` instructions.
Inspect:

```sh
hostname
id
cat /etc/os-release
uname -m
lsusb
command -v cargo rustc node npm pkg-config
systemctl --user status masterhubd --no-pager
```

Confirm the Cooler Master USB vendor `2516` is visible on **this host**. Expected
modules from the laptop were Base `01f6`, keypad `01fe`, knobs `0202`, rollers
`0204`, and IPS dial `0206`. Module presence may differ after moving the cable.

Determine whether the target has an active local graphical session. SSH
environment variables do not prove the local desktop type. Inspect logind
sessions as necessary. A desktop GUI and session-based USB access need a real
graphical login; never invent DISPLAY, Wayland socket or D-Bus addresses from
the laptop. If the host is headless, clarify the intended UI and device-access
arrangement before changing permissions.

Check for an existing repository and install before cloning or overwriting.
Record revision, working-tree changes, existing binaries, service and user
config. Preserve existing user work and back up files that need replacement.
Stop a running service before replacing its binary. Quit any vendor application
that might compete for the modules.

## 2. Obtain source

Upstream: https://github.com/hoxton314/openmasterhub

Use an existing checkout if appropriate. Otherwise clone into an agreed user
workspace. Choose an explicit release/revision and read its README; do not
assume future upstream instructions match this handoff. The laptop was built
from commit `da089dc081467e826a85b88567a456ce921f10c5` (version 2.0.0).

These handoff files may only exist as local uncommitted files in the laptop
checkout. An upstream clone will not necessarily contain them. Transfer the
needed documentation explicitly rather than assuming it was published.

Run subsequent repository-relative commands at the checkout root unless a
different directory is specified.

## 3. Install prerequisites and device rule

On **Fedora**, these packages successfully supported the laptop build:

```sh
sudo dnf install cargo rust gcc gcc-c++ make pkgconf-pkg-config \
  gtk3-devel webkit2gtk4.1-devel libayatana-appindicator-gtk3-devel \
  systemd-devel openssl-devel
```

Node.js and npm were already present there. Install suitable versions if absent;
check the selected frontend dependencies' engine requirements. For other
distributions, resolve their actual package names and Rust/Tauri prerequisites
instead of copying the Fedora command. Check that Rust supports the checkout's
edition and dependency requirements.

```sh
cargo --version
node --version
npm --version
pkg-config --modversion gtk+-3.0 webkit2gtk-4.1 ayatana-appindicator3-0.1 libudev openssl
```

Install the repository's USB access rule:

```sh
sudo install -m644 udev/70-masterhub.rules /etc/udev/rules.d/
sudo udevadm control --reload
sudo udevadm trigger
```

If sudo requires a password, give these commands to the user to run locally;
do not request their password through chat. Verify access as the intended
desktop user. The rule uses `uaccess`, so installation of the rule alone does
not guarantee access for a headless or inactive SSH user. Diagnose actual
permissions if needed; do not run the app as root or chmod devices globally.
Virtual keyboard actions also require access to `/dev/uinput`; verify it during
functional testing rather than assuming USB access proves keyboard injection.

## 4. Build and install

Daemon, from repository root:

```sh
cargo install --locked --path crates/masterhubd
```

Desktop app, with `app/` as the command working directory:

```sh
npm ci
npx tauri build --no-bundle
```

Back at repository root, install the app:

```sh
install -Dm755 target/release/openmasterhub "$HOME/.cargo/bin/openmasterhub"
```

The standard workspace puts the executable in `target/release`; account for
an explicitly configured `CARGO_TARGET_DIR` if present. If either build fails,
resolve the actual error before enabling a missing or stale executable. Do
not replace dependency versions or lockfiles merely to suppress warnings.

## 5. Install and enable the user service

Inspect and back up any existing user unit before replacing it. The upstream
unit expects `/usr/bin/masterhubd`; a per-user build needs its actual path:

```sh
mkdir -p "$HOME/.config/systemd/user"
sed "s|/usr/bin/|$HOME/.cargo/bin/|" dist/masterhubd.service > "$HOME/.config/systemd/user/masterhubd.service"
systemctl --user daemon-reload
systemctl --user enable --now masterhubd
systemctl --user status masterhubd --no-pager
journalctl --user -u masterhubd -n 60 --no-pager
```

The unit is tied to `graphical-session.target`. Do not enable linger or convert
it to a system service automatically to work around a missing desktop session.
Confirm the target user's session bus is available when running via SSH.

Expected evidence: active daemon, local socket listening, connected module
messages without access-denied errors. On first run, an absent config may
produce an empty-config warning; use onboarding to configure it, or explicitly
agree to import a backed-up laptop configuration. Do not overwrite target
profiles automatically.

## 6. Desktop launcher and first run

The upstream desktop entry uses `Exec=openmasterhub`; the desktop PATH may not
include `~/.cargo/bin`. Install the entry and edit its Exec field to the target
user's **absolute** installed executable path using the patch tool. Do not put
literal `$HOME` or `~` in the desktop Exec field.

```sh
install -Dm644 dist/org.openmasterhub.OpenMasterHub.desktop "$HOME/.local/share/applications/org.openmasterhub.OpenMasterHub.desktop"
install -Dm644 app/src-tauri/icons/128x128.png "$HOME/.local/share/icons/hicolor/128x128/apps/openmasterhub.png"
update-desktop-database "$HOME/.local/share/applications"
```

Run `update-desktop-database` if available. Launch OpenMasterHUB from the target
desktop applications menu and complete onboarding. In a local graphical
terminal, the explicit command is:

```sh
"$HOME/.cargo/bin/openmasterhub"
```

Do not start the GUI blindly from SSH. Confirm its graphical environment first.
App autostart is separate from daemon autostart and can be chosen in Settings.

## 7. Optional OpenCode MCP connection on this host

The laptop's OpenCode config does not automatically configure csb-woowee.
Determine **where the OpenCode server process runs**: local stdio MCP commands
execute on that machine. An OpenCode server on the laptop cannot reach the
csb-woowee daemon through the laptop's local Unix socket.

For OpenCode running on csb-woowee as the same user:

1. In OpenMasterHUB, enable **Settings → AI agents → Run MCP server**.
2. Load the `opencode` skill and check current V2 MCP documentation.
3. Add the server globally, preserving unrelated configuration:

   ```sh
   opencode mcp add openmasterhub --global -- "$HOME/.cargo/bin/masterhubd" mcp
   ```

4. Set that entry's `protocol` to `legacy` in the actual global config using
   the patch tool. It belongs under `mcp.servers.openmasterhub`; the command
   should contain the expanded target-user absolute path.
5. Verify:

   ```sh
   opencode mcp list
   ```

6. Read `get_hub` and `list_profiles` through MCP to confirm actual daemon
   access. Configuration changes hot-reload in OpenCode; a service restart
   should not be necessary.

If OpenCode runs elsewhere, report the placement mismatch and agree on a
separate remote-access design rather than exposing the socket over TCP or
assuming local MCP configuration reaches the other machine.

MCP enables agent configuration of the hub. It does **not** add OpenCode session
widgets; that work is described in `OPENCODE_WIDGETS_HANDOFF.md`.

## 8. Completion evidence

Report the target hostname/user, selected source revision, installed paths,
service status, modules detected, GUI launch result, and MCP result if enabled.
Verify one agreed ordinary control action, including uinput permission if a
keyboard action is chosen. State any actions that still need physical user
confirmation.

On GNOME Wayland, automatic focus tracking is currently unsupported; manual
profile selection remains available. Missing global shortcuts or layer-shell
switch overlays on GNOME do not by themselves indicate daemon failure.

If modules remain in vendor hardware mode, the upstream README advises a
physical unplug/replug after quitting the competing vendor app. Ask the user
to do that if logs indicate it is needed.

Keep the laptop installation intact: the cable move is temporary. Do not
uninstall it or automatically synchronize configs between hosts. Finish with
the installed service and GUI verified, or clearly identify the remaining
blocker rather than claiming installation from build success alone.

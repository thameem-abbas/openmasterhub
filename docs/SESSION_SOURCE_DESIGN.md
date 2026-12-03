# Native session sources: proposed design

## Goal

Support OpenCode through a small, application-neutral session interface. Keep
application API access in the local TUI plugin and native presentation in
OpenMasterHUB. This is a proposal, not an implemented API.

Preserve five recent-session keys, independent dial browsing, structured review
alerts, child-to-root activity aggregation, optional remote engines, and safe
navigation to the session shown. Pressing a review alert navigates; it never
approves a request.

## Responsibilities

| Component | Owns |
| --- | --- |
| OpenCode TUI plugin | Authenticated discovery, root/status normalization, actual visits, navigation |
| Generic session registry | Engine identity, connection ownership, snapshots, MRU, attention and offline state |
| Native widgets and hardware worker | Rendering, browsing, editor configuration and frame-bound activation |

Reuse existing IPC and widget infrastructure. Avoid a general plugin framework
or a daemon dependency on OpenCode APIs. Keep existing Claude integration intact;
share components only where semantics already match.

## Proposed contract

Illustrative messages:

```text
register_session_source(provider, engine_key, label) -> lease
replace_sessions(lease, revision, sessions[], visits[])
activate_session(lease, session_id, activation_id) -> owning connection
```

- Session identity is `(provider, engine_key, session_id)`; labels are display
  metadata. Remove hard-coded hostnames and the two-engine local/remote enum.
- One designated TUI owns navigation for an engine. Registration conflicts are
  explicit; reconnect creates a new lease and requires a fresh snapshot.
- Only actual visits promote MRU. Background activity and snapshots do not.
  Separate bounded history capacity from the configured visible slot count.
- Push activation independently of snapshot refresh. Expire stale actions and
  never replay them after reconnect.
- Disconnect removes browse/review entries; recent entries may remain visibly
  offline and non-actionable. Bound payloads and detect stalled producers.
- Credentials stay in the TUI's authenticated client. The contract provides
  navigation, not approvals, shell execution or window raising.

Example widget configuration:

```toml
widget = { kind = "session", provider = "opencode", view = "recent", slot = 0 }
widget = { kind = "session", provider = "opencode", view = "browse" }
```

## Frame-safe input

A press targets the session bound to the last successfully written frame for
that module/control, provided its owner lease is still valid. Carry an opaque
activation binding with each image; coalesce them together. Suppress ambiguous
input during transfers and invalidate bindings on disconnect, overlays and
failed writes. Identical pixels may still require a new binding.

Existing surface claims support external drawing and input, but lack this
frame identity and native session-widget configuration. A claims-only dashboard
would require API extensions and a different UX. A narrow native session-source
interface best preserves the required behavior.

## Delivery

1. **Generic session sources:** IPC capability, registry/views, native editor,
   rendering and frame-safe routing; demonstrate with a synthetic provider.
2. **OpenCode adapter:** configurable identity, discovery, visit/review handling,
   event-driven refresh with reconciliation, and portable setup documentation.
   Depends on step 1.

Keep IPC cleanup (#52 / PR #53) separate. Discuss this interface with the
maintainer before implementation. Migrate the local installation only after
parity checks, preserving rollbackable binaries/configuration and preventing
old/new adapters from competing for ownership.

## Verification and open questions

Verify duplicate IDs across engines, actual-visit MRU ordering, overlapping
review requests, reordered/coalesced frames, reconnect without action replay,
and compatibility with claims, picker, pause and Claude. Physically verify the
five keys and independent dial with local and optional remote engines.

Before implementation, establish a supported stable engine identifier and a
supported cross-project discovery API for the minimum OpenCode version. The
current adapter uses `debug.location.list`; event coverage also needs validation.
Choose bounded history capacity explicitly. Durable MRU, automatic owner
takeover and a full Claude migration are deferred.

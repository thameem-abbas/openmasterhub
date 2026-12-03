import { createConnection } from 'node:net';
import { appendFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { sessions } from './sessions.js';

// The TUI and both tunnel endpoints are on the laptop. Ask the engine serving
// the rows for its identity. An SSH alias need not match its kernel hostname.
export function engineScope(serverHost, laptopHost, label) {
  const normalize = host => typeof host === 'string' ? host.trim().toLowerCase().replace(/\.$/, '') : '';
  const host = normalize(serverHost), laptop = normalize(laptopHost);
  if (!host || !laptop || host === 'localhost' || host === 'localhost.localdomain') return;
  if (label && !['LOCAL · laptop', 'REMOTE · csb-woowee'].includes(label)) return;
  if (host === laptop) return label === 'REMOTE · csb-woowee' ? undefined : 'local';
  if (host.split('.')[0] === 'csb-woowee' || label === 'REMOTE · csb-woowee') return 'remote';
}

// One request in flight. Reconnect always begins with a fresh server snapshot.
export function start(context, visits, record, path = join(process.env.XDG_RUNTIME_DIR || tmpdir(), 'openmasterhub.sock')) {
  let stopped = false, current, timer;
  const label = process.env.AGENT_SHED_CONNECTION_LABEL;
  const last = new Map();
  function trace(stage, scope, owner, rare = false) {
    if (!process.env.XDG_RUNTIME_DIR) return;
    if (rare && Date.now() - (last.get(stage) ?? 0) < 60000) return;
    last.set(stage, Date.now());
    try {
      appendFileSync(join(process.env.XDG_RUNTIME_DIR, 'openmasterhub-activation.jsonl'),
        JSON.stringify({at:new Date().toISOString(), rev:1, stage, scope, pid:process.pid, owner}) + '\n', {mode:0o600});
    } catch { /* diagnostics must not prevent navigation */ }
  }
  function connect() {
    const socket = current = createConnection(path);
    const lines = createInterface({ input: socket });
    const abort = new AbortController();
    let id = 0, rows = [], scope, owner, verify;
    async function publish() {
      const deadline = setTimeout(() => { trace('snapshot_timeout', scope, owner, true); socket.destroy(); }, 10000);
      try {
        const options = { signal: abort.signal };
        const info = await context.client.server.info(options);
        scope = engineScope(info.hostname, hostname(), label);
        if (!scope) throw new Error('Unrecognized OpenCode engine');
        const snapshot = await sessions(context.client, options, visits);
        snapshot.scope = scope;
        rows = snapshot.sessions;
        if (!socket.destroyed) socket.write(JSON.stringify({ id: ++id, method: 'opencode_snapshot', params: snapshot }) + '\n');
      } catch { trace('snapshot_failed',scope,owner,true); socket.destroy(); } finally { clearTimeout(deadline); }
    }
    socket.on('error', () => socket.destroy());
    socket.once('connect', publish);
    let responseTimer;
    // Bound the request/response cycle even when the daemon broadcasts unrelated events.
    const arm = () => { responseTimer = setTimeout(() => socket.destroy(), 15000); };
    arm();
    lines.on('line', line => {
      try {
        const msg = JSON.parse(line);
        if (msg.type !== 'response' || msg.id !== id || socket.destroyed) return;
        if (msg.error || !msg.result) {
          trace(String(msg.error).includes('another TUI owns') ? 'duplicate_owner' : 'snapshot_rejected',scope,owner,true);
          return socket.destroy();
        }
        if (id === 1) { owner = msg.result.owner; trace('accepted',scope,owner,true); }
        clearTimeout(responseTimer);
        const sessionID = msg.result.activate;
        if (sessionID) {
          trace('received',scope,owner);
          try {
            if (!rows.some(r => r.id === sessionID)) trace('missing_row',scope,owner);
            else {
              const matches = () => { const r = context.ui.router.current(); return r.type === 'session' && r.sessionID === sessionID; };
              if (matches()) { record(sessionID); trace('already_current',scope,owner); }
              else {
                context.ui.router.navigate({ type: 'session', sessionID });
                verify = setTimeout(() => {
                  try { trace(matches() ? 'route_matched' : 'route_mismatch',scope,owner); }
                  catch { trace('route_read_error',scope,owner); }
                }, 250);
              }
            }
          } catch { trace('navigation_error',scope,owner); }
        }
        timer = setTimeout(() => { arm(); void publish(); }, 1000);
      } catch { trace('response_failed',scope,owner,true); socket.destroy(); }
    });
    socket.once('close', () => {
      abort.abort(); lines.close(); clearTimeout(timer); clearTimeout(responseTimer); clearTimeout(verify);
      if (!stopped) timer = setTimeout(connect, 2000);
    });
  }
  connect();
  return () => { stopped = true; clearTimeout(timer); current.destroy(); };
}

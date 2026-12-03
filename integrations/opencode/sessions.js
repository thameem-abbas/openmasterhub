// Snapshot rather than event replay: recover pending prompts and outcomes after either side restarts.
export async function sessions(client, options, visits = []) {
  const list = async () => {
    const rows = new Map();
    let cursor;
    do {
      const page = await client.session.list(cursor ? { cursor } : { archived: false, limit: 100 }, options);
      for (const row of page.data) rows.set(row.id, row);
      cursor = page.cursor.next;
    } while (cursor);
    return rows;
  };
  // Requests live in loaded locations; don't boot every historical directory to poll it.
  const loadPending = async () => {
    const locations = await client.debug.location.list(options);
    const pending = new Set();
    for (let i = 0; i < locations.length; i += 4) {
      await Promise.all(locations.slice(i, i + 4).map(async location => {
        const [permissions, forms] = await Promise.all([client.permission.request.list({ location }, options), client.form.list({ location }, options)]);
        for (const p of [...permissions.data, ...forms.data]) pending.add(p.sessionID);
      }));
    }
    return pending;
  };
  const [rows, active, pending] = await Promise.all([list(), client.session.active(options), loadPending()]);
  const families = new Map();
  const roots = new Map();
  for (const row of rows.values()) {
    let root = row;
    while (root.parentID && rows.has(root.parentID)) root = rows.get(root.parentID);
    if (root.parentID) continue; // archived, deleted or outside this location
    roots.set(row.id, root.id);
    const family = families.get(root.id) ?? { root, pending: false, running: false };
    family.pending ||= pending.has(row.id);
    family.running ||= active[row.id]?.type === 'running';
    families.set(root.id, family);
  }
  const times = new Map();
  for (const visit of visits) {
    const root = roots.get(visit.id);
    if (root && !times.has(root)) times.set(root, visit.at);
    if (times.size === 5) break;
  }
  const recent = [...times.keys()];
  const ordered = Array.from(families.values()).sort((a,b) => b.root.time.created - a.root.time.created || a.root.id.localeCompare(b.root.id));
  const keep = new Set([...recent, ...ordered.filter(f => f.pending).map(f => f.root.id), ...ordered.map(f => f.root.id)]);
  const retained = new Set(Array.from(keep).slice(0, 1024));
  return { recent, visited: [...times.values()], sessions: ordered.filter(f => retained.has(f.root.id)).map(({root, pending, running}) => ({
    id: root.id,
    name: Array.from([root.title?.trim() || root.id, root.location?.directory?.split('/').filter(Boolean).at(-1)].filter(Boolean).join(' · ')).slice(0, 100).join(''),
    state: pending ? 'attention' : running ? 'working' : root.outcome === 'succeeded' ? 'ready' : root.outcome ?? 'idle',
  })) };
}

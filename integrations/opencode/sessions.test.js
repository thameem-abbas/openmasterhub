import assert from 'node:assert/strict';
import test from 'node:test';
import { sessions } from './sessions.js';

test('old visited and waiting families survive the cap without recency from background activity', async () => {
  const rows = Array.from({length: 1100}, (_, i) => ({ id: String(i), time: {created: i} }));
  rows.push({id: 'child', parentID: '0', time: {created: 1100}});
  const client = {
    debug: {location: {list: async () => [{directory: '/old/project'}]}},
    session: { list: async input => { assert.equal(input.directory, undefined); return {data: rows, cursor: {}}; }, active: async () => ({ '1': {type:'running'} }) },
    permission: { request: { list: async () => ({data: [{sessionID: '2'}]}) } },
    form: { list: async () => ({data: []}) },
  };
  const snapshot = await sessions(client, {}, ['missing','child','5','0','4','3','8'].map((id,i) => ({id,at:10-i})));
  assert.deepEqual(snapshot.recent, ['0','5','4','3','8']);
  assert.equal(snapshot.sessions.length, 1024);
  assert.equal(snapshot.sessions.at(-1).id, '0');
  assert.ok(snapshot.sessions.some(r => r.id === '2' && r.state === 'attention'));
  assert.ok(!snapshot.sessions.some(r => r.id === '1'));
});

test('reconcile overlapping prompts, child work and terminal outcomes from the API snapshot', async () => {
  const location = { directory: '/project' };
  const root = { id: 'r', time: { created: 1 }, title: 'Review', outcome: 'succeeded' };
  const child = { id: 'c', parentID: 'r', time: { created: 2 }, outcome: 'succeeded' };
  const rows = [root, child];
  let active = { c: { type: 'running' } };
  const permissions = [{ sessionID: 'r', id: 'p1' }, { sessionID: 'r', id: 'p2' }];
  const forms = [{ sessionID: 'c', id: 'q1' }];
  const client = {
    debug: {location: {list: async () => [location]}},
    session: {
      list: async input => input.cursor ? { data: rows.slice(1), cursor: {} } : { data: rows.slice(0, 1), cursor: { next: 'second' } },
      active: async () => active,
    },
    permission: { request: { list: async () => ({ data: permissions }) } },
    form: { list: async () => ({ data: forms }) },
  };
  const expect = async state => assert.deepEqual(await sessions(client, {}, [{id:'c',at:3},{id:'r',at:2}]), { recent: ['r'], visited:[3], sessions: [{ id: 'r', name: 'Review', state }] });
  await expect('attention'); permissions.pop(); await expect('attention');
  permissions.pop(); await expect('attention'); forms.pop(); await expect('working');
  active = {}; await expect('ready');
  root.outcome = 'failed'; await expect('failed');
  root.outcome = 'interrupted'; await expect('interrupted');
  delete root.outcome; await expect('idle');
  rows.shift(); assert.deepEqual(await sessions(client, {}), { sessions: [], recent: [], visited:[] });
});

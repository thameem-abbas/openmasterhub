import test from 'node:test';
import assert from 'node:assert/strict';
import { engineScope } from './bridge.js';

test('missing launcher metadata cannot silently assign a remote engine to Local', () => {
  const scope = (server, label) => engineScope(server, 'laptop.example', label);
  assert.equal(scope('LAPTOP.EXAMPLE.'), 'local');
  assert.equal(scope('csb-woowee.example'), 'remote');
  assert.equal(scope('different-machine.example'), undefined);
  assert.equal(scope(null, 'LOCAL · laptop'), undefined);
  assert.equal(scope('laptop.example', 'REMOTE · csb-woowee'), undefined);
  assert.equal(scope('different-machine.example', 'REMOTE · csb-woowee'), 'remote');
  assert.equal(scope('different-machine.example', 'LOCAL · laptop'), undefined);
  assert.equal(scope('csb-woowee.example', 'REMOTE · explicit server'), undefined);
});

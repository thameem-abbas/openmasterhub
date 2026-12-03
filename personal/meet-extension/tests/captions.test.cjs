const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const source = ['base', 'toggle', 'icon_based_toggle', 'captions'].map(name =>
  readFileSync(join(__dirname, '../browser-extension/event_handlers', `${name}_event_handler.js`), 'utf8')
).join('\n');

function fixture({ legacy = false, reveal = true, enter = false, rerender = false, acknowledge = true, pressed = null, initiallyOn = false } = {}) {
  let now = 0, mounted = legacy, hovered = false;
  const history = [], states = [], body = {};
  const onIcon = legacy ? 'closed_caption' : 'check';
  const icon = { textContent: initiallyOn ? onIcon : 'closed_caption_off' };
  const nextIcon = initiallyOn ? 'closed_caption_off' : onIcon;
  let clickedAt;
  const button = {
    isConnected: true, getAttribute: name => name === 'aria-label' ? (icon.textContent === onIcon ? 'Turn off live captions' : 'Turn on captions') : null, contains: node => node === button,
    getBoundingClientRect: () => ({ x: 0, y: 0, width: 32, height: 32 }),
    jsname: legacy ? 'r8qRAd' : 'RrG0hf', matches: () => hovered,
    checkVisibility: () => mounted, querySelectorAll: () => [icon],
    click() {
      history.push('captions'); clickedAt = now;
      if (acknowledge) icon.textContent = rerender ? '' : nextIcon;
    }
  };
  const placeholder = { ...button, contains: node => node === placeholder, click: () => assert.fail('clicked transient option') };
  const replacement = { ...button, click: () => assert.fail('clicked again after replacement') };
  const translate = { jsname: 'translate', checkVisibility: () => true, querySelectorAll: () => [{ textContent: 'check' }], click: () => assert.fail('clicked Translate') };
  const owner = { matches: () => hovered, querySelector: () => ({ ...trigger, isConnected: true }) };
  const trigger = {
    isConnected: true, getAttribute: name => name === 'aria-pressed' ? pressed : 'false', closest: () => owner,
    click: () => assert.fail('clicked combined trigger'),
    dispatchEvent(event) {
      history.push(event.type);
      if (event.bubbles && event.relatedTarget === body && event.type === 'mouseover' && reveal) {
        queueMicrotask(() => { mounted = true; hovered = enter; trigger.isConnected = !rerender; });
      }
      if (event.type === 'mouseout' && rerender) assert.equal(icon.textContent, nextIcon, 'closed before state acknowledgment');
    }
  };
  const document = {
    body, querySelector: s => s === 'button[aria-label="Captions and translation"]' ? trigger : null,
    elementFromPoint: () => rerender && now === 50 ? placeholder : button,
    querySelectorAll: s => [translate, ...(mounted ? [rerender && now === 50 ? placeholder : rerender && clickedAt !== undefined ? replacement : button] : [])].filter(b => s.includes(`button[jsname="${b.jsname}"]`))
  };
  const Handler = vm.runInNewContext(`${source}\nCaptionsEventHandler`, {
    document, window: {}, performance: { now: () => now },
    setTimeout(fn, ms) {
      now += ms;
      if (rerender && acknowledge && now - clickedAt >= 700) icon.textContent = nextIcon;
      queueMicrotask(fn);
    },
    MouseEvent: class { constructor(type, init) { Object.assign(this, init, { type }); } }
  });
  const handler = new Handler({ sendMessage(m) { assert.equal(m.event, 'captionsMutedState'); states.push(m.muted); } });
  return { handler, history, states, icon };
}

test('hidden status without a proxy is silent; overlapping commands reveal and toggle once', async () => {
  const { handler, history, states } = fixture();
  handler.handleStreamDeckEvent({ event: 'getCaptionsState' });
  assert.deepEqual(history, []);
  assert.deepEqual(states, []);
  await Promise.all([handler._toggleMute(), handler._toggleMute()]);
  assert.deepEqual(history, ['mouseover', 'captions', 'mouseout']);
  assert.deepEqual(states, [false]);
});

test('hidden polls report only explicit combined states without opening the menu', () => {
  for (const [pressed, expected] of [['true', [false]], ['false', [true]], [null, []], ['mixed', []]]) {
    const { handler, states, history } = fixture({ pressed });
    handler.handleStreamDeckEvent({ event: 'getCaptionsState' });
    assert.deepEqual(states, expected);
    assert.deepEqual(history, []);
  }
});

test('visible captions-off icon overrides active translation on a state read', () => {
  const { handler, states, history } = fixture({ legacy: true, pressed: 'true' });
  handler.handleStreamDeckEvent({ event: 'getCaptionsState' });
  assert.deepEqual(states, [true]);
  assert.deepEqual(history, []);
});

test('no captions option: times out without clicking or reporting off', async () => {
  const { handler, history, states } = fixture({ reveal: false });
  await handler._toggleMute();
  assert.deepEqual(history, ['mouseover', 'mouseout']);
  assert.deepEqual(states, []);
});

test('legacy visible captions reports both icon states and toggles directly', async () => {
  const { handler, history, states, icon } = fixture({ legacy: true });
  handler.onNewStreamDeckConnection();
  await handler._toggleMute();
  icon.textContent = 'translate_cc';
  handler.handleStreamDeckEvent({ event: 'getCaptionsState' });
  assert.deepEqual(states, [true, false]);
  assert.deepEqual(history, ['captions']);
});

test('real pointer takes ownership of an opened menu', async () => {
  const { handler, history } = fixture({ enter: true });
  await handler._toggleMute();
  assert.deepEqual(history, ['mouseover', 'captions']);
});

test('one press survives trigger and option replacement and waits through a missing icon for acknowledgment', async () => {
  const { handler, history, states } = fixture({ rerender: true });
  await handler._toggleMute();
  assert.deepEqual(history, ['mouseover', 'captions', 'mouseout']);
  assert.deepEqual(states, [false]);
});

test('an unacknowledged click is never retried', async () => {
  const { handler, history, states } = fixture({ acknowledge: false });
  await handler._toggleMute();
  assert.deepEqual(history, ['mouseover', 'captions', 'mouseout']);
  assert.deepEqual(states, [true]);
});

test('disable once and acknowledge the replacement captions-off option while translation stays active', async () => {
  const { handler, history, states } = fixture({ initiallyOn: true, pressed: 'true', rerender: true });
  await handler._toggleMute();
  assert.deepEqual(history, ['mouseover', 'captions', 'mouseout']);
  assert.deepEqual(states, [true]); // actual captions muted, despite combined aria-pressed=true
});

import { Plugin } from '@opencode/plugin/tui';
import { createEffect, createRoot } from 'solid-js';
import { start } from './bridge.js';

export default Plugin.define({
  id: 'openmasterhub-sessions',
  setup(context) {
    return createRoot(dispose => {
      // Observe the owning terminal, including visits between socket snapshots.
      const visits = [];
      const record = id => {
        const old = visits.findIndex(v => v.id === id);
        if (old >= 0) visits.splice(old, 1);
        // Both TUIs run on the laptop. Record visit time here, not snapshot arrival time.
        visits.unshift({id, at: Math.round((performance.timeOrigin + performance.now()) * 1000)});
        visits.length = Math.min(visits.length, 1024);
      };
      createEffect(() => {
        const route = context.ui.router.current();
        if (route.type === 'session') record(route.sessionID); // resolve the root in the snapshot
      });
      const stop = start(context, visits, record);
      return () => { dispose(); stop(); };
    });
  },
});

// Le cache sono in comune con le altre app sulla stessa origine: Biblio deve eliminare solo le proprie
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

test('service worker: elimina solo le vecchie cache di Biblio', async () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8'), current = /CACHE = '([^']+)'/.exec(src)[1];
  const keys = new Set(['biblio-v1', current, 'tabi-shell-v19', 'workbox-precache-v2-https://filippomenegatti.github.io/gym-app/']);
  const on = {}, caches = { keys: async () => [...keys], delete: async k => keys.delete(k) };
  vm.runInNewContext(src, { caches, self: { addEventListener: (t, f) => { on[t] = f; }, clients: { claim: async () => {} } } });
  let done; on.activate({ waitUntil: p => { done = p; } }); await done;
  assert.deepEqual([...keys], [current, 'tabi-shell-v19', 'workbox-precache-v2-https://filippomenegatti.github.io/gym-app/']);
});

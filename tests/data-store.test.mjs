import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { createStore, STORAGE, MAX_RECORDS } = require('../js/data-store.js');

function memoryStorage(options = {}) {
  const map = new Map(Object.entries(options.initial || {}));
  return {
    map,
    failWrites: Boolean(options.failWrites),
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) {
      if (this.failWrites) throw new Error('QuotaExceededError');
      map.set(key, String(value));
    },
    removeItem(key) { map.delete(key); },
  };
}

test('getData returns an empty array for missing, malformed, or non-array values', () => {
  const storage = memoryStorage({
    initial: {
      missing: 'not-json',
      wrongShape: '{"a":1}',
      malformed: '{oops',
    },
  });
  const store = createStore({ getStorage: () => storage, notify: () => {} });
  assert.deepEqual(store.getData('absent'), []);
  assert.deepEqual(store.getData('wrongShape'), []);
  assert.deepEqual(store.getData('malformed'), []);
  assert.deepEqual(store.getData('missing'), []);
});

test('saveData prepends records and enforces the form record cap', () => {
  const storage = memoryStorage();
  const store = createStore({ getStorage: () => storage, notify: () => {} });
  assert.equal(store.saveData(STORAGE.inquiries, { id: 1 }), true);
  assert.equal(store.saveData(STORAGE.inquiries, { id: 2 }), true);
  let rows = store.getData(STORAGE.inquiries);
  assert.deepEqual(rows.map(row => row.id), [2, 1]);

  for (let i = 0; i < MAX_RECORDS + 25; i++) {
    store.saveData(STORAGE.trials, { id: i });
  }
  rows = store.getData(STORAGE.trials);
  assert.equal(rows.length, MAX_RECORDS);
  assert.equal(rows[0].id, MAX_RECORDS + 24);
});

test('replaceData replaces complete collections and rejects non-arrays', () => {
  const storage = memoryStorage();
  const store = createStore({ getStorage: () => storage, notify: () => {} });
  assert.equal(store.replaceData(STORAGE.photos, [{ id: 1 }, { id: 2 }]), true);
  assert.deepEqual(store.getData(STORAGE.photos), [{ id: 1 }, { id: 2 }]);
  assert.equal(store.replaceData(STORAGE.photos, []), true);
  assert.deepEqual(store.getData(STORAGE.photos), []);
  assert.equal(store.replaceData(STORAGE.photos, { not: 'array' }), false);
  assert.equal(store.replaceData(STORAGE.photos, null), false);
});

test('write failures are handled and reported instead of throwing', () => {
  const storage = memoryStorage({ failWrites: true });
  const messages = [];
  const store = createStore({ getStorage: () => storage, notify: message => messages.push(message) });
  assert.equal(store.saveData(STORAGE.messages, { id: 1 }), false);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /could not save/i);

  const silentMessages = [];
  const silentStore = createStore({ getStorage: () => storage, notify: message => silentMessages.push(message) });
  assert.equal(silentStore.replaceData(STORAGE.messages, [{ id: 1 }], { silent: true }), false);
  assert.deepEqual(silentMessages, []);
});

test('unavailable storage fails closed and notifies without throwing', () => {
  const messages = [];
  const store = createStore({
    getStorage: () => { throw new Error('storage blocked'); },
    notify: message => messages.push(message),
  });
  assert.deepEqual(store.getData(STORAGE.members), []);
  assert.equal(store.getObject(STORAGE.memberSession, null), null);
  assert.equal(store.saveData(STORAGE.members, { id: 1 }), false);
  assert.equal(store.removeData(STORAGE.members), false);
  assert.equal(messages.length, 1);
});

test('getObject and setObject only accept plain objects', () => {
  const storage = memoryStorage({
    initial: {
      good: '{"a":1}',
      array: '[1,2]',
      bad: 'not-json',
    },
  });
  const store = createStore({ getStorage: () => storage, notify: () => {} });
  assert.deepEqual(store.getObject('good', {}), { a: 1 });
  assert.deepEqual(store.getObject('array', { fallback: true }), { fallback: true });
  assert.deepEqual(store.getObject('bad', { fallback: true }), { fallback: true });
  assert.equal(store.setObject('next', { ok: true }), true);
  assert.deepEqual(store.getObject('next', null), { ok: true });
  assert.equal(store.setObject('reject-array', []), false);
  assert.equal(store.setObject('reject-null', null), false);
});

test('removeData deletes a key without throwing', () => {
  const storage = memoryStorage({ initial: { key: '[1]' } });
  const store = createStore({ getStorage: () => storage, notify: () => {} });
  assert.equal(store.removeData('key'), true);
  assert.equal(storage.getItem('key'), null);
});

test('newId is unique and monotonic even when the clock stands still', () => {
  const store = createStore({ getStorage: () => memoryStorage(), notify: () => {}, now: () => 1700000000000 });
  const ids = Array.from({ length: 50 }, () => store.newId());
  assert.equal(new Set(ids).size, ids.length);
  for (let i = 1; i < ids.length; i++) assert.ok(ids[i] > ids[i - 1]);

  const advanced = createStore({
    getStorage: () => memoryStorage(),
    notify: () => {},
    now: () => 1700000005000,
  });
  assert.equal(advanced.newId(), 1700000005000);
});

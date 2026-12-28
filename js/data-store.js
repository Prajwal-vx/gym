/* ============================================================
   IRONFORGE GYM — Browser-local persistence adapter
   ------------------------------------------------------------
   Single boundary for localStorage access. All reads and writes
   are defensive: unavailable storage, malformed JSON, quota
   errors, and corrupted payloads are handled here instead of
   being scattered across UI code.

   In the browser this exposes globals (STORAGE, getData, ...).
   In Node it exports createStore() so persistence can be tested
   without touching a real browser.
   ============================================================ */
(function (root) {
  'use strict';

  const STORAGE = Object.freeze({
    inquiries: 'ig_inquiries',
    trials: 'ig_trials',
    messages: 'ig_messages',
    photos: 'ig_photos',
    photoLikes: 'ig_photo_likes',
    members: 'ig_members',
    memberSession: 'ig_member_session',
    classBookings: 'ig_class_bookings',
  });

  const MAX_RECORDS = 200;
  const DEFAULT_WRITE_ERROR = 'Could not save this information. Browser storage may be full or unavailable.';

  function defaultGetStorage() {
    try {
      return root.localStorage || null;
    } catch (err) {
      return null;
    }
  }

  function createStore(options) {
    const opts = options || {};
    const resolveStorage = opts.getStorage || defaultGetStorage;
    const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
    const notify = typeof opts.notify === 'function'
      ? opts.notify
      : (message) => {
          if (typeof root.showToast === 'function') root.showToast(message);
        };

    let lastIssuedId = 0;

    function getStorage() {
      try {
        const storage = resolveStorage();
        return storage && typeof storage.getItem === 'function' ? storage : null;
      } catch (err) {
        return null;
      }
    }

    function reportWriteError(optionsForWrite, message) {
      const silent = Boolean(optionsForWrite && optionsForWrite.silent);
      if (!silent) notify(message || DEFAULT_WRITE_ERROR);
    }

    function writeValue(key, value, optionsForWrite) {
      const storage = getStorage();
      if (!storage) {
        reportWriteError(optionsForWrite);
        return false;
      }
      try {
        storage.setItem(key, JSON.stringify(value));
        return true;
      } catch (err) {
        console.error('Unable to save site data:', err);
        reportWriteError(optionsForWrite);
        return false;
      }
    }

    function getData(key) {
      const storage = getStorage();
      if (!storage) return [];
      try {
        const raw = storage.getItem(key);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      } catch (err) {
        console.error('Unable to read saved site data:', err);
        return [];
      }
    }

    function replaceData(key, items, optionsForWrite) {
      if (!Array.isArray(items)) return false;
      return writeValue(key, items, optionsForWrite);
    }

    function saveData(key, data, optionsForWrite) {
      const existing = getData(key);
      existing.unshift(data);
      if (existing.length > MAX_RECORDS) existing.length = MAX_RECORDS;
      return writeValue(key, existing, optionsForWrite);
    }

    function removeData(key) {
      const storage = getStorage();
      if (!storage) return false;
      try {
        storage.removeItem(key);
        return true;
      } catch (err) {
        console.error('Unable to remove saved site data:', err);
        return false;
      }
    }

    function getObject(key, fallback) {
      const storage = getStorage();
      if (!storage) return fallback;
      try {
        const raw = storage.getItem(key);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? parsed
          : fallback;
      } catch (err) {
        console.error('Unable to read saved site data:', err);
        return fallback;
      }
    }

    function setObject(key, value, optionsForWrite) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
      return writeValue(key, value, optionsForWrite);
    }

    // Monotonic integer ID. Preserves the numeric ID format of existing
    // records while preventing same-millisecond collisions.
    function newId() {
      const candidate = Math.floor(Number(now())) || 0;
      lastIssuedId = candidate > lastIssuedId ? candidate : lastIssuedId + 1;
      return lastIssuedId;
    }

    return {
      STORAGE,
      MAX_RECORDS,
      getData,
      saveData,
      replaceData,
      removeData,
      getObject,
      setObject,
      writeValue,
      getRawStorage: getStorage,
      newId,
    };
  }

  const defaultStore = createStore();

  const api = {
    STORAGE,
    MAX_RECORDS,
    createStore,
    getData: defaultStore.getData,
    saveData: defaultStore.saveData,
    replaceData: defaultStore.replaceData,
    removeData: defaultStore.removeData,
    getObject: defaultStore.getObject,
    setObject: defaultStore.setObject,
    writeValue: defaultStore.writeValue,
    getRawStorage: defaultStore.getRawStorage,
    newId: defaultStore.newId,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    for (const key of Object.keys(api)) root[key] = api[key];
    root.SiteStore = defaultStore;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);

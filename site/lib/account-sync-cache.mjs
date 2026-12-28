// Large merge bases live in IndexedDB, outside localStorage's small synchronous quota.
// Saved music files are never included; callers supply only validated saved-data values.
import { hasUnfinishedMoves, parkMissingRows } from './account-sync.mjs';
const BASE_KEY = 'yinyang-account-sync-base-v1';
// Tabs from before update287 open this database at version 1. They do that under the Sync lock, before they compare, send or
// replace anything, and the browser refuses them while the version is higher. This code opens whatever version there is.
const DATABASE = 'yinyang-private-sync', HELD = 2;
function database(version, base) { return new Promise((resolve, reject) => { const request = indexedDB.open(DATABASE, version); request.onupgradeneeded = () => { if (request.result.objectStoreNames.contains('bases'))
    return; const store = request.result.createObjectStore('bases'); if (base)
    request.result.based = store.put(base, 'current'); }; request.onsuccess = () => resolve(request.result); request.onerror = () => reject(Error('Browser sync storage is unavailable. Saved listening data is unchanged.')); }); }
async function operation(mode, work) { const db = await database(); try {
    return await new Promise((resolve, reject) => { const transaction = db.transaction('bases', mode), request = work(transaction.objectStore('bases')); let result; request.onsuccess = () => result = request.result; transaction.oncomplete = () => resolve(result); transaction.onerror = transaction.onabort = () => reject(Error('Browser sync storage could not be saved. Existing results are unchanged.')); });
}
finally {
    db.close();
} }
export async function readSyncBase(storage) { const legacy = storage.getItem(BASE_KEY); if (typeof indexedDB === 'undefined')
    return legacy ? JSON.parse(legacy) : null; const saved = await operation('readonly', store => store.get('current')); return saved ?? (legacy ? JSON.parse(legacy) : null); }
export async function writeSyncBase(storage, value) { if (typeof indexedDB === 'undefined') {
    storage.setItem(BASE_KEY, JSON.stringify(value));
    return;
} await operation('readwrite', store => store.put(value, 'current')); storage.removeItem(BASE_KEY); }
export async function clearSyncBase(storage) { if (typeof indexedDB !== 'undefined')
    await operation('readwrite', store => store.delete('current')); storage.removeItem(BASE_KEY);
    // The state is gone, so the results have to follow. A release that fails here is done by a later check.
    await releaseOlderTabs(storage).catch(() => { }); }
export async function olderTabsHeld() { if (typeof indexedDB === 'undefined')
    return false; const db = await database(), held = db.version >= HELD; db.close(); return held; }
/**
 * Stop Sync in tabs from before update287 until `releaseOlderTabs`. They cannot be updated, and clearing the pause is a button
 * there, so a pause does not hold them. Call it under the Sync lock before saved results move between their lists: it also holds
 * if this tab closes. Returns false if they were stopped already.
 */
export async function holdOlderTabs() { if (typeof indexedDB === 'undefined')
    return true; const free = !await olderTabsHeld(); if (free)
    (await database(HELD)).close(); return free; }
/** Under the Sync lock, once every result is in one place and the saved state belongs to the current account copy. */
export async function releaseOlderTabs(storage) { if (!await olderTabsHeld())
    return; const base = await operation('readonly', store => store.get('current'));
    // A version cannot go down, so the database is made again. If the browser closes before that is done, both versions of the
    // site read the saved state from its older place in localStorage. Without room for it there, older tabs stay stopped.
    // The new database has the saved state from its first moment. A page that reads without the lock can make it first, though,
    // and then it is empty: the copy goes only after the state is in.
    if (base)
        try {
            storage.setItem(BASE_KEY, JSON.stringify(base));
        }
        catch {
            return;
        }
    indexedDB.deleteDatabase(DATABASE); const db = await database(1, base); db.close(); return db.based ? storage.removeItem(BASE_KEY) : returnSyncBase(storage, base); }
/** Under the Sync lock: a copy left by a release that did not finish goes back, so that it takes no room from saved results. */
export async function returnSyncBase(storage, base) { if (base && storage.getItem(BASE_KEY) !== null)
    await writeSyncBase(storage, base); }
/**
 * `parkMissingRows` under the Sync lock. Moving a result takes several writes, and a tab from before update287 would sync whatever
 * it finds between two of them, so such tabs are stopped first. After setting `missing` results aside they stay stopped, because
 * the saved Sync state is still the one from before the deletion: with it they would replace unsynced work. The check that syncs
 * the rest releases them. If this browser has no space or closes, they stay stopped too, until the current site has finished.
 */
export async function moveMissingRows(storage, missing = new Set()) { if (!missing.size && !hasUnfinishedMoves(storage))
    return false; const free = await holdOlderTabs(), changed = parkMissingRows(storage, missing); if (free && !missing.size)
    await releaseOlderTabs(storage); return changed; }
/** The same for code that does not hold the Sync lock. */
export const moveMissingRowsLocked = async (storage, missing = new Set()) => missing.size > 0 || hasUnfinishedMoves(storage)
    ? navigator.locks.request('yinyang-account-auto-sync', () => moveMissingRows(storage, missing)) : false;

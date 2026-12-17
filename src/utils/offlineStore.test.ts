import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEmptyStoreState,
  clearAllLocalStoreData,
  loadLocalState,
  savePartiesLocal,
} from './offlineStore';
import { SEED_PARTIES } from '../data/seedData';

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  (globalThis as unknown as { window?: { localStorage: Storage } }).window = {
    localStorage: mockStorage as unknown as Storage,
  };
  return store;
}

test('buildEmptyStoreState returns empty operational collections while preserving units, team, and default billing company', () => {
  const empty = buildEmptyStoreState();
  assert.equal(empty.selectedUnitId, 'all');
  assert.equal(empty.parties.length, 0);
  assert.equal(empty.entries.length, 0);
  assert.equal(empty.bills.length, 0);
  assert.equal(empty.expenditures.length, 0);
  assert.equal(empty.machines.length, 0);
  assert.equal(empty.qualityChecks.length, 0);
  assert.equal(empty.staffMembers.length, 0);
  assert.equal(empty.attendanceRecords.length, 0);
  assert.equal(empty.salaryPayments.length, 0);
  assert.equal(empty.electricAppliances.length, 0);
  assert.equal(empty.electricityBills.length, 0);
  assert.equal(empty.factoryLayouts.length, 0);
  assert.equal(empty.syncQueue.length, 0);

  assert.ok(empty.units.length >= 1, 'Manufacturing units should be preserved');
  assert.ok(empty.team.length >= 1, 'Team roles should be preserved');
  assert.equal(empty.billedByParties.length, 1);
  assert.equal(empty.billedByParties[0].isDefault, true);
});

test('loadLocalState wipes legacy pre-seeded store data on first load and persists subsequent fresh data until cleared', () => {
  const backingStore = installMockLocalStorage();
  backingStore.set('sutradhar_parties_v1', JSON.stringify(SEED_PARTIES));
  backingStore.set('sutradhar_entries_v1', JSON.stringify([{ id: 'legacy-entry-1' }]));

  // First load sees storeClearedV1 !== '1' and resets all operational collections
  const firstLoad = loadLocalState();
  assert.equal(firstLoad.parties.length, 0);
  assert.equal(firstLoad.entries.length, 0);
  assert.equal(backingStore.get('sutradhar_store_cleared_v1'), '1');

  // Fresh data added afterwards persists normally across reloads
  const freshParty = { ...SEED_PARTIES[0], id: 'fresh-party-1', name: 'Fresh Real Client' };
  savePartiesLocal([freshParty]);
  const secondLoad = loadLocalState();
  assert.equal(secondLoad.parties.length, 1);
  assert.equal(secondLoad.parties[0].name, 'Fresh Real Client');

  // Explicit Clear All Store Data wipes newly saved data cleanly
  const cleared = clearAllLocalStoreData(secondLoad.units, secondLoad.team);
  assert.equal(cleared.parties.length, 0);
  const thirdLoad = loadLocalState();
  assert.equal(thirdLoad.parties.length, 0);
  assert.equal(thirdLoad.entries.length, 0);
});

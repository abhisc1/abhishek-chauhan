import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFullDocumentPayload,
  getRequiredParentRef,
  isPermanentFirestoreSyncError,
  isPlaceholderLocalUid,
  sanitizeFirestorePayload,
  type SyncStoreSnapshot,
} from './firestoreSync';
import { SEED_PARTIES, SEED_UNITS } from '../data/seedData';

const EMPTY_SNAPSHOT: SyncStoreSnapshot = {
  units: SEED_UNITS,
  parties: [SEED_PARTIES[0]],
  billedByParties: [],
  entries: [],
  bills: [],
  expenditures: [],
  machines: [],
  staffMembers: [],
  attendanceRecords: [],
  salaryPayments: [],
  electricAppliances: [],
  electricityBills: [],
  factoryLayouts: [],
};

test('sanitizeFirestorePayload strips client-only fields (id, syncState, createdAtMs, updatedAtMs) and normalizes local actor UIDs', () => {
  const uid = 'NqD9gKpBdcZvBHgcj0Ftxe5ellx1';
  const rawBill = {
    id: 'bill-123',
    billNo: 'NT/2026-12/001',
    partyId: 'party-1',
    createdBy: 'local-admin',
    approvedBy: 'role-admin',
    syncState: 'queued',
    createdAtMs: 1700000000000,
    updatedAtMs: 1700000000000,
    notes: undefined,
  };

  const created = sanitizeFirestorePayload(rawBill, uid, 'create');
  assert.equal('id' in created, false);
  assert.equal('syncState' in created, false);
  assert.equal('createdAtMs' in created, false);
  assert.equal('updatedAtMs' in created, false);
  assert.equal('notes' in created, false);
  assert.equal(created.createdBy, uid);
  assert.equal(created.approvedBy, uid);

  const updated = sanitizeFirestorePayload(
    { ...rawBill, createdAt: 'should-strip', updatedBy: 'local-operator' },
    uid,
    'update'
  );
  assert.equal('createdBy' in updated, false);
  assert.equal('createdAt' in updated, false);
  assert.equal(updated.updatedBy, uid);
});

test('isPlaceholderLocalUid identifies offline/local placeholders while keeping real Firebase UIDs', () => {
  assert.equal(isPlaceholderLocalUid('local-user'), true);
  assert.equal(isPlaceholderLocalUid('local-admin'), true);
  assert.equal(isPlaceholderLocalUid('role-operator'), true);
  assert.equal(isPlaceholderLocalUid('admin-abhishek'), true);
  assert.equal(isPlaceholderLocalUid(''), true);
  assert.equal(isPlaceholderLocalUid('NqD9gKpBdcZvBHgcj0Ftxe5ellx1'), false);
});

test('getRequiredParentRef identifies partyId for entries/bills and staffId for attendance/salary', () => {
  assert.deepEqual(getRequiredParentRef('entries', { partyId: 'party-1' }), {
    collection: 'parties',
    docId: 'party-1',
  });
  assert.deepEqual(getRequiredParentRef('bills', { partyId: 'party-2' }), {
    collection: 'parties',
    docId: 'party-2',
  });
  assert.deepEqual(getRequiredParentRef('attendanceRecords', { staffId: 'staff-1' }), {
    collection: 'staffMembers',
    docId: 'staff-1',
  });
  assert.deepEqual(getRequiredParentRef('salaryPayments', { staffId: 'staff-2' }), {
    collection: 'staffMembers',
    docId: 'staff-2',
  });
  assert.equal(getRequiredParentRef('machines', { code: 'TFO-01' }), null);
});

test('buildFullDocumentPayload builds valid create payload for local-only units and parties', () => {
  const uid = 'NqD9gKpBdcZvBHgcj0Ftxe5ellx1';
  const unitPayload = buildFullDocumentPayload('units', SEED_UNITS[0].id, EMPTY_SNAPSHOT, uid);
  assert.ok(unitPayload);
  assert.equal(unitPayload.code, SEED_UNITS[0].code);
  assert.equal(unitPayload.createdBy, uid);
  assert.equal('id' in unitPayload, false);
  assert.equal('syncState' in unitPayload, false);

  const partyPayload = buildFullDocumentPayload('parties', SEED_PARTIES[0].id, EMPTY_SNAPSHOT, uid);
  assert.ok(partyPayload);
  assert.equal(partyPayload.name, SEED_PARTIES[0].name);
  assert.equal(partyPayload.createdBy, uid);
});

test('isPermanentFirestoreSyncError distinguishes permission-denied from transient offline errors', () => {
  assert.equal(
    isPermanentFirestoreSyncError(new Error('Missing or insufficient permissions.')),
    true
  );
  assert.equal(isPermanentFirestoreSyncError({ code: 'permission-denied', message: 'Denied' }), true);
  assert.equal(isPermanentFirestoreSyncError({ code: 'unavailable', message: 'Offline' }), false);
  assert.equal(isPermanentFirestoreSyncError(new Error('Network request failed')), false);
});

test('buildFullDocumentPayload ensures approved machines satisfy Admin create rules', () => {
  const uid = 'NqD9gKpBdcZvBHgcj0Ftxe5ellx1';
  const snapshot: SyncStoreSnapshot = {
    ...EMPTY_SNAPSHOT,
    machines: [
      {
        id: 'mach-local-1',
        unitId: 'unit-1',
        code: 'TFO-01',
        name: 'TFO Machine 01',
        machineType: 'tfo',
        spindleCount: 160,
        spindleConfirmed: true,
        kgPerSpindlePerDay: 0.4,
        estimatedDailyKg: 64,
        efficiencyPct: 85,
        workingHoursPerDay: 24,
        runStatus: 'running',
        approvalStatus: 'approved',
        createdBy: 'local-admin',
        createdByName: 'Admin',
        createdAtMs: 1,
        updatedAtMs: 1,
      },
    ],
  };

  const payload = buildFullDocumentPayload('machines', 'mach-local-1', snapshot, uid);
  assert.ok(payload);
  assert.equal(payload.createdBy, uid);
  assert.equal(payload.isVetoEntry, true);
  assert.equal(payload.approvedBy, uid);
  assert.equal('id' in payload, false);
});

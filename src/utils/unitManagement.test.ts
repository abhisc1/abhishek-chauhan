import test from 'node:test';
import assert from 'node:assert/strict';
import type { MillUnit } from '../types/textile';
import {
  ALL_UNITS_ID,
  buildUnitSummaries,
  checkUnitCanBeDeactivated,
  checkUnitCanBeDeleted,
  DEFAULT_UNIT_ID,
  filterByUnit,
  formatUnitCode,
  generateNextUnitCode,
  resolveEffectiveWriteUnitId,
  resolveRecordUnitId,
  validateUnitDraft,
} from './unitManagement';
import {
  SEED_BILLS,
  SEED_ENTRIES,
  SEED_EXPENDITURES,
  SEED_MACHINES,
  SEED_QUALITY_CHECKS,
  SEED_STAFF_MEMBERS,
  SEED_UNITS,
} from '../data/seedData';

const SAMPLE_UNITS: MillUnit[] = [
  {
    id: 'unit-1',
    code: 'UNIT-1',
    name: 'Unit 1 — Main Plant',
    location: 'Pandesara GIDC, Surat',
    active: true,
    createdBy: 'admin',
    createdAtMs: 1,
    updatedAtMs: 1,
  },
  {
    id: 'unit-2',
    code: 'UNIT-2',
    name: 'Unit 2 — TFO Division',
    location: 'Sachin GIDC, Surat',
    active: true,
    createdBy: 'admin',
    createdAtMs: 2,
    updatedAtMs: 2,
  },
];

test('filterByUnit isolates records by unitId and defaults legacy untagged records to unit-1', () => {
  const items = [
    { id: 'a', unitId: 'unit-1' },
    { id: 'b', unitId: 'unit-2' },
    { id: 'legacy' }, // no unitId
  ];

  assert.equal(resolveRecordUnitId(undefined), DEFAULT_UNIT_ID);
  assert.equal(filterByUnit(items, ALL_UNITS_ID).length, 3);
  assert.deepEqual(
    filterByUnit(items, 'unit-1').map((i) => i.id),
    ['a', 'legacy']
  );
  assert.deepEqual(
    filterByUnit(items, 'unit-2').map((i) => i.id),
    ['b']
  );
});

test('validateUnitDraft enforces unique code/name and formats unit codes cleanly', () => {
  assert.equal(formatUnitCode(' unit 4 / export '), 'UNIT-4-EXPORT');
  assert.equal(generateNextUnitCode(SAMPLE_UNITS), 'UNIT-3');

  const ok = validateUnitDraft({ code: 'unit-3', name: 'Unit 3 — Export Winding' }, SAMPLE_UNITS);
  assert.equal(ok.valid, true);
  assert.equal(ok.normalizedCode, 'UNIT-3');

  const dupCode = validateUnitDraft({ code: 'UNIT-2', name: 'Another Unit' }, SAMPLE_UNITS);
  assert.equal(dupCode.valid, false);

  const dupName = validateUnitDraft({ code: 'UNIT-5', name: 'unit 1 — main plant' }, SAMPLE_UNITS);
  assert.equal(dupName.valid, false);

  // Editing an existing unit allows keeping its own code and name
  const editSelf = validateUnitDraft(
    { code: 'UNIT-2', name: 'Unit 2 — TFO Division' },
    SAMPLE_UNITS,
    'unit-2'
  );
  assert.equal(editSelf.valid, true);
});

test('unit deactivation and deletion guards protect last active unit and units with linked records', () => {
  const singleActive = [SAMPLE_UNITS[0]];
  assert.equal(checkUnitCanBeDeactivated('unit-1', singleActive).allowed, false);
  assert.equal(checkUnitCanBeDeactivated('unit-1', SAMPLE_UNITS).allowed, true);

  assert.equal(checkUnitCanBeDeleted('unit-2', SAMPLE_UNITS, 5).allowed, false);
  assert.equal(checkUnitCanBeDeleted('unit-2', SAMPLE_UNITS, 0).allowed, true);
  assert.equal(checkUnitCanBeDeleted('unit-1', singleActive, 0).allowed, false);

  assert.equal(resolveEffectiveWriteUnitId(ALL_UNITS_ID, SAMPLE_UNITS), 'unit-1');
  assert.equal(resolveEffectiveWriteUnitId('unit-2', SAMPLE_UNITS), 'unit-2');
});

test('SEED_UNITS and buildUnitSummaries partition Neelam Textile mill operations across multiple units without losing totals', () => {
  assert.ok(SEED_UNITS.length >= 3, 'Expected at least 3 units under Neelam Textile');

  const summaries = buildUnitSummaries({
    units: SEED_UNITS,
    entries: SEED_ENTRIES,
    bills: SEED_BILLS,
    expenditures: SEED_EXPENDITURES,
    machines: SEED_MACHINES,
    qualityChecks: SEED_QUALITY_CHECKS,
    staffMembers: SEED_STAFF_MEMBERS,
    fromDate: '2026-12-01',
    toDate: '2026-12-08',
  });

  assert.equal(summaries.length, SEED_UNITS.length);
  for (const row of summaries) {
    assert.ok(row.entriesCount > 0, `Unit ${row.unit.code} should have seed entries`);
    assert.ok(row.machinesCount > 0, `Unit ${row.unit.code} should have seed machines`);
    assert.ok(row.staffCount > 0, `Unit ${row.unit.code} should have seed staff`);
  }

  const totalMachines = summaries.reduce((s, r) => s + r.machinesCount, 0);
  const approvedSeedMachines = SEED_MACHINES.filter((m) => m.approvalStatus === 'approved').length;
  assert.equal(totalMachines, approvedSeedMachines);

  const totalEntries = summaries.reduce((s, r) => s + r.entriesCount, 0);
  assert.equal(totalEntries, SEED_ENTRIES.length);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTwistFromGears,
  computeMachineTwistConstants,
  findBestGearCombinations,
  JC_FACTORY_GEAR_CHART,
  JC_STANDARD_SPECS,
  JC_STANDARD_TPI_CONSTANT,
  JC_STANDARD_TPM_CONSTANT,
  PR_TEX_FACTORY_GEAR_CHART,
  PR_TEX_STANDARD_SPECS,
  PR_TEX_STANDARD_TPI_CONSTANT,
  PR_TEX_STANDARD_TPM_CONSTANT,
  STANDARD_TFO_CHANGE_GEARS,
} from './tpiGearCalculator';

test('All 67 official JC Spun TFO chart rows match the printed TPM & TPI formulas exactly', () => {
  assert.equal(JC_FACTORY_GEAR_CHART.length, 67);
  const gearSet = new Set(STANDARD_TFO_CHANGE_GEARS);

  for (let i = 0; i < JC_FACTORY_GEAR_CHART.length; i += 1) {
    const row = JC_FACTORY_GEAR_CHART[i];
    assert.ok(gearSet.has(row.a), `JC Row ${i + 1}: A=${row.a} invalid`);
    assert.ok(gearSet.has(row.b), `JC Row ${i + 1}: B=${row.b} invalid`);
    assert.ok(gearSet.has(row.c), `JC Row ${i + 1}: C=${row.c} invalid`);
    assert.ok(gearSet.has(row.d), `JC Row ${i + 1}: D=${row.d} invalid`);
    assert.equal(new Set([row.a, row.b, row.c, row.d]).size, 4, `JC Row ${i + 1}: gears must be distinct`);

    const calc = calculateTwistFromGears({ makeId: 'jc', a: row.a, b: row.b, c: row.c, d: row.d });
    assert.ok(
      Math.abs(calc.tpm - row.tpm) <= 1,
      `JC Row ${i + 1} (${row.a}/${row.b}/${row.c}/${row.d}): TPM expected ${row.tpm}, got ${calc.tpm}`
    );
    assert.ok(
      Math.abs(calc.tpi - row.tpi) <= 0.02,
      `JC Row ${i + 1} (${row.a}/${row.b}/${row.c}/${row.d}): TPI expected ${row.tpi}, got ${calc.tpi}`
    );
    assert.equal(calc.inFactoryChart, true);
    assert.equal(calc.hasDuplicateGears, false);
  }
});

test('All 76 official PR Tex (P.R. TEXPRO ENGINEERING D25, D280) chart rows match the TPM & TPI formulas accurately', () => {
  assert.equal(PR_TEX_FACTORY_GEAR_CHART.length, 76);
  const gearSet = new Set(STANDARD_TFO_CHANGE_GEARS);

  for (let i = 0; i < PR_TEX_FACTORY_GEAR_CHART.length; i += 1) {
    const row = PR_TEX_FACTORY_GEAR_CHART[i];
    assert.ok(gearSet.has(row.a), `PR Tex Row ${i + 1}: A=${row.a} invalid`);
    assert.ok(gearSet.has(row.b), `PR Tex Row ${i + 1}: B=${row.b} invalid`);
    assert.ok(gearSet.has(row.c), `PR Tex Row ${i + 1}: C=${row.c} invalid`);
    assert.ok(gearSet.has(row.d), `PR Tex Row ${i + 1}: D=${row.d} invalid`);
    assert.equal(new Set([row.a, row.b, row.c, row.d]).size, 4, `PR Tex Row ${i + 1}: gears must be distinct`);

    const calc = calculateTwistFromGears({ makeId: 'pr_tex', a: row.a, b: row.b, c: row.c, d: row.d });
    assert.ok(
      Math.abs(calc.tpm - row.tpm) <= 1,
      `PR Tex Row ${i + 1} (${row.a}/${row.b}/${row.c}/${row.d}): TPM expected ${row.tpm}, got ${calc.tpm}`
    );
    assert.ok(
      Math.abs(calc.tpi - row.tpi) <= 0.02,
      `PR Tex Row ${i + 1} (${row.a}/${row.b}/${row.c}/${row.d}): TPI expected ${row.tpi}, got ${calc.tpi}`
    );
    assert.equal(calc.inFactoryChart, true);
    assert.equal(calc.hasDuplicateGears, false);
  }
});

test('TPI calculator respects A<->C and B<->D interchangeability and flags duplicate gears on both JC and PR Tex', () => {
  const jcBase = calculateTwistFromGears({ makeId: 'jc', a: 66, b: 32, c: 40, d: 74 });
  const jcSwap = calculateTwistFromGears({ makeId: 'jc', a: 40, b: 74, c: 66, d: 32 });
  assert.equal(jcBase.tpm, 874);
  assert.equal(jcBase.tpi, 22.19);
  assert.equal(jcSwap.tpi, 22.19);
  assert.equal(jcSwap.inFactoryChart, true);

  const prBase = calculateTwistFromGears({ makeId: 'pr_tex', a: 72, b: 32, c: 34, d: 70 });
  const prSwap = calculateTwistFromGears({ makeId: 'pr_tex', a: 34, b: 70, c: 72, d: 32 });
  assert.equal(prBase.tpm, 871);
  assert.equal(prBase.tpi, 22.12);
  assert.equal(prSwap.tpi, 22.12);
  assert.equal(prSwap.inFactoryChart, true);

  const dup = calculateTwistFromGears({ makeId: 'pr_tex', a: 66, b: 66, c: 40, d: 74 });
  assert.equal(dup.hasDuplicateGears, true);
  assert.deepEqual(dup.duplicateGears, [66]);
});

test('Auto Gear Finder locates exact chart matches and closer intermediate combinations for both JC and PR Tex', () => {
  // JC exact TPI hit
  const jcHit = findBestGearCombinations({ makeId: 'jc', targetValue: 22.19, mode: 'tpi', source: 'all_gears', limit: 5 });
  assert.equal(jcHit[0].a, 66);
  assert.equal(jcHit[0].b, 32);
  assert.equal(jcHit[0].c, 40);
  assert.equal(jcHit[0].d, 74);
  assert.equal(jcHit[0].tpm, 874);
  assert.equal(jcHit[0].inFactoryChart, true);

  // PR Tex exact TPI hit (24.99 TPI -> 984 TPM -> A=32, B=72, C=74, D=34)
  const prHit = findBestGearCombinations({ makeId: 'pr_tex', targetValue: 24.99, mode: 'tpi', source: 'all_gears', limit: 5 });
  assert.equal(prHit[0].a, 32);
  assert.equal(prHit[0].b, 72);
  assert.equal(prHit[0].c, 74);
  assert.equal(prHit[0].d, 34);
  assert.equal(prHit[0].tpm, 984);
  assert.equal(prHit[0].inFactoryChart, true);

  // PR Tex exact TPM hit (1001 TPM -> 25.43 TPI -> A=66, B=56, C=50, D=62)
  const prTpmHit = findBestGearCombinations({ makeId: 'pr_tex', targetValue: 1001, mode: 'tpm', source: 'chart', limit: 3 });
  assert.equal(prTpmHit[0].a, 66);
  assert.equal(prTpmHit[0].b, 56);
  assert.equal(prTpmHit[0].c, 50);
  assert.equal(prTpmHit[0].d, 62);
  assert.equal(prTpmHit[0].tpi, 25.43);

  // Respects availableGears subset when a gear is unavailable on the mill floor
  const without74 = findBestGearCombinations({
    makeId: 'pr_tex',
    targetValue: 22.12,
    mode: 'tpi',
    source: 'all_gears',
    availableGears: STANDARD_TFO_CHANGE_GEARS.filter((g) => g !== 70),
    limit: 5,
  });
  for (const m of without74) {
    assert.ok(![m.a, m.b, m.c, m.d].includes(70));
  }
});

test('computeMachineTwistConstants handles standard and custom pulley/wharve settings for JC and PR Tex', () => {
  const jcStd = computeMachineTwistConstants('jc', JC_STANDARD_SPECS);
  assert.equal(jcStd.tpmConstant, JC_STANDARD_TPM_CONSTANT);
  assert.equal(jcStd.tpiConstant, JC_STANDARD_TPI_CONSTANT);
  assert.equal(jcStd.isStandard, true);

  const prStd = computeMachineTwistConstants('pr_tex', PR_TEX_STANDARD_SPECS);
  assert.equal(prStd.tpmConstant, PR_TEX_STANDARD_TPM_CONSTANT);
  assert.equal(prStd.tpiConstant, PR_TEX_STANDARD_TPI_CONSTANT);
  assert.equal(prStd.isStandard, true);

  const prCustom = computeMachineTwistConstants('pr_tex', { reductionPulleyDiaMm: 310, wharveDiaMm: 25 });
  assert.equal(prCustom.isStandard, false);
  assert.ok(prCustom.tpmConstant > prStd.tpmConstant);
});

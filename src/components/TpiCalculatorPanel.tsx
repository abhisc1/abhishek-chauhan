import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileImage,
  RotateCcw,
  Search,
  Settings2,
  X,
} from 'lucide-react';
import type { Language } from '../types/textile';
import {
  calculateTwistFromGears,
  computeMachineTwistConstants,
  findBestGearCombinations,
  getCanonicalGearKey,
  MACHINE_MAKE_ORDER,
  MACHINE_MAKE_PROFILES,
  type MachineTwistSpecs,
  type TpiMachineMakeId,
} from '../utils/tpiGearCalculator';

interface TpiCalculatorPanelProps {
  lang: Language;
}

export const TpiCalculatorPanel: React.FC<TpiCalculatorPanelProps> = ({ lang }) => {
  const [makeId, setMakeId] = useState<TpiMachineMakeId>('jc');
  const profile = MACHINE_MAKE_PROFILES[makeId];

  // Auto Gear Finder state
  const [calcMode, setCalcMode] = useState<'tpi' | 'tpm'>('tpi');
  const [targetInput, setTargetInput] = useState<string>('22.19');
  const [searchSource, setSearchSource] = useState<'all_gears' | 'chart'>('all_gears');
  const [disabledGears, setDisabledGears] = useState<number[]>([]);

  // Forward Gear-to-TPI state
  const [gearA, setGearA] = useState<number>(66);
  const [gearB, setGearB] = useState<number>(32);
  const [gearC, setGearC] = useState<number>(40);
  const [gearD, setGearD] = useState<number>(74);

  // Machine reference data & optional pulley/wharve custom override
  const [showSpecsPanel, setShowSpecsPanel] = useState<boolean>(false);
  const [customPulleyDia, setCustomPulleyDia] = useState<string>(String(profile.standardSpecs.reductionPulleyDiaMm));
  const [customWharveDia, setCustomWharveDia] = useState<string>(String(profile.standardSpecs.wharveDiaMm));
  const [customDrumDia, setCustomDrumDia] = useState<string>(String(profile.standardSpecs.drumDiaMm ?? 90));

  // Reference chart search & original chart photo modal
  const [chartSearch, setChartSearch] = useState<string>('');
  const [showChartPhotos, setShowChartPhotos] = useState<boolean>(false);

  const handleSelectMake = (nextMake: TpiMachineMakeId) => {
    setMakeId(nextMake);
    const nextProfile = MACHINE_MAKE_PROFILES[nextMake];
    setCustomPulleyDia(String(nextProfile.standardSpecs.reductionPulleyDiaMm));
    setCustomWharveDia(String(nextProfile.standardSpecs.wharveDiaMm));
    setCustomDrumDia(String(nextProfile.standardSpecs.drumDiaMm ?? 90));
    setChartSearch('');
    if (nextMake === 'jc') {
      setTargetInput(calcMode === 'tpi' ? '22.19' : '874');
      setGearA(66);
      setGearB(32);
      setGearC(40);
      setGearD(74);
    } else {
      setTargetInput(calcMode === 'tpi' ? '22.12' : '871');
      setGearA(72);
      setGearB(32);
      setGearC(34);
      setGearD(70);
    }
  };

  const activeSpecsOverride = useMemo<Partial<MachineTwistSpecs>>(() => {
    const pulley = Number(customPulleyDia);
    const wharve = Number(customWharveDia);
    const drum = Number(customDrumDia);
    return {
      reductionPulleyDiaMm:
        Number.isFinite(pulley) && pulley > 0 ? pulley : profile.standardSpecs.reductionPulleyDiaMm,
      wharveDiaMm:
        Number.isFinite(wharve) && wharve > 0 ? wharve : profile.standardSpecs.wharveDiaMm,
      ...(profile.supportsFullSpecFormula
        ? { drumDiaMm: Number.isFinite(drum) && drum > 0 ? drum : profile.standardSpecs.drumDiaMm }
        : {}),
    };
  }, [customDrumDia, customPulleyDia, customWharveDia, profile]);

  const constants = useMemo(
    () => computeMachineTwistConstants(makeId, activeSpecsOverride),
    [activeSpecsOverride, makeId]
  );

  const availableGears = useMemo(
    () => profile.changeGears.filter((g) => !disabledGears.includes(g)),
    [disabledGears, profile.changeGears]
  );

  const toggleGearAvailability = (tooth: number) => {
    setDisabledGears((prev) => {
      if (prev.includes(tooth)) {
        return prev.filter((g) => g !== tooth);
      }
      // Keep at least 4 gears enabled so a 4-gear set can always be formed
      if (profile.changeGears.length - prev.length <= 4) return prev;
      return [...prev, tooth];
    });
  };

  const parsedTarget = Number(targetInput);
  const matches = useMemo(() => {
    if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) return [];
    return findBestGearCombinations({
      makeId,
      targetValue: parsedTarget,
      mode: calcMode,
      source: searchSource,
      availableGears,
      specs: activeSpecsOverride,
      limit: 6,
    });
  }, [activeSpecsOverride, availableGears, calcMode, makeId, parsedTarget, searchSource]);

  const bestMatch = matches[0] ?? null;

  const forwardResult = useMemo(
    () =>
      calculateTwistFromGears({
        makeId,
        a: gearA,
        b: gearB,
        c: gearC,
        d: gearD,
        specs: activeSpecsOverride,
      }),
    [activeSpecsOverride, gearA, gearB, gearC, gearD, makeId]
  );

  const activeGearKey = getCanonicalGearKey(gearA, gearB, gearC, gearD);

  const loadGears = (a: number, b: number, c: number, d: number) => {
    setGearA(a);
    setGearB(b);
    setGearC(c);
    setGearD(d);
  };

  const resetSpecsToStandard = () => {
    setCustomPulleyDia(String(profile.standardSpecs.reductionPulleyDiaMm));
    setCustomWharveDia(String(profile.standardSpecs.wharveDiaMm));
    setCustomDrumDia(String(profile.standardSpecs.drumDiaMm ?? 90));
  };

  const filteredChartRows = useMemo(() => {
    const q = chartSearch.trim().toLowerCase();
    return profile.factoryChart.filter((row) => {
      if (!q) return true;
      return (
        String(row.tpm).includes(q) ||
        row.tpi.toFixed(2).includes(q) ||
        `${row.a} ${row.b} ${row.c} ${row.d}`.includes(q) ||
        `a=${row.a} b=${row.b} c=${row.c} d=${row.d}`.includes(q)
      );
    });
  }, [chartSearch, profile.factoryChart]);

  const presetTargets =
    calcMode === 'tpi'
      ? makeId === 'jc'
        ? ['12', '16', '20', '22.19', '28', '35.43', '45']
        : ['8', '12', '15.40', '18', '20', '22.12', '24.99']
      : makeId === 'jc'
      ? ['472', '705', '874', '1140', '1507', '2118']
      : ['312', '505', '706', '871', '984', '1001'];

  return (
    <div data-testid="tpi-calculator-panel" className="space-y-5">
      {/* Machine Make Selector & Reference Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center shrink-0">
              <Calculator className="w-5 h-5 text-indigo-700" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  {lang === 'hi' ? 'TPI गियर कैलकुलेटर (TFO ट्विस्ट चार्ट)' : 'TPI Calculator — TFO Change Gear Auto Solver'}
                </h2>
                <span
                  data-testid="tpi-active-make-badge"
                  className="px-2 py-0.5 text-[11px] font-bold rounded bg-indigo-100 text-indigo-900 border border-indigo-200"
                >
                  Make: {profile.name}
                </span>
                {!constants.isStandard && (
                  <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-amber-100 text-amber-900 border border-amber-200">
                    Custom Pulley/Wharve
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {profile.fullName} · {profile.specSummary}
              </p>
            </div>
          </div>

          {/* Machine Make Segmented Switcher */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200"
              role="group"
              aria-label="Select machine make"
            >
              {MACHINE_MAKE_ORDER.map((id) => {
                const item = MACHINE_MAKE_PROFILES[id];
                const active = makeId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`tpi-make-${id}`}
                    onClick={() => handleSelectMake(id)}
                    className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Make: {item.name} ({item.factoryChart.length})
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="toggle-machine-specs-btn"
              onClick={() => setShowSpecsPanel((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5" />
              {lang === 'hi' ? 'मशीन डेटा व पुली' : 'Specs & Formula'}
              {showSpecsPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {profile.chartImages && profile.chartImages.length > 0 && (
              <button
                type="button"
                data-testid="view-original-chart-btn"
                onClick={() => setShowChartPhotos(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 whitespace-nowrap"
              >
                <FileImage className="w-3.5 h-3.5" />
                {lang === 'hi' ? 'असली चार्ट देखें' : 'Original Chart'}
              </button>
            )}
          </div>
        </div>

        {/* Formula & Constant Summary Bar */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 text-xs">
          <div className="px-3 py-2 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-between gap-2">
            <span className="text-slate-500 font-medium">TPM Formula</span>
            <span className="font-mono font-bold text-slate-900 tabular-nums">
              ({constants.tpmConstant} × B × D) ÷ (C × A)
            </span>
          </div>
          <div className="px-3 py-2 bg-indigo-50/60 rounded-lg border border-indigo-200 flex items-center justify-between gap-2">
            <span className="text-indigo-800 font-medium">TPI Formula</span>
            <span className="font-mono font-bold text-indigo-900 tabular-nums">
              ({constants.tpiConstant} × B × D) ÷ (C × A)
            </span>
          </div>
          <div className="px-3 py-2 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-between gap-2">
            <span className="text-slate-500 font-medium">Chart Range</span>
            <span className="font-mono font-semibold text-slate-800 tabular-nums">
              {profile.factoryChart[0].tpi.toFixed(2)} – {profile.factoryChart[profile.factoryChart.length - 1].tpi.toFixed(2)} TPI
            </span>
          </div>
        </div>

        {/* Collapsible Machine Reference Data & Pulley/Wharve Calibration */}
        {showSpecsPanel && (
          <div
            data-testid="machine-specs-panel"
            className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-slate-900">
                {profile.name} Machine Reference Data &amp; Pulley Calibration
              </div>
              {!constants.isStandard && (
                <button
                  type="button"
                  onClick={resetSpecsToStandard}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset to {profile.name} Standard
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Pulley Dia (mm)
                </label>
                <input
                  type="number"
                  min={50}
                  max={600}
                  data-testid="spec-pulley-dia-input"
                  value={customPulleyDia}
                  onChange={(e) => setCustomPulleyDia(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 bg-white rounded-md font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Wharve Dia (mm)
                </label>
                <input
                  type="number"
                  min={10}
                  max={100}
                  data-testid="spec-wharve-dia-input"
                  value={customWharveDia}
                  onChange={(e) => setCustomWharveDia(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 bg-white rounded-md font-mono tabular-nums"
                />
              </div>
              {profile.supportsFullSpecFormula && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Drum Dia (mm)
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={300}
                    data-testid="spec-drum-dia-input"
                    value={customDrumDia}
                    onChange={(e) => setCustomDrumDia(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 bg-white rounded-md font-mono tabular-nums"
                  />
                </div>
              )}
              <div className="px-3 py-1.5 bg-white border border-slate-200 rounded-md flex flex-col justify-center">
                <span className="text-[10px] text-slate-500">Active Twist Constants</span>
                <span className="font-mono font-bold text-indigo-800 tabular-nums">
                  {constants.tpmConstant} TPM / {constants.tpiConstant} TPI
                </span>
              </div>
            </div>

            {profile.supportsFullSpecFormula && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-slate-200 text-[11px] text-slate-600">
                <div>Motor RPM: <strong className="font-mono text-slate-900">1440</strong></div>
                <div>Worm: <strong className="font-mono text-slate-900">3 Start</strong></div>
                <div>Worm Wheel: <strong className="font-mono text-slate-900">24 Teeth</strong></div>
                <div>S &amp; Z Gear: <strong className="font-mono text-slate-900">36 Teeth</strong></div>
                <div>Drum Boss Gear: <strong className="font-mono text-slate-900">50 Teeth</strong></div>
              </div>
            )}

            <ul className="text-[11px] text-slate-600 space-y-0.5 pt-1 list-disc list-inside">
              {profile.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Main Two-Column Calculator Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* LEFT (7 cols): Auto Gear Finder — Target TPI / TPM -> Gears A, B, C, D */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'hi' ? '1. ऑटो गियर खोजक (Target TPI / TPM → A, B, C, D)' : '1. Auto Gear Finder (Target TPI / TPM → Gears A, B, C, D)'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {lang === 'hi'
                  ? 'वांछित TPI या TPM दर्ज करें — निकटतम गियर सेट अपने आप मिल जाएगा।'
                  : 'Enter your required TPI or TPM to instantly find the best 4-gear set (A, B, C, D).'}
              </p>
            </div>

            {/* Target Unit Mode */}
            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                data-testid="tpi-mode-tpi"
                onClick={() => {
                  if (calcMode !== 'tpi') {
                    setCalcMode('tpi');
                    const num = Number(targetInput);
                    if (Number.isFinite(num) && num > 0) {
                      setTargetInput((num / 39.37).toFixed(2));
                    }
                  }
                }}
                className={`px-3 py-1 text-xs font-bold rounded-md ${
                  calcMode === 'tpi' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                Target TPI
              </button>
              <button
                type="button"
                data-testid="tpi-mode-tpm"
                onClick={() => {
                  if (calcMode !== 'tpm') {
                    setCalcMode('tpm');
                    const num = Number(targetInput);
                    if (Number.isFinite(num) && num > 0) {
                      setTargetInput(String(Math.round(num * 39.37)));
                    }
                  }
                }}
                className={`px-3 py-1 text-xs font-bold rounded-md ${
                  calcMode === 'tpm' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                Target TPM
              </button>
            </div>
          </div>

          {/* Input + Scope Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-5">
              <label
                htmlFor="tpi-target-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {calcMode === 'tpi'
                  ? lang === 'hi'
                    ? 'वांछित TPI (Twists Per Inch)'
                    : 'Required TPI (Twists Per Inch)'
                  : lang === 'hi'
                  ? 'वांछित TPM (Twists Per Meter)'
                  : 'Required TPM (Twists Per Meter)'}
              </label>
              <input
                id="tpi-target-input"
                data-testid="tpi-target-input"
                type="number"
                step={calcMode === 'tpi' ? '0.01' : '1'}
                min={1}
                max={5000}
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                placeholder={calcMode === 'tpi' ? 'e.g. 22.00' : 'e.g. 875'}
                className="w-full px-3.5 py-2.5 text-base font-bold font-mono tabular-nums text-indigo-950 border border-indigo-300 bg-indigo-50/30 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="sm:col-span-7">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'गियर खोज दायरा' : 'Gear Search Scope'}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="scope-all-gears"
                  onClick={() => setSearchSource('all_gears')}
                  className={`px-3 py-2.5 text-xs font-semibold rounded-lg border text-center ${
                    searchSource === 'all_gears'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  All Change Gears (Auto)
                </button>
                <button
                  type="button"
                  data-testid="scope-chart-only"
                  onClick={() => setSearchSource('chart')}
                  className={`px-3 py-2.5 text-xs font-semibold rounded-lg border text-center ${
                    searchSource === 'chart'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {profile.name} Chart Only ({profile.factoryChart.length})
                </button>
              </div>
            </div>
          </div>

          {/* Quick Preset Targets */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-500 font-medium mr-1">Quick {calcMode.toUpperCase()}:</span>
            {presetTargets.map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setTargetInput(val)}
                className={`px-2 py-0.5 rounded border font-mono tabular-nums ${
                  targetInput === val
                    ? 'bg-indigo-600 text-white border-indigo-600 font-semibold'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {val}
              </button>
            ))}
          </div>

          {/* Available Change Gears Toggle Strip */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-slate-700">
                {lang === 'hi' ? 'उपलब्ध चेंज गियर (बंद करने हेतु क्लिक करें):' : 'Available Change Gears (click to exclude busy/missing gear):'}
              </span>
              {disabledGears.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDisabledGears([])}
                  className="text-blue-600 hover:text-blue-800 font-semibold"
                >
                  Enable All ({profile.changeGears.length})
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {profile.changeGears.map((tooth) => {
                const enabled = !disabledGears.includes(tooth);
                return (
                  <button
                    key={tooth}
                    type="button"
                    data-testid={`gear-chip-${tooth}`}
                    onClick={() => toggleGearAvailability(tooth)}
                    className={`px-2.5 py-1 text-xs font-mono tabular-nums font-bold rounded-md border transition-colors ${
                      enabled
                        ? 'bg-white text-slate-900 border-slate-300 hover:border-indigo-400'
                        : 'bg-slate-200/70 text-slate-400 border-slate-200 line-through'
                    }`}
                  >
                    {tooth}T
                  </button>
                );
              })}
            </div>
          </div>

          {/* Best Match Hero Card */}
          {bestMatch ? (
            <div
              data-testid="tpi-best-match"
              className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="text-xs font-bold text-emerald-950">
                    Best Recommended Gear Set ({profile.name})
                  </span>
                  {bestMatch.inFactoryChart && (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-100 text-emerald-900 border border-emerald-300">
                      Official {profile.name} Chart
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  data-testid="load-best-match-btn"
                  onClick={() => loadGears(bestMatch.a, bestMatch.b, bestMatch.c, bestMatch.d)}
                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
                >
                  Load into Calculator
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {[
                  { label: 'Gear A', val: bestMatch.a, role: 'Denom' },
                  { label: 'Gear B', val: bestMatch.b, role: 'Numer' },
                  { label: 'Gear C', val: bestMatch.c, role: 'Denom' },
                  { label: 'Gear D', val: bestMatch.d, role: 'Numer' },
                ].map((g) => (
                  <div
                    key={g.label}
                    className="bg-white border border-emerald-200 rounded-lg px-2.5 py-2 text-center"
                  >
                    <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                      {g.label}
                    </div>
                    <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                      {g.val}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1 border-t border-emerald-200/80 font-mono tabular-nums">
                <div>
                  <span className="text-slate-600 font-sans">Actual Output:</span>{' '}
                  <strong className="text-indigo-900 text-sm">{bestMatch.tpi.toFixed(2)} TPI</strong>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <strong className="text-slate-900">{bestMatch.tpm} TPM</strong>
                </div>
                <div className="text-emerald-800 font-semibold">
                  Diff: {bestMatch.diffTpi >= 0 ? `+${bestMatch.diffTpi.toFixed(2)}` : bestMatch.diffTpi.toFixed(2)} TPI ({bestMatch.errorPct.toFixed(2)}%)
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-lg border border-dashed border-slate-300 text-center text-xs text-slate-500">
              Enter a valid positive {calcMode.toUpperCase()} value to calculate change gears.
            </div>
          )}

          {/* Top Closest Matches Table */}
          {matches.length > 0 && (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table data-testid="tpi-matches-table" className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-2.5 py-2 text-center font-semibold">A</th>
                    <th className="px-2.5 py-2 text-center font-semibold">B</th>
                    <th className="px-2.5 py-2 text-center font-semibold">C</th>
                    <th className="px-2.5 py-2 text-center font-semibold">D</th>
                    <th className="px-2.5 py-2 text-right font-semibold">TPM</th>
                    <th className="px-2.5 py-2 text-right font-semibold">TPI</th>
                    <th className="px-2.5 py-2 text-right font-semibold">Diff</th>
                    <th className="px-2.5 py-2 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {matches.map((m, idx) => (
                    <tr
                      key={`${m.a}-${m.b}-${m.c}-${m.d}-${idx}`}
                      className={`hover:bg-slate-50 ${idx === 0 ? 'bg-emerald-50/30 font-semibold' : ''}`}
                    >
                      <td className="px-2.5 py-2 text-center text-slate-900">{m.a}</td>
                      <td className="px-2.5 py-2 text-center text-slate-900">{m.b}</td>
                      <td className="px-2.5 py-2 text-center text-slate-900">{m.c}</td>
                      <td className="px-2.5 py-2 text-center text-slate-900">{m.d}</td>
                      <td className="px-2.5 py-2 text-right text-slate-700">{m.tpm}</td>
                      <td className="px-2.5 py-2 text-right font-bold text-indigo-800">
                        {m.tpi.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-2 text-right text-[11px] text-slate-600">
                        {m.diffTpi >= 0 ? `+${m.diffTpi.toFixed(2)}` : m.diffTpi.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-2 text-right font-sans">
                        <div className="inline-flex items-center gap-1.5">
                          {m.inFactoryChart && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-700 border border-slate-200">
                              Chart
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => loadGears(m.a, m.b, m.c, m.d)}
                            className="text-[11px] font-semibold text-blue-600 hover:text-blue-800"
                          >
                            Use
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* RIGHT (5 cols): Forward Gear-to-TPI Calculator */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {lang === 'hi' ? '2. गियर से TPI / TPM कैलकुलेटर (A, B, C, D → TPI)' : '2. Gear-to-TPI Calculator (Select A, B, C, D → TPI)'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'hi'
                ? 'मशीन पर लगे गियर चुनें और तुरंत सटीक TPI व TPM जानें।'
                : 'Select the 4 change gears fitted on your machine to compute exact TPI & TPM.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {[
              { id: 'a', label: 'Gear A (Denom)', value: gearA, setter: setGearA },
              { id: 'b', label: 'Gear B (Numer)', value: gearB, setter: setGearB },
              { id: 'c', label: 'Gear C (Denom)', value: gearC, setter: setGearC },
              { id: 'd', label: 'Gear D (Numer)', value: gearD, setter: setGearD },
            ].map((field) => (
              <div key={field.id}>
                <label
                  htmlFor={`gear-select-${field.id}`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {field.label}
                </label>
                <select
                  id={`gear-select-${field.id}`}
                  data-testid={`gear-select-${field.id}`}
                  value={field.value}
                  onChange={(e) => field.setter(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-bold font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {profile.changeGears.map((tooth) => (
                    <option key={tooth} value={tooth}>
                      {tooth} Teeth
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {/* Interchange Helpers (Notes #2 & #3) */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setGearA(gearC);
                setGearC(gearA);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Swap A ↔ C
            </button>
            <button
              type="button"
              onClick={() => {
                setGearB(gearD);
                setGearD(gearB);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Swap B ↔ D
            </button>
          </div>

          {forwardResult.hasDuplicateGears && (
            <div
              data-testid="duplicate-gear-warning"
              className="flex items-start gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900"
            >
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Duplicate gear selected ({forwardResult.duplicateGears.map((g) => `${g}T`).join(', ')}). A standard 10-gear set has one gear of each tooth size unless spare gears are available.
              </span>
            </div>
          )}

          {/* Output KPI Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200">
              <div className="text-[11px] font-semibold text-indigo-800 uppercase tracking-wide">
                Calculated TPI
              </div>
              <div
                data-testid="gear-calc-tpi"
                className="text-3xl font-bold font-mono tabular-nums text-indigo-950 mt-1"
              >
                {forwardResult.tpi.toFixed(2)}
              </div>
              <div className="text-[11px] text-indigo-700 mt-1">Twists Per Inch</div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide">
                Calculated TPM
              </div>
              <div
                data-testid="gear-calc-tpm"
                className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1"
              >
                {forwardResult.tpm}
              </div>
              <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                Exact: {forwardResult.tpmExact.toFixed(2)} / m
              </div>
            </div>
          </div>

          {/* Live Substituted Formula */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700">Live Calculation</span>
              {forwardResult.inFactoryChart ? (
                <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-100 text-emerald-900 border border-emerald-200">
                  Matches {profile.name} Chart
                </span>
              ) : (
                <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-200 text-slate-700">
                  Custom Gear Ratio
                </span>
              )}
            </div>
            <div className="font-mono tabular-nums text-[11px] text-slate-700">
              TPI = ({forwardResult.tpiConstant} × {gearB} × {gearD}) ÷ ({gearC} × {gearA}) ={' '}
              <strong className="text-indigo-900">{forwardResult.tpi.toFixed(2)}</strong>
            </div>
            <div className="font-mono tabular-nums text-[11px] text-slate-700">
              TPM = ({forwardResult.tpmConstant} × {gearB} × {gearD}) ÷ ({gearC} × {gearA}) ={' '}
              <strong className="text-slate-900">{forwardResult.tpm}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Complete Searchable Official Reference Chart */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {profile.name} Official Factory TPI / TPM Reference Chart ({profile.factoryChart.length} Combinations)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {profile.specSummary} · Click any row to load its A, B, C, D gears into the calculator.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              data-testid="tpi-chart-search"
              value={chartSearch}
              onChange={(e) => setChartSearch(e.target.value)}
              placeholder="Search TPI, TPM, or gear (e.g. 22, 74)..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table data-testid="tpi-reference-chart-table" className="w-full text-xs border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="px-3 py-2.5 text-left font-semibold">#</th>
                <th className="px-3 py-2.5 text-center font-semibold">Gear A</th>
                <th className="px-3 py-2.5 text-center font-semibold">Gear B</th>
                <th className="px-3 py-2.5 text-center font-semibold">Gear C</th>
                <th className="px-3 py-2.5 text-center font-semibold">Gear D</th>
                <th className="px-3 py-2.5 text-right font-semibold">TPM</th>
                <th className="px-3 py-2.5 text-right font-semibold">TPI</th>
                <th className="px-4 py-2.5 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {filteredChartRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center font-sans text-slate-500">
                    No chart combinations match &ldquo;{chartSearch}&rdquo;.
                  </td>
                </tr>
              ) : (
                filteredChartRows.map((row, idx) => {
                  const rowKey = getCanonicalGearKey(row.a, row.b, row.c, row.d);
                  const isLoaded = rowKey === activeGearKey;
                  return (
                    <tr
                      key={`${row.a}-${row.b}-${row.c}-${row.d}-${idx}`}
                      className={`hover:bg-slate-50 ${isLoaded ? 'bg-indigo-50/60 font-semibold' : ''}`}
                    >
                      <td className="px-3 py-2 text-slate-400">{idx + 1}</td>
                      <td className="px-3 py-2 text-center text-slate-900">{row.a}</td>
                      <td className="px-3 py-2 text-center text-slate-900">{row.b}</td>
                      <td className="px-3 py-2 text-center text-slate-900">{row.c}</td>
                      <td className="px-3 py-2 text-center text-slate-900">{row.d}</td>
                      <td className="px-3 py-2 text-right text-slate-700">{row.tpm}</td>
                      <td className="px-3 py-2 text-right font-bold text-indigo-800">{row.tpi.toFixed(2)}</td>
                      <td className="px-4 py-2 text-right font-sans">
                        <button
                          type="button"
                          onClick={() => {
                            loadGears(row.a, row.b, row.c, row.d);
                            setTargetInput(calcMode === 'tpi' ? row.tpi.toFixed(2) : String(row.tpm));
                          }}
                          className="text-[11px] font-semibold text-blue-600 hover:text-blue-800"
                        >
                          {isLoaded ? 'Loaded' : 'Load'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Original JC Reference Chart Photo Lightbox */}
      {showChartPhotos && profile.chartImages && profile.chartImages.length > 0 && (
        <div
          data-testid="original-chart-modal"
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-5xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {profile.fullName} — Original Factory Reference Charts
                </h3>
                <p className="text-xs text-slate-500">{profile.specSummary}</p>
              </div>
              <button
                type="button"
                aria-label="Close chart photos"
                onClick={() => setShowChartPhotos(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50">
              {profile.chartImages.map((img) => (
                <div key={img.src} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 border-b border-slate-100 text-xs font-bold text-slate-800">
                    {img.label}
                  </div>
                  <img
                    src={img.src}
                    alt={img.label}
                    className="w-full h-auto object-contain"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

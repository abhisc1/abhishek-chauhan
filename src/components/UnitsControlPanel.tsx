import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Power,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type { Language, MillUnit, UnitSummaryRow } from '../types/textile';
import {
  checkUnitCanBeDeactivated,
  checkUnitCanBeDeleted,
  generateNextUnitCode,
  type MillUnitDraft,
  validateUnitDraft,
} from '../utils/unitManagement';
import { formatCurrencyInr, formatIndianNumber } from '../utils/yarnMath';

interface UnitsControlPanelProps {
  units: MillUnit[];
  unitSummaries: UnitSummaryRow[];
  selectedUnitId: string;
  lang: Language;
  onShowError: (title: string, message: string, details?: string) => void;
  onCreateUnit: (draft: MillUnitDraft) => { ok: boolean; unit?: MillUnit; error?: string };
  onUpdateUnit: (
    unitId: string,
    draft: MillUnitDraft
  ) => { ok: boolean; unit?: MillUnit; error?: string };
  onToggleUnitActive: (unitId: string, active: boolean) => void;
  onDeleteUnit: (unitId: string) => void;
  onSelectUnit: (unitId: string, navigateToDashboard?: boolean) => void;
}

export const UnitsControlPanel: React.FC<UnitsControlPanelProps> = ({
  units,
  unitSummaries,
  selectedUnitId,
  lang,
  onShowError,
  onCreateUnit,
  onUpdateUnit,
  onToggleUnitActive,
  onDeleteUnit,
  onSelectUnit,
}) => {
  const isHi = lang === 'hi';
  const [formOpen, setFormOpen] = useState(false);
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [code, setCode] = useState(() => generateNextUnitCode(units));
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [managerName, setManagerName] = useState('');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [formError, setFormError] = useState('');

  const summaryByUnitId = useMemo(
    () => new Map(unitSummaries.map((row) => [row.unit.id, row])),
    [unitSummaries]
  );

  const activeUnitsCount = useMemo(() => units.filter((u) => u.active).length, [units]);

  const openAddForm = () => {
    setEditingUnitId(null);
    setCode(generateNextUnitCode(units));
    setName('');
    setLocation('');
    setManagerName('');
    setPhone('');
    setGstin('');
    setFormError('');
    setFormOpen(true);
  };

  const openEditForm = (unit: MillUnit) => {
    setEditingUnitId(unit.id);
    setCode(unit.code);
    setName(unit.name);
    setLocation(unit.location ?? '');
    setManagerName(unit.managerName ?? '');
    setPhone(unit.phone ?? '');
    setGstin(unit.gstin ?? '');
    setFormError('');
    setFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const draft: MillUnitDraft = {
      code,
      name,
      location: location.trim() || undefined,
      managerName: managerName.trim() || undefined,
      phone: phone.trim() || undefined,
      gstin: gstin.trim().toUpperCase() || undefined,
    };

    const check = validateUnitDraft(draft, units, editingUnitId ?? undefined);
    if (!check.valid) {
      const msg = (isHi ? check.errorHi : check.errorEn) || 'Invalid unit details.';
      setFormError(msg);
      return;
    }

    const res = editingUnitId
      ? onUpdateUnit(editingUnitId, { ...draft, code: check.normalizedCode })
      : onCreateUnit({ ...draft, code: check.normalizedCode });

    if (!res.ok) {
      const msg = res.error || (isHi ? 'यूनिट सेव नहीं हो सकी।' : 'Could not save unit.');
      setFormError(msg);
      return;
    }

    setFormOpen(false);
    setEditingUnitId(null);
  };

  const handleToggleActiveClick = (unit: MillUnit) => {
    if (unit.active) {
      const check = checkUnitCanBeDeactivated(unit.id, units);
      if (!check.allowed) {
        onShowError(
          isHi ? 'यूनिट निष्क्रिय नहीं की जा सकती' : 'Cannot Deactivate Unit',
          (isHi ? check.reasonHi : check.reasonEn) || ''
        );
        return;
      }
    }
    onToggleUnitActive(unit.id, !unit.active);
  };

  const handleDeleteClick = (unit: MillUnit) => {
    const row = summaryByUnitId.get(unit.id);
    const linkedCount =
      (row?.entriesCount ?? 0) +
      (row?.machinesCount ?? 0) +
      (row?.staffCount ?? 0) +
      (row?.billsCount ?? 0) +
      (row?.expendituresCount ?? 0);

    const check = checkUnitCanBeDeleted(unit.id, units, linkedCount);
    if (!check.allowed) {
      onShowError(
        isHi ? 'यूनिट हटाई नहीं जा सकती' : 'Cannot Delete Unit',
        (isHi ? check.reasonHi : check.reasonEn) || ''
      );
      return;
    }
    onDeleteUnit(unit.id);
  };

  return (
    <section
      aria-label={isHi ? 'नीलम टेक्सटाइल यूनिट प्रबंधन' : 'Neelam Textile Units Management'}
      className="space-y-5"
      data-testid="units-control-panel"
    >
      {/* Top Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {isHi ? 'नीलम टेक्सटाइल — मल्टी-यूनिट प्रबंधन' : 'Neelam Textile — Multi-Unit Plants'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isHi
              ? `${units.length} कुल यूनिट · ${activeUnitsCount} सक्रिय · प्रत्येक यूनिट का अपना स्टॉक, मशीन, बिल और स्टाफ लेजर रहता है।`
              : `${units.length} total units · ${activeUnitsCount} active · Each unit maintains isolated stock, machines, billing, expenses, and staff payroll.`}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSelectUnit('all', true)}
            className={`px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              selectedUnitId === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {isHi ? 'सभी यूनिट देखें' : 'View All Units'}
          </button>
          <button
            type="button"
            onClick={openAddForm}
            data-testid="open-add-unit-form-btn"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isHi ? 'नई यूनिट जोड़ें' : 'Add New Unit'}</span>
          </button>
        </div>
      </div>

      {/* Add / Edit Unit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          data-testid="unit-editor-form"
          className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {editingUnitId
                  ? isHi
                    ? 'यूनिट विवरण संपादित करें'
                    : 'Edit Unit Details'
                  : isHi
                  ? 'नीलम टेक्सटाइल के अंतर्गत नई यूनिट जोड़ें'
                  : 'Add New Unit under Neelam Textile'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {isHi
                  ? 'नई यूनिट जोड़ने के तुरंत बाद साइडबार स्विचर में उपलब्ध हो जाएगी।'
                  : 'Once saved, this unit becomes immediately selectable across every module.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingUnitId(null);
              }}
              aria-label={isHi ? 'फॉर्म बंद करें' : 'Close unit form'}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label
                htmlFor="unit-code-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {isHi ? 'यूनिट कोड *' : 'Unit Code *'}
              </label>
              <input
                id="unit-code-input"
                data-testid="unit-code-input"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="UNIT-4"
                maxLength={20}
                required
                className="w-full px-3 py-2 text-xs font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <label
                htmlFor="unit-name-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {isHi ? 'यूनिट का नाम *' : 'Unit Name *'}
              </label>
              <input
                id="unit-name-input"
                data-testid="unit-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isHi ? 'जैसे: Unit 4 — Export Packing Plant' : 'e.g. Unit 4 — Export Packing Plant'}
                maxLength={80}
                required
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label
                htmlFor="unit-location-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {isHi ? 'स्थान / इंडस्ट्रियल एरिया' : 'Location / GIDC'}
              </label>
              <input
                id="unit-location-input"
                data-testid="unit-location-input"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Hazira Road, Surat"
                maxLength={100}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label
                htmlFor="unit-manager-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {isHi ? 'यूनिट मैनेजर / हेड' : 'Unit Manager / Head'}
              </label>
              <input
                id="unit-manager-input"
                data-testid="unit-manager-input"
                type="text"
                value={managerName}
                onChange={(e) => setManagerName(e.target.value)}
                placeholder="e.g. Kiran Joshi"
                maxLength={80}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="unit-phone-input"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {isHi ? 'फ़ोन नं.' : 'Phone'}
                </label>
                <input
                  id="unit-phone-input"
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9825100004"
                  maxLength={24}
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <div>
                <label
                  htmlFor="unit-gstin-input"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  GSTIN
                </label>
                <input
                  id="unit-gstin-input"
                  type="text"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="24AABCN..."
                  maxLength={20}
                  className="w-full px-3 py-2 text-xs font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingUnitId(null);
              }}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              {isHi ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="submit"
              data-testid="save-unit-submit-btn"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-lg transition-colors"
            >
              {editingUnitId
                ? isHi
                  ? 'बदलाव सेव करें'
                  : 'Save Unit Changes'
                : isHi
                ? 'यूनिट जोड़ें'
                : 'Create Unit'}
            </button>
          </div>
        </form>
      )}

      {/* Units Directory Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">{isHi ? 'यूनिट' : 'Unit'}</th>
                <th className="py-3 px-3">{isHi ? 'स्थान व मैनेजर' : 'Location & Manager'}</th>
                <th className="py-3 px-3 text-right">{isHi ? 'नेट स्टॉक' : 'Net Stock'}</th>
                <th className="py-3 px-3 text-right">{isHi ? 'मशीनें' : 'Machines'}</th>
                <th className="py-3 px-3 text-right">{isHi ? 'स्टाफ' : 'Staff'}</th>
                <th className="py-3 px-3 text-right">{isHi ? 'बकाया बिल' : 'Receivables'}</th>
                <th className="py-3 px-4 text-right">{isHi ? 'कार्यवाही' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {units.map((unit) => {
                const row = summaryByUnitId.get(unit.id);
                const isSelected = selectedUnitId === unit.id;
                const linkedCount =
                  (row?.entriesCount ?? 0) +
                  (row?.machinesCount ?? 0) +
                  (row?.staffCount ?? 0) +
                  (row?.billsCount ?? 0) +
                  (row?.expendituresCount ?? 0);

                return (
                  <tr
                    key={unit.id}
                    data-testid={`unit-row-${unit.id}`}
                    className={`transition-colors ${
                      isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <td className="py-3.5 px-4 align-top">
                      <div className="flex items-start gap-2.5">
                        <Building2 className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-slate-900">
                              {unit.code}
                            </span>
                            <span className="text-slate-300" aria-hidden="true">
                              ·
                            </span>
                            <span
                              className={`text-[11px] font-medium ${
                                unit.active ? 'text-emerald-700' : 'text-slate-400'
                              }`}
                            >
                              {unit.active
                                ? isHi
                                  ? 'सक्रिय'
                                  : 'Active'
                                : isHi
                                ? 'निष्क्रिय'
                                : 'Inactive'}
                            </span>
                            {isSelected && (
                              <>
                                <span className="text-slate-300" aria-hidden="true">
                                  ·
                                </span>
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8]">
                                  <CheckCircle2 className="w-3 h-3" />
                                  {isHi ? 'चयनित' : 'Selected'}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="font-semibold text-slate-900 mt-0.5">{unit.name}</div>
                          {unit.gstin && (
                            <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                              GSTIN: {unit.gstin}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-top text-slate-600">
                      <div className="space-y-1">
                        {unit.location && (
                          <div className="flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{unit.location}</span>
                          </div>
                        )}
                        {unit.managerName && (
                          <div className="flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{unit.managerName}</span>
                          </div>
                        )}
                        {unit.phone && (
                          <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-500">
                            <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{unit.phone}</span>
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-top text-right font-mono tabular-nums">
                      <div className="font-semibold text-slate-900">
                        {formatIndianNumber(row?.netStockKg ?? 0, 0)} kg
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {row?.entriesCount ?? 0} {isHi ? 'एंट्री' : 'entries'}
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-top text-right font-mono tabular-nums">
                      <div className="font-semibold text-slate-900">
                        {row?.runningMachinesCount ?? 0}/{row?.machinesCount ?? 0}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {formatIndianNumber(row?.dailyCapacityKg ?? 0, 0)} kg/d
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-top text-right font-mono tabular-nums font-semibold text-slate-900">
                      {row?.staffCount ?? 0}
                    </td>

                    <td className="py-3.5 px-3 align-top text-right font-mono tabular-nums">
                      <div className="font-semibold text-slate-900">
                        {formatCurrencyInr(row?.pendingReceivablesInr ?? 0)}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {row?.billsCount ?? 0} {isHi ? 'बिल' : 'bills'}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-top text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectUnit(unit.id, true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap"
                        >
                          <span>{isHi ? 'खोलें' : 'Open'}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditForm(unit)}
                          aria-label={`${isHi ? 'संपादित करें' : 'Edit'} ${unit.name}`}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActiveClick(unit)}
                          aria-label={`${unit.active ? 'Deactivate' : 'Activate'} ${unit.name}`}
                          title={unit.active ? (isHi ? 'निष्क्रिय करें' : 'Deactivate') : isHi ? 'सक्रिय करें' : 'Activate'}
                          className={`p-1.5 rounded-md transition-colors ${
                            unit.active
                              ? 'text-slate-500 hover:text-amber-700 hover:bg-amber-50'
                              : 'text-emerald-600 hover:bg-emerald-50'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        {linkedCount === 0 && units.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteClick(unit)}
                            aria-label={`${isHi ? 'हटाएँ' : 'Delete'} ${unit.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};

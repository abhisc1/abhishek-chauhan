import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import type { Language, Party } from '../types/textile';
import { t } from '../i18n/translations';

interface PartySelectorProps {
  parties: Party[]; // Already sorted by recency (latest active first)
  selectedPartyId: string;
  onSelectParty: (party: Party) => void;
  lang: Language;
  label?: string;
  showVetoBadge?: boolean;
}

export const PartySelector: React.FC<PartySelectorProps> = ({
  parties,
  selectedPartyId,
  onSelectParty,
  lang,
  label,
  showVetoBadge = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedParty = useMemo(
    () => parties.find((p) => p.id === selectedPartyId) ?? null,
    [parties, selectedPartyId]
  );

  const filteredParties = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return parties;
    return parties.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.phone.includes(q) ||
        (p.city ?? '').toLowerCase().includes(q)
    );
  }, [parties, query]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
        {label ?? t(lang, 'selectParty')}
      </label>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 bg-white border border-slate-300 rounded-md text-left text-sm text-slate-900 hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] transition-colors"
      >
        <span className="truncate font-medium">
          {selectedParty ? selectedParty.name : t(lang, 'searchPartyPlaceholder')}
        </span>
        <span className="flex items-center gap-2 shrink-0 text-xs text-slate-500">
          {showVetoBadge && selectedParty?.vetoHidden && (
            <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase bg-red-100 text-red-700 border border-red-200 rounded">
              {t(lang, 'vetoHiddenBadge')}
            </span>
          )}
          {selectedParty?.city ? <span>{selectedParty.city}</span> : null}
          <ChevronDown className="w-4 h-4 text-slate-400" />
        </span>
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute z-30 mt-1.5 w-full bg-white border border-slate-200 rounded-md shadow-lg overflow-hidden"
        >
          <div className="p-2 border-b border-slate-100 flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(lang, 'searchPartyPlaceholder')}
              autoFocus
              className="w-full text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear party search"
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
            {filteredParties.map((party, index) => {
              const isSelected = party.id === selectedPartyId;
              return (
                <button
                  key={party.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onSelectParty(party);
                    setOpen(false);
                    setQuery('');
                  }}
                  className={`w-full px-3 py-2 text-left flex items-center justify-between gap-3 text-sm transition-colors ${
                    isSelected ? 'bg-blue-50 text-[#1D4ED8] font-semibold' : 'hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="truncate">{party.name}</span>
                      {showVetoBadge && party.vetoHidden && (
                        <span className="px-1 py-0.5 text-[10px] font-bold uppercase bg-red-100 text-red-700 rounded shrink-0">
                          VETO
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 flex items-center gap-1.5">
                      <span>{party.city || 'India'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{party.phone || 'No phone'}</span>
                    </div>
                  </div>
                  {index === 0 && !query && (
                    <span className="text-[11px] font-medium text-emerald-700 shrink-0">
                      {lang === 'hi' ? 'हालिया' : 'Latest'}
                    </span>
                  )}
                </button>
              );
            })}

            {filteredParties.length === 0 && (
              <div className="px-3 py-4 text-xs text-slate-500 text-center">
                {lang === 'hi' ? 'कोई मेल खाती पार्टी नहीं मिली।' : 'No matching party found.'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

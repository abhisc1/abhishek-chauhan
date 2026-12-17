import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';
import type { AppErrorModalState, Language } from '../types/textile';
import { t } from '../i18n/translations';

interface ErrorPopupProps {
  error: AppErrorModalState | null;
  lang: Language;
  onClose: () => void;
}

export const ErrorPopup: React.FC<ErrorPopupProps> = ({ error, lang, onClose }) => {
  useEffect(() => {
    if (!error) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [error, onClose]);

  if (!error) return null;

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="app-error-popup-title"
      aria-describedby="app-error-popup-message"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-4"
    >
      <div className="w-full max-w-md bg-white border border-rose-200 rounded-lg shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h2
              id="app-error-popup-title"
              className="text-sm font-bold text-rose-950 truncate"
            >
              {error.title || t(lang, 'errorPopupTitle')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close error alert"
            className="p-1 text-rose-500 hover:text-rose-800 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <p
            id="app-error-popup-message"
            className="text-sm text-slate-800 leading-relaxed"
          >
            {error.message}
          </p>
          {error.details && (
            <div className="text-xs font-mono text-rose-800 bg-rose-50/70 border border-rose-200 rounded-md p-2.5 break-words">
              {error.details}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-rose-700 rounded-md hover:bg-rose-800 transition-colors"
          >
            {t(lang, 'dismissError')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

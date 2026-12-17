import React from 'react';
import { AlertCircle, LogIn, ShieldCheck, X } from 'lucide-react';
import type { Language } from '../types/textile';

interface AdminLoginModalProps {
  open: boolean;
  isSigningIn: boolean;
  errorMessage: string;
  lang: Language;
  onSignInAdmin: () => void;
  onClose: () => void;
}

export const AdminLoginModal: React.FC<AdminLoginModalProps> = ({
  open,
  isSigningIn,
  errorMessage,
  lang,
  onSignInAdmin,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-modal-title"
      data-testid="admin-login-modal"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-md w-full overflow-hidden">
        <div className="px-5 py-4 bg-[#0F172A] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-blue-400 shrink-0" />
            <div>
              <h2 id="admin-login-modal-title" className="text-sm font-bold leading-tight">
                {lang === 'hi' ? 'एडमिन लॉगिन (केवल एडमिन)' : 'Admin Login Only'}
              </h2>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {lang === 'hi'
                  ? 'अन्य सभी उपयोगकर्ता बिना लॉगिन के ऐप उपयोग कर सकते हैं'
                  : 'All standard operations remain open without login'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'hi' ? 'बंद करें' : 'Close Admin Login'}
            data-testid="close-admin-login-modal-btn"
            className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            {lang === 'hi'
              ? 'केवल अधिकृत एडमिन Google खाते से लॉगिन करें। एडमिन लॉगिन से क्लाइंट कंट्रोल, यूनिट प्रबंधन, वीटो नियंत्रण, टीम भूमिकाएँ और स्टोर डेटा प्रबंधन अनलॉक होते हैं।'
              : 'Sign in with an authorized Admin Google account to unlock Client Control, Unit Management, Admin Veto overrides, Team Roles, and Store Data Reset.'}
          </p>

          {errorMessage && (
            <div
              role="alert"
              data-testid="admin-login-error"
              className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              disabled={isSigningIn}
              onClick={onSignInAdmin}
              data-testid="admin-google-signin-btn"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>
                {isSigningIn
                  ? lang === 'hi'
                    ? 'सत्यापन हो रहा है...'
                    : 'Verifying Admin Account...'
                  : lang === 'hi'
                  ? 'Google से एडमिन लॉगिन करें'
                  : 'Sign in with Google (Admin)'}
              </span>
            </button>

            <button
              type="button"
              onClick={onClose}
              data-testid="continue-without-login-btn"
              className="w-full px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              {lang === 'hi' ? 'बिना लॉगिन जारी रखें' : 'Continue Without Login'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

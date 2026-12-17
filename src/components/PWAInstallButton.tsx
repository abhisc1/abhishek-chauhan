import React, { useState } from 'react';
import { Check, Copy, Download, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { shouldShowInstallTrigger } from '../utils/pwaInstall';
import type { Language } from '../types/textile';

interface PWAInstallButtonProps {
  lang: Language;
  variant?: 'header' | 'sheet';
  onInstalled?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang,
  variant = 'header',
  onInstalled,
}) => {
  const { isInstallable, isInstalled, platform, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!shouldShowInstallTrigger(isInstalled)) {
    return null;
  }

  const isHi = lang === 'hi';

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        onInstalled?.();
      }
      return;
    }
    setGuideOpen(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={handleClick}
          data-testid="pwa-install-btn"
          aria-label={isHi ? 'Android ऐप इंस्टॉल करें' : 'Install Android App'}
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5 text-[#1D4ED8]" />
          <span>{isHi ? 'Android ऐप' : 'Install App'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          data-testid="pwa-install-sheet-btn"
          className="w-full min-h-[48px] flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#0F172A] text-white hover:bg-slate-800 active:scale-[0.99] transition-all text-left"
        >
          <span className="flex items-center gap-3 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="Neelam Textile"
              className="w-9 h-9 rounded-lg shrink-0 border border-slate-700"
            />
            <span className="min-w-0">
              <span className="block text-sm font-semibold truncate">
                {isHi ? 'Android ऐप इंस्टॉल करें' : 'Install Android App'}
              </span>
              <span className="block text-[11px] text-slate-300 truncate">
                {isHi
                  ? 'होम स्क्रीन पर जोड़ें · ऑफ़लाइन काम करता है'
                  : 'Add to Home Screen · Works Offline'}
              </span>
            </span>
          </span>
          <Download className="w-4 h-4 text-blue-300 shrink-0" />
        </button>
      )}

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          data-testid="pwa-install-modal"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3" />

            <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/pwa-192x192.png"
                  alt="Neelam Textile App Icon"
                  className="w-11 h-11 rounded-xl border border-slate-200 shrink-0"
                />
                <div className="min-w-0">
                  <h2
                    id="pwa-install-guide-title"
                    className="text-base font-bold text-slate-900 truncate"
                  >
                    {isHi ? 'Neelam Textile Android ऐप इंस्टॉल करें' : 'Install Neelam Textile on Android'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isHi
                      ? 'ऑफ़लाइन समर्थन · फुल-स्क्रीन मोबाइल मोड'
                      : 'Standalone App · Offline Ready · Home Shortcuts'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label={isHi ? 'बंद करें' : 'Close install guide'}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm text-slate-700">
              {platform === 'ios' ? (
                <ol className="space-y-2.5 text-xs sm:text-sm list-decimal list-inside">
                  <li>
                    {isHi
                      ? 'Safari में नीचे Share आइकन पर टैप करें।'
                      : 'Open this link in Safari and tap the Share icon.'}
                  </li>
                  <li>
                    {isHi
                      ? '"Add to Home Screen" चुनें।'
                      : 'Scroll down and tap "Add to Home Screen".'}
                  </li>
                  <li>
                    {isHi
                      ? 'ऊपर दाईं ओर "Add" पर टैप करें।'
                      : 'Tap "Add" in the top-right corner to install.'}
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2.5 text-xs sm:text-sm list-decimal list-inside">
                  <li>
                    {isHi
                      ? 'अपने Android फ़ोन पर Google Chrome में यह लिंक खोलें।'
                      : 'Open this app URL in Google Chrome on your Android phone.'}
                  </li>
                  <li>
                    {isHi
                      ? 'ऊपर दाईं ओर Chrome मेनू (⋮) पर टैप करें।'
                      : 'Tap the Chrome menu (⋮) in the top-right corner.'}
                  </li>
                  <li>
                    {isHi
                      ? '"Install app" या "Add to Home screen" चुनें और Install पर टैप करें।'
                      : 'Tap "Install app" or "Add to Home screen", then confirm Install.'}
                  </li>
                </ol>
              )}

              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                <WifiOff className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                <span>
                  {isHi
                    ? 'इंस्टॉल होने के बाद ऐप बिना इंटरनेट के भी खुलता है और नेटवर्क आने पर डेटा अपने-आप सिंक होता है।'
                    : 'Once installed, Neelam Textile launches full-screen from your Android home screen, works offline on the mill floor, and syncs entries automatically.'}
                </span>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" />
                      <span>{isHi ? 'लिंक कॉपी हो गया' : 'Link Copied'}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>{isHi ? 'ऐप लिंक कॉपी करें' : 'Copy App Link'}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setGuideOpen(false)}
                  className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-xl transition-colors"
                >
                  {isHi ? 'ठीक है' : 'Got It'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

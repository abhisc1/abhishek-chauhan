import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import QRCode from 'qrcode';
import { ArrowRight, Camera, CameraOff, Printer, QrCode, Search } from 'lucide-react';
import type { Language, YarnEntry } from '../types/textile';
import { t } from '../i18n/translations';
import { formatIndianNumber, formatPackageLabel } from '../utils/yarnMath';

interface BarcodeViewProps {
  entries: YarnEntry[];
  lang: Language;
  onUseBarcodeForEntry: (entry: YarnEntry | null, rawCode: string) => void;
  onShowError?: (title: string, message: string, details?: string) => void;
}

/** Deterministic clean vector barcode bars derived from alphanumeric lot code */
function buildBarcodeBars(code: string): number[] {
  const bars: number[] = [2, 1, 2, 1];
  for (let i = 0; i < code.length; i++) {
    const c = code.charCodeAt(i);
    bars.push(((c >> 0) & 3) + 1, ((c >> 2) & 2) + 1, ((c >> 4) & 3) + 1, 1);
  }
  bars.push(2, 1, 2);
  return bars;
}

export const BarcodeView: React.FC<BarcodeViewProps> = ({
  entries,
  lang,
  onUseBarcodeForEntry,
  onShowError,
}) => {
  const [scanInput, setScanInput] = useState('');
  const taggedEntries = useMemo(() => entries.filter((e) => e.barcode.trim().length > 0), [entries]);
  const [activeCode, setActiveCode] = useState<string>(taggedEntries[2]?.barcode ?? taggedEntries[0]?.barcode ?? 'TEX-DS-9001');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const scannerRef = useRef<Html5Qrcode | null>(null);

  const matchedEntry = useMemo(() => {
    const clean = activeCode.trim().toUpperCase();
    if (!clean) return null;
    return (
      entries.find(
        (e) =>
          (e.barcode.trim().length > 0 && e.barcode.trim().toUpperCase() === clean) ||
          (Boolean(e.lotNo) && e.lotNo!.trim().toUpperCase() === clean)
      ) ?? null
    );
  }, [entries, activeCode]);

  const sampleTags = useMemo(() => taggedEntries.slice(0, 6), [taggedEntries]);

  useEffect(() => {
    let mounted = true;
    const payload = matchedEntry
      ? JSON.stringify({
          tag: matchedEntry.barcode,
          lotNo: matchedEntry.lotNo ?? '',
          party: matchedEntry.partyName,
          type: matchedEntry.entryType,
          product: matchedEntry.productName,
          wtKg: matchedEntry.netWeightKg,
          polyD: matchedEntry.polyDenier,
          cottonNe: matchedEntry.cottonCount,
        })
      : activeCode || 'TEX-TAG';

    QRCode.toDataURL(payload, { width: 168, margin: 1, color: { dark: '#0F172A', light: '#FFFFFF' } })
      .then((url) => {
        if (mounted) setQrDataUrl(url);
      })
      .catch(() => {
        if (mounted) setQrDataUrl('');
      });

    return () => {
      mounted = false;
    };
  }, [activeCode, matchedEntry]);

  useEffect(() => {
    return () => {
      const instance = scannerRef.current;
      scannerRef.current = null;
      if (instance) {
        if (instance.isScanning) {
          instance
            .stop()
            .then(() => {
              try {
                instance.clear();
              } catch {
                // ignore DOM cleanup on unmount
              }
            })
            .catch(() => {});
        } else {
          try {
            instance.clear();
          } catch {
            // ignore
          }
        }
      }
    };
  }, []);

  const stopCamera = async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // ignore stop errors
      }
      try {
        instance.clear();
      } catch {
        // ignore clear errors
      }
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    setCameraError('');
    if (scannerRef.current) {
      await stopCamera();
    }
    setCameraActive(true);
    try {
      const html5Qr = new Html5Qrcode('qr-reader-region');
      scannerRef.current = html5Qr;
      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          let extracted = decodedText.trim();
          try {
            const parsed = JSON.parse(decodedText) as { tag?: string };
            if (parsed.tag) extracted = parsed.tag;
          } catch {
            // Plain barcode string
          }
          setActiveCode(extracted);
          setScanInput(extracted);
          stopCamera();
        },
        () => {}
      );
    } catch (err) {
      await stopCamera();
      const msg =
        lang === 'hi'
          ? 'कैमरा उपलब्ध नहीं है या अनुमति नहीं मिली। आप नीचे मैनुअल/USB बारकोड स्कैन का उपयोग कर सकते हैं।'
          : `Camera unavailable (${err instanceof Error ? err.message : 'permission denied'}). Use the USB scanner or manual tag input below.`;
      setCameraError(msg);
      onShowError?.(lang === 'hi' ? 'कैमरा त्रुटि' : 'Camera Scanner Error', msg);
    }
  };

  const handleManualLookup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanInput.trim()) {
      onShowError?.(
        t(lang, 'errorPopupTitle'),
        lang === 'hi'
          ? 'खोजने के लिए कृपया बारकोड या QR टैग दर्ज करें।'
          : 'Please enter or scan a Barcode / QR tag before looking up.'
      );
      return;
    }
    setActiveCode(scanInput.trim().toUpperCase());
  };

  const bars = useMemo(() => buildBarcodeBars(activeCode || 'TEX-0001'), [activeCode]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t(lang, 'scannerTitle')}</h1>
          <p className="text-sm text-slate-600 mt-0.5">{t(lang, 'scannerSubtitle')}</p>
        </div>
        <button
          type="button"
          onClick={cameraActive ? stopCamera : startCamera}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
            cameraActive
              ? 'bg-rose-700 text-white hover:bg-rose-800'
              : 'bg-[#1D4ED8] text-white hover:bg-blue-800'
          }`}
        >
          {cameraActive ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
          <span>{cameraActive ? t(lang, 'stopCamera') : t(lang, 'startCamera')}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Scanner & Lookup */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="w-full rounded-md overflow-hidden border border-dashed border-slate-300 bg-slate-50">
            {/* Dedicated empty mount node for html5-qrcode so React never reconciles its children */}
            <div id="qr-reader-region" className={cameraActive ? 'w-full min-h-[260px]' : 'hidden'} />
            {!cameraActive && (
              <div className="h-24 flex items-center justify-center text-center px-4">
                <p className="text-xs font-medium text-slate-600">
                  {lang === 'hi'
                    ? 'कैमरा स्कैनर निष्क्रिय है — शुरू करने के लिए ऊपर क्लिक करें या USB स्कैनर से सीधे नीचे स्कैन करें।'
                    : 'Camera idle — click Start Camera Scan above, or scan directly with a USB barcode wedge below.'}
                </p>
              </div>
            )}
          </div>

          {cameraError && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
              {cameraError}
            </p>
          )}

          <form onSubmit={handleManualLookup} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label={t(lang, 'barcodeLabel')}
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder={t(lang, 'manualScanPlaceholder')}
                className="w-full pl-9 pr-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {t(lang, 'lookupBarcode')}
            </button>
          </form>

          <div>
            <div className="text-xs font-semibold text-slate-600 mb-2">
              {t(lang, 'quickSampleTags')}
            </div>
            <div className="flex flex-wrap gap-2">
              {sampleTags.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveCode(item.barcode);
                    setScanInput(item.barcode);
                  }}
                  className={`px-2.5 py-1.5 text-xs font-mono rounded-md border transition-colors ${
                    activeCode === item.barcode
                      ? 'bg-blue-50 border-[#1D4ED8] text-[#1D4ED8] font-semibold'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {item.barcode}
                </button>
              ))}
            </div>
          </div>

          {/* Scan Result Detail */}
          <div className="pt-4 border-t border-slate-100">
            {matchedEntry ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500 font-mono">
                      {matchedEntry.barcode} · {matchedEntry.challanNo}
                      {matchedEntry.lotNo ? ` · ${matchedEntry.lotNo}` : ''} · {matchedEntry.entryDate}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-0.5">
                      {matchedEntry.partyName}
                    </h3>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      matchedEntry.status === 'approved'
                        ? 'text-emerald-700'
                        : matchedEntry.status === 'pending'
                        ? 'text-amber-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {matchedEntry.status.toUpperCase()} · {matchedEntry.entryType.toUpperCase()}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-md p-3">
                  <div>
                    <div className="text-[11px] text-slate-500">{t(lang, 'netWeightKg')}</div>
                    <div className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                      {formatIndianNumber(matchedEntry.netWeightKg, 2)} kg
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">{t(lang, 'polyesterStock')}</div>
                    <div className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                      {formatIndianNumber(matchedEntry.polyWeightKg, 2)} kg
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">{t(lang, 'cottonStock')}</div>
                    <div className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                      {formatIndianNumber(matchedEntry.cottonWeightKg, 2)} kg
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">
                      {matchedEntry.materialType === 'polyester'
                        ? t(lang, 'cartonsCountLabel')
                        : matchedEntry.materialType === 'cotton'
                        ? t(lang, 'bagsCountLabel')
                        : t(lang, 'bagsCount')}
                    </div>
                    <div className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                      {formatPackageLabel(matchedEntry.bagsCount, matchedEntry.materialType, matchedEntry.packageUnit, lang)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    {matchedEntry.productName}
                    {matchedEntry.polyDenier > 0 ? ` · ${matchedEntry.polyDenier}D` : ''}
                    {matchedEntry.cottonCount > 0 ? ` · ${matchedEntry.cottonCount}s Ne` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUseBarcodeForEntry(matchedEntry, matchedEntry.barcode)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F766E] rounded-md hover:bg-teal-800 transition-colors"
                  >
                    <span>{t(lang, 'useInEntry')}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900 font-mono">{activeCode}</div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {lang === 'hi'
                      ? 'यह टैग अभी किसी एंट्री से जुड़ा नहीं है। इसे नई आवक/जावक एंट्री में जोड़ें।'
                      : 'Unassigned barcode tag. Ready to attach to a new inward or outward yarn lot.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onUseBarcodeForEntry(null, activeCode)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-blue-800 shrink-0"
                >
                  <span>{t(lang, 'useInEntry')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Printable Barcode & QR Tag Card */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <QrCode className="w-4 h-4 text-slate-600" />
              <span>{t(lang, 'printableLabel')}</span>
            </h2>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t(lang, 'printLabel')}</span>
            </button>
          </div>

          <div className="mt-4 p-4 border border-slate-300 rounded-md bg-white space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900">SUTRADHAR TEXERP</div>
                <div className="text-xs text-slate-600 mt-1 truncate">
                  {matchedEntry ? matchedEntry.partyName : 'New Yarn Lot Tag'}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {matchedEntry ? matchedEntry.productName : 'Ready for assignment'}
                </div>
                {matchedEntry && (
                  <div className="mt-2 font-mono text-xs text-slate-800 tabular-nums space-y-0.5">
                    {matchedEntry.lotNo && (
                      <div className="font-semibold text-[#1D4ED8]">Lot: {matchedEntry.lotNo}</div>
                    )}
                    <div>Net Wt: {formatIndianNumber(matchedEntry.netWeightKg, 2)} kg</div>
                    <div>
                      Poly: {formatIndianNumber(matchedEntry.polyWeightKg, 1)} kg · Cot:{' '}
                      {formatIndianNumber(matchedEntry.cottonWeightKg, 1)} kg
                    </div>
                  </div>
                )}
              </div>

              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${activeCode}`}
                  className="w-28 h-28 border border-slate-200 rounded shrink-0"
                />
              ) : (
                <div className="w-28 h-28 bg-slate-100 rounded shrink-0" />
              )}
            </div>

            {/* Vector Linear Barcode */}
            <div className="pt-3 border-t border-slate-200 flex flex-col items-center">
              <svg
                viewBox={`0 0 ${bars.reduce((a, b) => a + b, 0) * 2} 44`}
                className="w-full max-w-[260px] h-12"
                aria-label={`Barcode for ${activeCode}`}
              >
                {(() => {
                  let x = 0;
                  return bars.map((w, idx) => {
                    const rect =
                      idx % 2 === 0 ? (
                        <rect key={idx} x={x} y={0} width={w * 2} height={44} fill="#0F172A" />
                      ) : null;
                    x += w * 2;
                    return rect;
                  });
                })()}
              </svg>
              <div className="mt-1 font-mono text-xs font-semibold tracking-widest text-slate-900">
                {activeCode}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

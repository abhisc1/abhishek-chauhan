/**
 * Stores uploaded electricity bill previews (PDF/image/CSV DataURLs) and factory layout blueprint
 * images in IndexedDB (with in-memory cache + localStorage fallback for small files) so large PDFs
 * and smartphone photos never fail localStorage's ~5 MB origin cap and never bloat Firestore docs.
 */
const BILL_PREVIEW_PREFIX = 'sutradhar_ebill_preview_v1_';
const LAYOUT_BLUEPRINT_PREFIX = 'sutradhar_layout_bp_v1_';
const IDB_NAME = 'sutradhar_file_previews_v1';
const IDB_STORE = 'previews';

export interface StoredFilePreview {
  fileName: string;
  fileType: string;
  sizeKb: number;
  dataUrl: string;
  extractedText?: string;
}

const memoryBillCache = new Map<string, StoredFilePreview>();

function openPreviewDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(key: string, value: StoredFilePreview): Promise<boolean> {
  const db = await openPreviewDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function idbGet(key: string): Promise<StoredFilePreview | null> {
  const db = await openPreviewDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as StoredFilePreview | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbDelete(key: string): Promise<void> {
  const db = await openPreviewDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function saveBillFilePreview(billId: string, preview: StoredFilePreview): boolean {
  // Never store giant > 5 MB base64 payloads in memory/IDB
  const safePreview: StoredFilePreview =
    preview.dataUrl.length > 6_500_000
      ? { ...preview, dataUrl: '' }
      : preview;

  memoryBillCache.set(billId, safePreview);
  // Persist asynchronously to IndexedDB (supports PDFs & compressed photos safely)
  void idbPut(`${BILL_PREVIEW_PREFIX}${billId}`, safePreview);

  // Mirror compact previews (<= 900 KB) into localStorage for instant synchronous reload
  try {
    if (safePreview.dataUrl.length <= 900_000) {
      window.localStorage.setItem(`${BILL_PREVIEW_PREFIX}${billId}`, JSON.stringify(safePreview));
    }
    return true;
  } catch {
    // Even if localStorage is full, memory cache + IndexedDB still hold the file safely
    return true;
  }
}

export async function saveBillFilePreviewAsync(
  billId: string,
  preview: StoredFilePreview
): Promise<boolean> {
  const safePreview: StoredFilePreview =
    preview.dataUrl.length > 6_500_000
      ? { ...preview, dataUrl: '' }
      : preview;

  memoryBillCache.set(billId, safePreview);
  const idbOk = await idbPut(`${BILL_PREVIEW_PREFIX}${billId}`, safePreview);
  let lsOk = false;
  try {
    if (safePreview.dataUrl.length <= 900_000) {
      window.localStorage.setItem(`${BILL_PREVIEW_PREFIX}${billId}`, JSON.stringify(safePreview));
      lsOk = true;
    }
  } catch {
    lsOk = false;
  }
  return idbOk || lsOk;
}

export function loadBillFilePreview(billId: string): StoredFilePreview | null {
  const cached = memoryBillCache.get(billId);
  if (cached) return cached;
  try {
    const raw = window.localStorage.getItem(`${BILL_PREVIEW_PREFIX}${billId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredFilePreview;
    memoryBillCache.set(billId, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export async function loadBillFilePreviewAsync(billId: string): Promise<StoredFilePreview | null> {
  const syncHit = loadBillFilePreview(billId);
  if (syncHit) return syncHit;
  const fromIdb = await idbGet(`${BILL_PREVIEW_PREFIX}${billId}`);
  if (fromIdb) {
    memoryBillCache.set(billId, fromIdb);
    return fromIdb;
  }
  return null;
}

export function deleteBillFilePreview(billId: string): void {
  memoryBillCache.delete(billId);
  void idbDelete(`${BILL_PREVIEW_PREFIX}${billId}`);
  try {
    window.localStorage.removeItem(`${BILL_PREVIEW_PREFIX}${billId}`);
  } catch {
    // ignore
  }
}

/**
 * Converts a base64 or URI-encoded DataURL into a safe Blob URL so modern Chromium/Safari
 * render PDF previews cleanly instead of blocking `data:application/pdf` inside an iframe.
 */
export function dataUrlToBlobUrl(dataUrl: string, fallbackMime = 'application/octet-stream'): string | null {
  try {
    if (!dataUrl || !dataUrl.startsWith('data:')) return null;
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const meta = dataUrl.slice(5, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    const isBase64 = meta.includes(';base64');
    const mime = meta.split(';')[0] || fallbackMime;

    if (isBase64) {
      const binaryStr = window.atob(body);
      const len = binaryStr.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      return URL.createObjectURL(new Blob([bytes], { type: mime }));
    }
    const decoded = decodeURIComponent(body);
    return URL.createObjectURL(new Blob([decoded], { type: mime }));
  } catch {
    return null;
  }
}

/**
 * Triggers a safe, memory-friendly browser download for a stored file preview on demand,
 * revoking the temporary Blob URL immediately after download starts.
 */
export function triggerPreviewDownload(preview: StoredFilePreview): boolean {
  try {
    if (!preview.dataUrl || typeof document === 'undefined') return false;
    const blobUrl = dataUrlToBlobUrl(preview.dataUrl, preview.fileType);
    if (!blobUrl) return false;
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = preview.fileName || 'electricity-bill';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // ignore
      }
    }, 3000);
    return true;
  } catch {
    return false;
  }
}

export function saveLayoutBlueprintPreview(unitId: string, preview: StoredFilePreview): boolean {
  try {
    if (preview.dataUrl.length > 3_500_000) return false;
    window.localStorage.setItem(`${LAYOUT_BLUEPRINT_PREFIX}${unitId}`, JSON.stringify(preview));
    return true;
  } catch {
    return false;
  }
}

export function loadLayoutBlueprintPreview(unitId: string): StoredFilePreview | null {
  try {
    const raw = window.localStorage.getItem(`${LAYOUT_BLUEPRINT_PREFIX}${unitId}`);
    if (!raw) return null;
    return JSON.parse(raw) as StoredFilePreview;
  } catch {
    return null;
  }
}

export function deleteLayoutBlueprintPreview(unitId: string): void {
  try {
    window.localStorage.removeItem(`${LAYOUT_BLUEPRINT_PREFIX}${unitId}`);
  } catch {
    // ignore
  }
}

export async function clearAllFilePreviews(): Promise<void> {
  memoryBillCache.clear();
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith(BILL_PREVIEW_PREFIX) || k.startsWith(LAYOUT_BLUEPRINT_PREFIX))) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
  const db = await openPreviewDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Lightweight zero-dependency PDF text extractor & file helpers for uploaded electricity bills.
 * Supports both plain PDF content streams and /FlateDecode compressed streams (standard in Indian
 * utility e-bills from DGVCL, Torrent Power, UGVCL, MGVCL, PGVCL, MSEDCL, etc.).
 */

export const SUPPORTED_BILL_IMAGE_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.jfif',
  '.pjpeg',
  '.pjp',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.avif',
  '.heic',
  '.heif',
  '.tif',
  '.tiff',
  '.svg',
] as const;

export function inferBillFileType(fileName: string, rawType?: string): string {
  const cleanRaw = (rawType ?? '').trim().toLowerCase();
  if (cleanRaw && cleanRaw !== 'application/octet-stream') {
    if (cleanRaw === 'application/x-pdf') return 'application/pdf';
    if (cleanRaw === 'image/jpg') return 'image/jpeg';
    return cleanRaw;
  }
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.jfif') ||
    lower.endsWith('.pjpeg') ||
    lower.endsWith('.pjp')
  ) {
    return 'image/jpeg';
  }
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.heic')) return 'image/heic';
  if (lower.endsWith('.heif')) return 'image/heif';
  if (lower.endsWith('.tif') || lower.endsWith('.tiff')) return 'image/tiff';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
  return 'application/octet-stream';
}

export function isImageBillFile(fileName: string, rawType?: string): boolean {
  const inferred = inferBillFileType(fileName, rawType);
  if (inferred.startsWith('image/')) return true;
  const lower = fileName.trim().toLowerCase();
  return SUPPORTED_BILL_IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function normalizeImageDataUrlMime(dataUrl: string, inferredMime: string): string {
  if (!dataUrl || !inferredMime.startsWith('image/')) return dataUrl;
  if (dataUrl.startsWith('data:application/octet-stream;')) {
    return `data:${inferredMime};${dataUrl.slice('data:application/octet-stream;'.length)}`;
  }
  if (dataUrl.startsWith('data:;')) {
    return `data:${inferredMime};${dataUrl.slice('data:;'.length)}`;
  }
  return dataUrl;
}

function bytesToLatin1(bytes: Uint8Array): string {
  try {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('latin1').decode(bytes);
    }
  } catch {
    // Fallback below
  }
  const chunkSize = 4096;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + chunkSize));
    parts.push(String.fromCharCode.apply(null, Array.from(slice)));
  }
  return parts.join('');
}

function decodePdfLiteralString(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    i++;
    if (i >= raw.length) break;
    const next = raw[i];
    if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === 'b') out += '\b';
    else if (next === 'f') out += '\f';
    else if (next === '(' || next === ')' || next === '\\') out += next;
    else if (next === '\r') {
      if (raw[i + 1] === '\n') i++;
    } else if (next === '\n') {
      // line continuation
    } else if (next >= '0' && next <= '7') {
      let oct = next;
      if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') {
        oct += raw[++i];
        if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') {
          oct += raw[++i];
        }
      }
      out += String.fromCharCode(parseInt(oct, 8));
    } else {
      out += next;
    }
  }
  return out;
}

function decodePdfHexString(hexRaw: string): string {
  const clean = hexRaw.replace(/[^0-9a-fA-F]/g, '');
  if (!clean) return '';
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  // Detect UTF-16BE BOM (FEFF)
  if (padded.length >= 4 && padded.slice(0, 4).toUpperCase() === 'FEFF') {
    let out = '';
    for (let i = 4; i + 3 < padded.length; i += 4) {
      const code = parseInt(padded.slice(i, i + 4), 16);
      if (code >= 32 && code !== 127) out += String.fromCharCode(code);
    }
    return out;
  }
  let out = '';
  for (let i = 0; i + 1 < padded.length; i += 2) {
    const code = parseInt(padded.slice(i, i + 2), 16);
    if ((code >= 32 && code <= 126) || code === 9 || code === 10 || code === 13) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function extractTextFromPdfContentStream(content: string): string[] {
  const lines: string[] = [];
  let currentLine = '';

  const flushLine = () => {
    const trimmed = currentLine.replace(/\s+/g, ' ').trim();
    if (trimmed) lines.push(trimmed);
    currentLine = '';
  };

  // Match PDF text positioning/showing constructs:
  // - (...) Tj or (...) ' or (...) "
  // - <hex> Tj
  // - [ ... ] TJ
  // - Td / TD / T* / ET -> line breaks
  let i = 0;
  const len = content.length;
  while (i < len) {
    const ch = content[i];

    // Literal string (...)
    if (ch === '(') {
      let depth = 1;
      let j = i + 1;
      let buf = '';
      while (j < len && depth > 0) {
        const c = content[j];
        if (c === '\\') {
          buf += c + (content[j + 1] ?? '');
          j += 2;
          continue;
        }
        if (c === '(') depth++;
        else if (c === ')') {
          depth--;
          if (depth === 0) break;
        }
        buf += c;
        j++;
      }
      // Look ahead for Tj, ', or "
      const tail = content.slice(j + 1, j + 16).trimStart();
      if (/^(?:Tj|'|"|\s*\d)/.test(tail)) {
        const decoded = decodePdfLiteralString(buf);
        if (decoded) currentLine += decoded;
        if (tail.startsWith("'") || tail.startsWith('"')) flushLine();
      }
      i = j + 1;
      continue;
    }

    // TJ array [ (foo) -120 (bar) ] TJ
    if (ch === '[') {
      let j = i + 1;
      let depthParen = 0;
      let seg = '';
      while (j < len) {
        const c = content[j];
        if (depthParen > 0) {
          if (c === '\\') {
            j += 2;
            continue;
          }
          if (c === '(') depthParen++;
          else if (c === ')') depthParen--;
          j++;
          continue;
        }
        if (c === '(') {
          depthParen = 1;
          j++;
          continue;
        }
        if (c === ']') break;
        j++;
      }
      const after = content.slice(j + 1, j + 12).trimStart();
      if (after.startsWith('TJ')) {
        const inner = content.slice(i + 1, j);
        let k = 0;
        while (k < inner.length) {
          const ic = inner[k];
          if (ic === '(') {
            let d = 1;
            let m = k + 1;
            let lit = '';
            while (m < inner.length && d > 0) {
              const mc = inner[m];
              if (mc === '\\') {
                lit += mc + (inner[m + 1] ?? '');
                m += 2;
                continue;
              }
              if (mc === '(') d++;
              else if (mc === ')') {
                d--;
                if (d === 0) break;
              }
              lit += mc;
              m++;
            }
            seg += decodePdfLiteralString(lit);
            k = m + 1;
          } else if (ic === '<' && inner[k + 1] !== '<') {
            const endHex = inner.indexOf('>', k + 1);
            if (endHex > k) {
              seg += decodePdfHexString(inner.slice(k + 1, endHex));
              k = endHex + 1;
            } else {
              k++;
            }
          } else if ((ic === '-' || (ic >= '0' && ic <= '9')) && seg.length > 0) {
            const numMatch = inner.slice(k).match(/^-?\d+(?:\.\d+)?/);
            if (numMatch) {
              const kern = Number(numMatch[0]);
              if (kern <= -140 && !seg.endsWith(' ')) seg += ' ';
              k += numMatch[0].length;
            } else {
              k++;
            }
          } else {
            k++;
          }
        }
        if (seg) currentLine += seg;
        i = j + 1;
        continue;
      }
    }

    // Hex string <...> Tj
    if (ch === '<' && content[i + 1] !== '<') {
      const endHex = content.indexOf('>', i + 1);
      if (endHex > i && endHex - i < 4096) {
        const after = content.slice(endHex + 1, endHex + 10).trimStart();
        if (after.startsWith('Tj')) {
          const decoded = decodePdfHexString(content.slice(i + 1, endHex));
          if (decoded) currentLine += decoded;
          i = endHex + 1;
          continue;
        }
      }
    }

    // Line-break operators (Td, TD, T*, Tm, ET)
    if (
      (ch === 'T' &&
        (content[i + 1] === 'd' ||
          content[i + 1] === 'D' ||
          content[i + 1] === '*' ||
          content[i + 1] === 'm')) ||
      (ch === 'E' && content[i + 1] === 'T')
    ) {
      const prev = i > 0 ? content[i - 1] : ' ';
      const next = content[i + 2] ?? ' ';
      if (/\s/.test(prev) && (/\s/.test(next) || next === '' || next === '(' || next === '[')) {
        if (currentLine && !currentLine.endsWith(' ')) {
          if (ch === 'E' || content[i + 1] === '*' || content[i + 1] === 'D' || content[i + 1] === 'd') {
            flushLine();
          } else {
            currentLine += ' ';
          }
        }
        i += 2;
        continue;
      }
    }

    i++;
  }

  flushLine();
  return lines;
}

async function inflateFlateBytes(compressed: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  if (compressed.byteLength === 0 || compressed.byteLength > 450_000) return null;

  const tryFormat = async (format: 'deflate' | 'deflate-raw'): Promise<Uint8Array | null> => {
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    let writer: WritableStreamDefaultWriter<BufferSource> | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const ds = new DecompressionStream(format);
      const activeWriter = ds.writable.getWriter();
      writer = activeWriter;
      reader = ds.readable.getReader();

      const copy = new Uint8Array(compressed.byteLength);
      copy.set(compressed);

      // Attach catch immediately so malformed zlib streams never emit unhandled rejections
      const writePromise = activeWriter
        .write(copy)
        .then(() => activeWriter.close())
        .catch(() => {});

      const readAll = async (): Promise<Uint8Array | null> => {
        const chunks: Uint8Array[] = [];
        let totalLen = 0;
        while (reader) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            totalLen += value.byteLength;
            // Guard against decompression bombs (> 2 MB per stream)
            if (totalLen > 2_000_000) {
              await reader.cancel().catch(() => {});
              break;
            }
          }
        }
        await writePromise;
        if (totalLen === 0) return null;
        const merged = new Uint8Array(totalLen);
        let offset = 0;
        for (const c of chunks) {
          merged.set(c, offset);
          offset += c.byteLength;
        }
        return merged;
      };

      const timeoutPromise = new Promise<null>((resolve) => {
        timer = setTimeout(() => {
          void reader?.cancel().catch(() => {});
          void writer?.abort().catch(() => {});
          resolve(null);
        }, 700);
      });

      const result = await Promise.race([readAll(), timeoutPromise]);
      return result;
    } catch {
      void reader?.cancel().catch(() => {});
      void writer?.abort().catch(() => {});
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  const primary = await tryFormat('deflate');
  if (primary && primary.byteLength > 0) return primary;
  return tryFormat('deflate-raw');
}

/**
 * Extracts readable text lines from a PDF ArrayBuffer / Uint8Array (both plain and FlateDecode streams).
 * Strictly memory- and time-bounded so large scanned PDFs never freeze or crash the browser tab.
 */
export async function extractTextFromPdfBytes(input: ArrayBuffer | Uint8Array): Promise<string> {
  try {
    const rawBytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (rawBytes.byteLength < 8) return '';

    // Verify %PDF header within first 1024 bytes
    const headText = bytesToLatin1(rawBytes.subarray(0, Math.min(1024, rawBytes.byteLength)));
    if (!headText.includes('%PDF')) return '';

    // Cap scanning at 3 MB to avoid multi-megabyte binary string allocations on huge scanned PDFs
    const scanBytes =
      rawBytes.byteLength > 3_000_000 ? rawBytes.subarray(0, 3_000_000) : rawBytes;
    const fullLatin1 = bytesToLatin1(scanBytes);
    const extractedLines: string[] = [];

    // Locate each stream ... endstream block (strictly bounded to 40 streams)
    let cursor = 0;
    let streamCount = 0;
    while (cursor < fullLatin1.length && streamCount < 40) {
      const streamIdx = fullLatin1.indexOf('stream', cursor);
      if (streamIdx === -1) break;
      const endIdx = fullLatin1.indexOf('endstream', streamIdx + 6);
      if (endIdx === -1) break;
      streamCount++;

      // Inspect preceding object dictionary (up to 400 chars back)
      const dictSnippet = fullLatin1.slice(Math.max(0, streamIdx - 400), streamIdx);
      const isImage = /\/Subtype\s*\/Image\b/.test(dictSnippet);
      const isFlate = /\/FlateDecode\b/.test(dictSnippet);

      if (!isImage) {
        let dataStart = streamIdx + 6;
        if (fullLatin1[dataStart] === '\r' && fullLatin1[dataStart + 1] === '\n') dataStart += 2;
        else if (fullLatin1[dataStart] === '\n' || fullLatin1[dataStart] === '\r') dataStart += 1;

        let dataEnd = endIdx;
        while (
          dataEnd > dataStart &&
          (fullLatin1[dataEnd - 1] === '\n' || fullLatin1[dataEnd - 1] === '\r')
        ) {
          dataEnd--;
        }

        const streamLen = dataEnd - dataStart;
        if (streamLen > 0 && streamLen < 400_000) {
          let streamText = '';
          if (isFlate) {
            const rawSlice = scanBytes.subarray(dataStart, dataEnd);
            const inflated = await inflateFlateBytes(rawSlice);
            if (inflated && inflated.byteLength > 0) {
              streamText = bytesToLatin1(inflated);
            }
          } else {
            streamText = fullLatin1.slice(dataStart, dataEnd);
          }

          if (
            streamText &&
            streamText.length < 1_000_000 &&
            (streamText.includes('Tj') || streamText.includes('TJ') || streamText.includes('BT'))
          ) {
            const lines = extractTextFromPdfContentStream(streamText);
            if (lines.length > 0) {
              extractedLines.push(...lines);
            }
          }
        }
      }

      cursor = endIdx + 9;
    }

    // Fallback ONLY for tiny minimalist PDFs (<= 150 KB) so binary scanned PDFs never hang the UI
    if (
      extractedLines.length === 0 &&
      scanBytes.byteLength <= 150_000 &&
      (fullLatin1.includes('Tj') || fullLatin1.includes('TJ'))
    ) {
      extractedLines.push(...extractTextFromPdfContentStream(fullLatin1));
    }

    return extractedLines.join('\n').trim();
  } catch {
    return '';
  }
}

function readSmallFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Memory-safe bill image compressor:
 * Uses zero-copy ObjectURL / createImageBitmap (avoiding 15–200 MB raw base64 + full-res spikes
 * that crash mobile/iframe tabs), downscales to max 1280px JPEG (~80–220 KB), and immediately
 * releases canvas & bitmap memory.
 */
export async function compressBillImageFile(
  file: File,
  maxDimension = 1280,
  quality = 0.78
): Promise<{ dataUrl: string; fileType: string; sizeKb: number }> {
  const inferredType = inferBillFileType(file.name, file.type);
  const rawSizeKb = Math.max(1, Math.round(file.size / 1024));

  // Small standard web images (<= 220 KB, non-BMP): read directly without canvas overhead
  const isDirectlyRenderableSmall =
    file.size <= 220 * 1024 &&
    (inferredType === 'image/jpeg' ||
      inferredType === 'image/png' ||
      inferredType === 'image/webp' ||
      inferredType === 'image/gif');

  if (
    isDirectlyRenderableSmall ||
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    if (file.size > 2_500_000) {
      return { dataUrl: '', fileType: inferredType, sizeKb: rawSizeKb };
    }
    const rawDataUrl = await readSmallFileAsDataUrl(file);
    return {
      dataUrl: normalizeImageDataUrlMime(rawDataUrl, inferredType),
      fileType: inferredType,
      sizeKb: rawSizeKb,
    };
  }

  // Try memory-safe canvas transcode via createImageBitmap or ObjectURL (never reads raw multi-MB base64!)
  let objectUrl: string | null = null;
  let bitmap: ImageBitmap | null = null;
  let canvas: HTMLCanvasElement | null = null;
  try {
    let srcWidth = 0;
    let srcHeight = 0;
    let drawSource: CanvasImageSource | null = null;

    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file);
        srcWidth = bitmap.width;
        srcHeight = bitmap.height;
        drawSource = bitmap;
      } catch {
        bitmap = null;
      }
    }

    if (!drawSource && typeof Image !== 'undefined') {
      objectUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = objectUrl!;
      });
      srcWidth = img.naturalWidth || img.width;
      srcHeight = img.naturalHeight || img.height;
      drawSource = img;
    }

    if (drawSource && srcWidth > 0 && srcHeight > 0) {
      const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
      const targetW = Math.max(1, Math.round(srcWidth * scale));
      const targetH = Math.max(1, Math.round(srcHeight * scale));

      canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(drawSource, 0, 0, targetW, targetH);

        const compressedUrl = canvas.toDataURL('image/jpeg', quality);
        if (compressedUrl && compressedUrl.startsWith('data:image/')) {
          const approxBytes = Math.round((compressedUrl.length * 3) / 4);
          return {
            dataUrl: compressedUrl,
            fileType: 'image/jpeg',
            sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
          };
        }
      }
    }
  } catch {
    // Fallback below for exotic formats (e.g. HEIC/TIFF on browsers without native decoder)
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      try {
        bitmap.close();
      } catch {
        // ignore
      }
    }
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    }
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  // Safe fallback for undecodable formats: only base64-encode if <= 2.5 MB to prevent browser OOM crash
  if (file.size <= 2_500_000) {
    try {
      const rawDataUrl = await readSmallFileAsDataUrl(file);
      return {
        dataUrl: normalizeImageDataUrlMime(rawDataUrl, inferredType),
        fileType: inferredType,
        sizeKb: rawSizeKb,
      };
    } catch {
      // ignore
    }
  }

  return { dataUrl: '', fileType: inferredType, sizeKb: rawSizeKb };
}

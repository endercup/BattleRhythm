/**
 * Zero-dependency ZIP (.osz) archive reader & writer using Central Directory parsing
 * and native Web Streams CompressionStream/DecompressionStream ('deflate-raw').
 */

export interface ZipEntry {
  name: string;
  normalizedName: string;
  compressedSize: number;
  uncompressedSize: number;
  compressionMethod: number;
  readBytes(): Promise<Uint8Array>;
  readText(): Promise<string>;
}

export interface ZipArchive {
  entries: ZipEntry[];
  findEntry(targetPath: string): ZipEntry | undefined;
  findByExtension(ext: string): ZipEntry[];
}

function normalizeZipPath(p: string): string {
  return p.replaceAll('\\', '/').replace(/^\/+/, '').toLowerCase();
}

function baseName(p: string): string {
  const norm = normalizeZipPath(p);
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

async function deflateRaw(raw: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(raw.byteLength);
  copy.set(raw);
  const stream = new Blob([copy]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

export function readZipArchive(bytes: Uint8Array): ZipArchive {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const len = bytes.byteLength;
  if (len < 22) {
    throw new Error('Invalid ZIP/OSZ archive: file too small');
  }

  // Locate End of Central Directory (0x06054b50) scanning backwards
  const minOffset = Math.max(0, len - 65557);
  let eocdOffset = -1;
  for (let pos = len - 22; pos >= minOffset; pos--) {
    if (view.getUint32(pos, true) === 0x06054b50) {
      const commentLen = view.getUint16(pos + 20, true);
      if (pos + 22 + commentLen <= len) {
        eocdOffset = pos;
        break;
      }
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP/OSZ archive: EOCD signature not found');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset >= len) {
    throw new Error('Invalid ZIP/OSZ archive: Central Directory offset out of bounds');
  }

  const utf8Decoder = new TextDecoder('utf-8');
  const entries: ZipEntry[] = [];
  let cursor = cdOffset;

  for (let i = 0; i < totalEntries && cursor + 46 <= eocdOffset; i++) {
    const sig = view.getUint32(cursor, true);
    if (sig !== 0x02014b50) break;

    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLen);
    const name = utf8Decoder.decode(nameBytes);
    cursor += 46 + nameLen + extraLen + commentLen;

    // Skip directories
    if (name.endsWith('/')) continue;

    if (localHeaderOffset + 30 > len || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      continue;
    }

    const lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const dataEnd = Math.min(len, dataStart + compressedSize);

    let cachedBytes: Uint8Array | null = null;
    const readBytes = async (): Promise<Uint8Array> => {
      if (cachedBytes) return cachedBytes;
      const slice = bytes.subarray(dataStart, dataEnd);
      if (method === 0) {
        cachedBytes = new Uint8Array(slice);
        return cachedBytes;
      }
      if (method === 8) {
        cachedBytes = await inflateRaw(slice);
        return cachedBytes;
      }
      throw new Error(`Unsupported ZIP compression method ${method} for entry "${name}"`);
    };

    const readText = async (): Promise<string> => {
      const raw = await readBytes();
      return utf8Decoder.decode(raw);
    };

    entries.push({
      name,
      normalizedName: normalizeZipPath(name),
      compressedSize,
      uncompressedSize,
      compressionMethod: method,
      readBytes,
      readText,
    });
  }

  return {
    entries,
    findEntry(targetPath: string): ZipEntry | undefined {
      const norm = normalizeZipPath(targetPath);
      const exact = entries.find((e) => e.normalizedName === norm);
      if (exact) return exact;
      const targetBase = baseName(targetPath);
      return entries.find((e) => baseName(e.normalizedName) === targetBase);
    },
    findByExtension(ext: string): ZipEntry[] {
      const suffix = ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
      return entries.filter((e) => e.normalizedName.endsWith(suffix));
    },
  };
}

/**
 * Creates a standard ZIP (.osz) archive in memory for tests and fixtures.
 */
export async function createZipArchive(
  files: ReadonlyArray<{ name: string; data: Uint8Array; compress?: boolean }>,
): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const raw = file.data;
    const useCompress = file.compress ?? true;
    const compressed = useCompress ? await deflateRaw(raw) : raw;
    const method = useCompress ? 8 : 0;
    const crc = crc32(raw);

    // Local File Header (30 + nameLen)
    const lfh = new Uint8Array(30 + nameBytes.length);
    const lfhView = new DataView(lfh.buffer);
    lfhView.setUint32(0, 0x04034b50, true);
    lfhView.setUint16(4, 20, true); // version needed
    lfhView.setUint16(6, 0x0800, true); // UTF-8 flag
    lfhView.setUint16(8, method, true);
    lfhView.setUint16(10, 0, true);
    lfhView.setUint16(12, 0, true);
    lfhView.setUint32(14, crc, true);
    lfhView.setUint32(18, compressed.byteLength, true);
    lfhView.setUint32(22, raw.byteLength, true);
    lfhView.setUint16(26, nameBytes.length, true);
    lfhView.setUint16(28, 0, true);
    lfh.set(nameBytes, 30);

    localParts.push(lfh, compressed);

    // Central Directory Header (46 + nameLen)
    const cdh = new Uint8Array(46 + nameBytes.length);
    const cdView = new DataView(cdh.buffer);
    cdView.setUint32(0, 0x02014b50, true);
    cdView.setUint16(4, 20, true);
    cdView.setUint16(6, 20, true);
    cdView.setUint16(8, 0x0800, true);
    cdView.setUint16(10, method, true);
    cdView.setUint16(12, 0, true);
    cdView.setUint16(14, 0, true);
    cdView.setUint32(16, crc, true);
    cdView.setUint32(20, compressed.byteLength, true);
    cdView.setUint32(24, raw.byteLength, true);
    cdView.setUint16(28, nameBytes.length, true);
    cdView.setUint16(30, 0, true);
    cdView.setUint16(32, 0, true);
    cdView.setUint16(34, 0, true);
    cdView.setUint16(36, 0, true);
    cdView.setUint32(38, 0, true);
    cdView.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    cdParts.push(cdh);
    offset += lfh.byteLength + compressed.byteLength;
  }

  const cdStart = offset;
  let cdSize = 0;
  for (const p of cdParts) cdSize += p.byteLength;

  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(4, 0, true);
  eocdView.setUint16(6, 0, true);
  eocdView.setUint16(8, files.length, true);
  eocdView.setUint16(10, files.length, true);
  eocdView.setUint32(12, cdSize, true);
  eocdView.setUint32(16, cdStart, true);
  eocdView.setUint16(20, 0, true);

  const totalLen = cdStart + cdSize + eocd.byteLength;
  const out = new Uint8Array(totalLen);
  let ptr = 0;
  for (const p of localParts) {
    out.set(p, ptr);
    ptr += p.byteLength;
  }
  for (const p of cdParts) {
    out.set(p, ptr);
    ptr += p.byteLength;
  }
  out.set(eocd, ptr);
  return out;
}

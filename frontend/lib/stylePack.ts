/**
 * Minimal ZIP pack for custom Oxidesync styles (STORE method, no deps).
 * Contents: styles.css + pack.json
 */

export const STYLE_PACK_CSS_NAME = "styles.css";
export const STYLE_PACK_META_NAME = "pack.json";
export const STYLE_PACK_FORMAT = "oxidesync-styles";
export const STYLE_PACK_VERSION = 1;

type StylePackMeta = {
  format: typeof STYLE_PACK_FORMAT;
  version: number;
  exportedAt: string;
};

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function u16(n: number): Uint8Array {
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, n, true);
  return b;
}

function u32(n: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, true);
  return b;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const len = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(len);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function buildStoreEntry(name: string, content: Uint8Array) {
  const nameBytes = encodeUtf8(name);
  const crc = crc32(content);
  const local = concat([
    u32(0x04034b50),
    u16(20),
    u16(0),
    u16(0),
    u16(0),
    u16(0),
    u32(crc),
    u32(content.length),
    u32(content.length),
    u16(nameBytes.length),
    u16(0),
    nameBytes,
    content,
  ]);
  const central = concat([
    u32(0x02014b50),
    u16(20),
    u16(20),
    u16(0),
    u16(0),
    u16(0),
    u16(0),
    u32(crc),
    u32(content.length),
    u32(content.length),
    u16(nameBytes.length),
    u16(0),
    u16(0),
    u16(0),
    u16(0),
    u32(0),
    u32(0), // relative offset filled by caller
    nameBytes,
  ]);
  return { local, central, contentLength: content.length, nameBytes };
}

/** Build a zip ArrayBuffer containing styles.css + pack.json. */
export function buildStylePackZip(css: string): Blob {
  const meta: StylePackMeta = {
    format: STYLE_PACK_FORMAT,
    version: STYLE_PACK_VERSION,
    exportedAt: new Date().toISOString(),
  };
  const files = [
    { name: STYLE_PACK_CSS_NAME, data: encodeUtf8(css) },
    {
      name: STYLE_PACK_META_NAME,
      data: encodeUtf8(JSON.stringify(meta, null, 2)),
    },
  ];

  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const entry = buildStoreEntry(file.name, file.data);
    // Patch relative offset in central header (last u32 before name).
    const central = new Uint8Array(entry.central);
    new DataView(central.buffer).setUint32(
      central.length - entry.nameBytes.length - 4,
      offset,
      true
    );
    locals.push(entry.local);
    centrals.push(central);
    offset += entry.local.length;
  }

  const localBlob = concat(locals);
  const centralBlob = concat(centrals);
  const end = concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(centralBlob.length),
    u32(localBlob.length),
    u16(0),
  ]);

  const bytes = concat([localBlob, centralBlob, end]);
  // Copy into a plain ArrayBuffer so BlobPart typing accepts it (TS 5.7+).
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], {
    type: "application/zip",
  });
}

export function downloadStylePack(css: string, filename?: string) {
  const blob = buildStylePackZip(css);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename ?? `oxidesync-styles-${dateStamp()}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function dateStamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

function readAscii(view: DataView, offset: number, len: number): string {
  let s = "";
  for (let i = 0; i < len; i++) s += String.fromCharCode(view.getUint8(offset + i));
  return s;
}

/** Extract styles.css (or first .css) from a STORE or DEFLATE zip. */
export async function readStylePackFromZip(file: ArrayBuffer): Promise<string> {
  const view = new DataView(file);
  const bytes = new Uint8Array(file);
  let offset = 0;
  const candidates: { name: string; data: Uint8Array }[] = [];

  while (offset + 30 <= bytes.length) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) break;

    const method = view.getUint16(offset + 8, true);
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const name = readAscii(view, offset + 30, nameLen);
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > bytes.length) {
      throw new Error("Invalid zip: truncated entry");
    }
    const raw = bytes.subarray(dataStart, dataEnd);
    let data: Uint8Array;
    if (method === 0) {
      data = raw;
    } else if (method === 8) {
      data = await inflateRaw(raw);
    } else {
      throw new Error(`Unsupported zip compression (${method}) for ${name}`);
    }
    candidates.push({ name: name.replace(/\\/g, "/"), data });
    offset = dataEnd;
  }

  if (candidates.length === 0) {
    throw new Error("Zip has no files");
  }

  const preferred =
    candidates.find(
      (c) =>
        c.name === STYLE_PACK_CSS_NAME ||
        c.name.endsWith(`/${STYLE_PACK_CSS_NAME}`)
    ) ??
    candidates.find((c) => c.name.toLowerCase().endsWith(".css"));

  if (!preferred) {
    throw new Error("Zip must contain styles.css (or any .css file)");
  }

  return new TextDecoder().decode(preferred.data);
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This browser cannot read compressed zip entries");
  }
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const stream = new Blob([copy.buffer]).stream().pipeThrough(
    new DecompressionStream("deflate-raw")
  );
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

/** Accept .zip style pack or plain .css text. */
export async function readStylePackFile(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".css") || file.type.includes("css") || file.type === "text/plain") {
    return file.text();
  }
  if (name.endsWith(".zip") || file.type.includes("zip")) {
    return readStylePackFromZip(await file.arrayBuffer());
  }
  // Try zip first, then text.
  try {
    return await readStylePackFromZip(await file.arrayBuffer());
  } catch {
    return file.text();
  }
}

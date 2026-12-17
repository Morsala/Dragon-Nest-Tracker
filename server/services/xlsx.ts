import path from 'node:path';
import { inflateRawSync } from 'node:zlib';

/** Строка листа Excel: номер строки (1-based) и значения ячеек по колонкам. */
export interface SheetRow {
  rowNumber: number;
  cells: string[];
}

export class XlsxError extends Error {}

const MAX_ENTRY_BYTES = 40 * 1024 * 1024;
const MAX_TOTAL_BYTES = 80 * 1024 * 1024;

function readZipEntries(buf: Buffer): Map<string, Buffer> {
  if (buf.length < 22) {
    throw new XlsxError('Файл не похож на книгу Excel (.xlsx)');
  }

  // Ищем конец центрального каталога (EOCD), комментарий может быть до 64 КБ.
  let eocd = -1;
  const min = Math.max(0, buf.length - 22 - 65535);
  for (let i = buf.length - 22; i >= min; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) {
    throw new XlsxError('Файл не похож на книгу Excel (.xlsx). Нужен формат .xlsx');
  }

  const totalEntries = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (totalEntries === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) {
    throw new XlsxError('Файл Excel слишком большой для импорта');
  }
  if (cdOffset + cdSize > buf.length) {
    throw new XlsxError('Файл Excel повреждён');
  }

  const entries = new Map<string, Buffer>();
  let pos = cdOffset;
  let totalUncompressed = 0;

  for (let index = 0; index < totalEntries; index += 1) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) {
      throw new XlsxError('Файл Excel повреждён');
    }
    const flags = buf.readUInt16LE(pos + 8);
    const method = buf.readUInt16LE(pos + 10);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const uncompressedSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    if (pos + 46 + nameLen > buf.length) {
      throw new XlsxError('Файл Excel повреждён');
    }
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;
    if (flags & 0x1) {
      throw new XlsxError('Файл Excel защищён паролем — снимите защиту и повторите импорт');
    }
    if (compressedSize > MAX_ENTRY_BYTES || uncompressedSize > MAX_ENTRY_BYTES) {
      throw new XlsxError('Файл Excel слишком большой для импорта');
    }
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new XlsxError('Файл Excel повреждён');
    }
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compressedSize > buf.length) {
      throw new XlsxError('Файл Excel повреждён');
    }
    const raw = buf.subarray(dataStart, dataStart + compressedSize);
    let data: Buffer;
    if (method === 0) {
      data = Buffer.from(raw);
    } else if (method === 8) {
      try {
        data = inflateRawSync(raw, { maxOutputLength: MAX_ENTRY_BYTES });
      } catch {
        throw new XlsxError('Не удалось распаковать файл Excel');
      }
    } else {
      throw new XlsxError('Неподдерживаемый способ сжатия в файле Excel');
    }
    totalUncompressed += data.length;
    if (totalUncompressed > MAX_TOTAL_BYTES) {
      throw new XlsxError('Файл Excel слишком большой для импорта');
    }
    entries.set(name.replace(/^\/+/, ''), data);
  }

  return entries;
}

function getEntry(entries: Map<string, Buffer>, name: string): Buffer | undefined {
  const direct = entries.get(name);
  if (direct) return direct;
  const lower = name.toLowerCase();
  for (const [key, value] of entries) {
    if (key.toLowerCase() === lower) return value;
  }
  return undefined;
}

function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (match, entity: string) => {
    switch (entity) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default:
        if (entity.startsWith('#x') || entity.startsWith('#X')) {
          const code = Number.parseInt(entity.slice(2), 16);
          return Number.isFinite(code) ? String.fromCodePoint(code) : match;
        }
        if (entity.startsWith('#')) {
          const code = Number.parseInt(entity.slice(1), 10);
          return Number.isFinite(code) ? String.fromCodePoint(code) : match;
        }
        return match;
    }
  });
}

/** Текст из фрагмента `<si>` или `<is>`: учитывает обычные и rich-text ячейки. */
function collectText(fragment: string): string {
  const cleaned = fragment.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  const parts: string[] = [];
  for (const match of cleaned.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) {
    parts.push(decodeXml(match[1] ?? ''));
  }
  return parts.join('');
}

function attr(tag: string, name: string): string | undefined {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = tag.match(new RegExp(`(?:^|\\s)${escaped}="([^"]*)"`));
  return match?.[1];
}

function columnIndex(letters: string): number {
  let value = 0;
  for (const char of letters.toUpperCase()) {
    value = value * 26 + (char.charCodeAt(0) - 64);
  }
  return value - 1;
}

function parseSharedStrings(entries: Map<string, Buffer>): string[] {
  const buf = getEntry(entries, 'xl/sharedStrings.xml');
  if (!buf) return [];
  const xml = buf.toString('utf8');
  const strings: string[] = [];
  for (const match of xml.matchAll(/<si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/si>)/g)) {
    strings.push(match[1] ? collectText(match[1]) : '');
  }
  return strings;
}

function resolveSheetPath(entries: Map<string, Buffer>): string {
  const workbook = getEntry(entries, 'xl/workbook.xml');
  const rels = getEntry(entries, 'xl/_rels/workbook.xml.rels');
  if (workbook && rels) {
    const workbookXml = workbook.toString('utf8');
    const sheetTag = workbookXml.match(/<sheet\b[^>]*>/)?.[0];
    const relId = sheetTag ? attr(sheetTag, 'r:id') ?? attr(sheetTag, 'id') : undefined;
    if (relId) {
      const relsXml = rels.toString('utf8');
      for (const match of relsXml.matchAll(/<Relationship\b[^>]*\/?>/g)) {
        const tag = match[0];
        if (attr(tag, 'Id') !== relId) continue;
        const target = attr(tag, 'Target');
        if (!target) continue;
        let candidate = target.replace(/\\/g, '/');
        candidate = candidate.startsWith('/')
          ? candidate.slice(1)
          : path.posix.normalize(`xl/${candidate}`);
        if (getEntry(entries, candidate)) return candidate;
      }
    }
  }

  const sheets = [...entries.keys()]
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (sheets.length > 0) return sheets[0];
  throw new XlsxError('В файле Excel не найден лист с данными');
}

function parseSheetXml(xml: string, shared: string[]): SheetRow[] {
  const rows: SheetRow[] = [];
  let lastRowNumber = 0;

  for (const rowMatch of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rowAttrs = rowMatch[1] ?? '';
    const rAttr = attr(rowAttrs, 'r');
    const rowNumber = rAttr && /^\d+$/.test(rAttr) ? Number(rAttr) : lastRowNumber + 1;
    lastRowNumber = rowNumber;
    const body = rowMatch[2] ?? '';
    if (!body) continue;

    const cells: string[] = [];
    let lastCol = -1;
    for (const cellMatch of body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const cellAttrs = cellMatch[1] ?? '';
      const cellBody = cellMatch[2] ?? '';
      const ref = attr(cellAttrs, 'r');
      let col = lastCol + 1;
      if (ref) {
        const letters = ref.match(/^[A-Za-z]+/)?.[0];
        if (letters) col = columnIndex(letters);
      }
      if (col < 0 || col >= 100) continue;
      lastCol = col;

      const type = attr(cellAttrs, 't') ?? '';
      let value = '';
      if (type === 'inlineStr') {
        value = collectText(cellBody);
      } else {
        const valueMatch = cellBody.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/);
        if (valueMatch) {
          const raw = decodeXml(valueMatch[1] ?? '');
          if (type === 's') {
            const index = Number.parseInt(raw, 10);
            value = Number.isInteger(index) && index >= 0 && index < shared.length ? shared[index] : '';
          } else if (type === 'b') {
            value = raw === '1' ? 'TRUE' : 'FALSE';
          } else {
            value = raw;
          }
        } else if (type === 'str') {
          value = collectText(cellBody);
        }
      }
      cells[col] = value;
    }

    rows.push({
      rowNumber,
      cells: Array.from({ length: cells.length }, (_, index) => cells[index] ?? ''),
    });
  }

  return rows;
}

/** Читает первый лист книги .xlsx в массив строк. Использует только встроенный zlib. */
export function parseXlsx(buffer: Buffer): SheetRow[] {
  const entries = readZipEntries(buffer);
  const shared = parseSharedStrings(entries);
  const sheetPath = resolveSheetPath(entries);
  const sheetBuf = getEntry(entries, sheetPath);
  if (!sheetBuf) throw new XlsxError('В файле Excel не найден лист с данными');
  return parseSheetXml(sheetBuf.toString('utf8'), shared);
}

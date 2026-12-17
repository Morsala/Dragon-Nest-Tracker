import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseXlsx, XlsxError } from '../server/services/xlsx';

interface ZipEntryInput {
  name: string;
  data: string | Buffer;
  deflate?: boolean;
}

/** Минимальный ZIP-писатель для тестовых .xlsx (без сжатия или deflate). */
function buildZip(entries: ZipEntryInput[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const raw = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8');
    const compressed = entry.deflate ? deflateRawSync(raw) : raw;
    const method = entry.deflate ? 8 : 0;

    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    locals.push(local, compressed);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centrals.push(central);

    offset += local.length + compressed.length;
  }

  const centralSize = centrals.reduce((sum, item) => sum + item.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, eocd]);
}

function makeWorkbook(sheetXml: string, sharedXml?: string): Buffer {
  const files: ZipEntryInput[] = [
    {
      name: 'xl/workbook.xml',
      data: `<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Лист1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    },
    { name: 'xl/worksheets/sheet1.xml', data: sheetXml, deflate: true },
  ];
  if (sharedXml) files.push({ name: 'xl/sharedStrings.xml', data: sharedXml });
  return buildZip(files);
}

describe('parseXlsx', () => {
  it('читает общие строки, inline-строки, числа, формулы и пропуски колонок', () => {
    const shared = `<?xml version="1.0"?><sst count="4" uniqueCount="4">
      <si><t>Логин</t></si>
      <si><t xml:space="preserve">  Иван &amp; Ко </t></si>
      <si><r><t>Rich</t></r><r><t xml:space="preserve"> Text</t></r></si>
      <si><t>&#1055;&#1088;&#1080;&#1074;&#1077;&#1090;</t></si>
    </sst>`;
    const sheet = `<?xml version="1.0"?><worksheet><sheetData>
      <row r="1">
        <c r="A1" t="s"><v>0</v></c>
        <c r="B1" t="s"><v>1</v></c>
        <c r="C1" t="s"><v>2</v></c>
        <c r="D1" t="s"><v>3</v></c>
      </row>
      <row r="3">
        <c r="B3" t="inlineStr"><is><t>mail@example.com</t></is></c>
        <c r="C3"><v>4821</v></c>
      </row>
      <row r="4">
        <c r="A4" t="str"><f>CONCAT("x","y")</f><v>xy</v></c>
      </row>
      <row r="5"/>
    </sheetData></worksheet>`;
    const rows = parseXlsx(makeWorkbook(sheet, shared));
    expect(rows.map((row) => row.rowNumber)).toEqual([1, 3, 4]);
    expect(rows[0].cells).toEqual(['Логин', '  Иван & Ко ', 'Rich Text', 'Привет']);
    expect(rows[1].cells).toEqual(['', 'mail@example.com', '4821']);
    expect(rows[2].cells).toEqual(['xy']);
  });

  it('работает с первым листом из workbook.xml, даже если файл листа называется иначе', () => {
    const files: ZipEntryInput[] = [
      {
        name: 'xl/workbook.xml',
        data: `<workbook xmlns:r="r"><sheets><sheet name="Данные" sheetId="1" r:id="rId9"/></sheets></workbook>`,
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        data: `<Relationships><Relationship Id="rId9" Type="worksheet" Target="/xl/worksheets/data.xml"/></Relationships>`,
      },
      {
        name: 'xl/worksheets/data.xml',
        data: `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Ок</t></is></c></row></sheetData></worksheet>`,
      },
    ];
    const rows = parseXlsx(buildZip(files));
    expect(rows).toEqual([{ rowNumber: 1, cells: ['Ок'] }]);
  });

  it('отклоняет файл, который не является .xlsx', () => {
    expect(() => parseXlsx(Buffer.from('not an excel file'))).toThrow(XlsxError);
    expect(() => parseXlsx(Buffer.alloc(0))).toThrow(XlsxError);
  });
});

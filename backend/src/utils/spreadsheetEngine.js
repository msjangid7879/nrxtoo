import zlib from 'node:zlib';

// Precompute CRC32 lookup table (IEEE 802.3)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export const crc32 = (buf) => {
  const data = Buffer.isBuffer(buf) ? buf : Buffer.from(buf || '');
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
};

const toDosTimeDate = (date = new Date()) => {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const year = Math.max(1980, d.getFullYear());
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hours = d.getHours();
  const mins = d.getMinutes();
  const secs = Math.floor(d.getSeconds() / 2);
  const dosTime = (hours << 11) | (mins << 5) | secs;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
};

/**
 * Builds a standard PKZIP archive Buffer from [{ name, data }].
 * Uses DEFLATE compression via Node built-in zlib.
 */
export const buildZipArchive = (entries = []) => {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const { dosTime, dosDate } = toDosTimeDate(new Date());

  for (const entry of entries) {
    const cleanName = String(entry?.name || 'file.bin').replace(/^\/+/, '');
    const nameBuf = Buffer.from(cleanName, 'utf8');
    const rawBuf = Buffer.isBuffer(entry?.data) ? entry.data : Buffer.from(String(entry?.data ?? ''), 'utf8');
    const compressedBuf = zlib.deflateRawSync(rawBuf);
    const useDeflate = compressedBuf.length < rawBuf.length;
    const payload = useDeflate ? compressedBuf : rawBuf;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(rawBuf);

    // Local File Header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed 2.0
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, payload);

    // Central Directory Header (46 bytes + name)
    const cdHeader = Buffer.alloc(46);
    cdHeader.writeUInt32LE(0x02014b50, 0);
    cdHeader.writeUInt16LE(20, 4); // version made by
    cdHeader.writeUInt16LE(20, 6); // version needed
    cdHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    cdHeader.writeUInt16LE(method, 10);
    cdHeader.writeUInt16LE(dosTime, 12);
    cdHeader.writeUInt16LE(dosDate, 14);
    cdHeader.writeUInt32LE(checksum, 16);
    cdHeader.writeUInt32LE(payload.length, 20);
    cdHeader.writeUInt32LE(rawBuf.length, 24);
    cdHeader.writeUInt16LE(nameBuf.length, 28);
    cdHeader.writeUInt16LE(0, 30); // extra len
    cdHeader.writeUInt16LE(0, 32); // comment len
    cdHeader.writeUInt16LE(0, 34); // disk number start
    cdHeader.writeUInt16LE(0, 36); // internal attrs
    cdHeader.writeUInt32LE(0, 38); // external attrs
    cdHeader.writeUInt32LE(offset, 42); // relative offset of local header

    centralParts.push(cdHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
};

/**
 * Parses a PKZIP archive Buffer into a Map<entryName, Buffer>.
 */
export const parseZipArchive = (input) => {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input || '');
  if (buf.length < 22) {
    throw new Error('Invalid ZIP/XLSX container: file too short.');
  }

  // Locate End of Central Directory (0x06054b50) from the end
  let eocdOffset = -1;
  const searchMin = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= searchMin; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP/XLSX archive: central directory signature missing.');
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  if (totalEntries > 512) {
    throw new Error('Archive exceeds maximum allowed internal file count (512).');
  }
  if (cdOffset + cdSize > buf.length) {
    throw new Error('Corrupt ZIP/XLSX archive: central directory out of bounds.');
  }

  const files = new Map();
  let ptr = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries; i += 1) {
    if (ptr + 46 > buf.length || buf.readUInt32LE(ptr) !== 0x02014b50) {
      throw new Error('Corrupt ZIP/XLSX central directory entry.');
    }
    const method = buf.readUInt16LE(ptr + 10);
    const compSize = buf.readUInt32LE(ptr + 20);
    const uncompSize = buf.readUInt32LE(ptr + 24);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localHeaderOffset = buf.readUInt32LE(ptr + 42);

    const fileName = buf.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    ptr += 46 + nameLen + extraLen + commentLen;

    if (fileName.endsWith('/')) continue;

    if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Corrupt ZIP local header for '${fileName}'.`);
    }
    const lhNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const lhExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const dataEnd = dataStart + compSize;

    if (dataEnd > buf.length) {
      throw new Error(`Truncated ZIP entry data for '${fileName}'.`);
    }
    totalUncompressed += uncompSize;
    if (totalUncompressed > 64 * 1024 * 1024) {
      throw new Error('Uncompressed XLSX size exceeds 64MB safety limit.');
    }

    const compressedSlice = buf.subarray(dataStart, dataEnd);
    let outBuf;
    if (method === 0) {
      outBuf = Buffer.from(compressedSlice);
    } else if (method === 8) {
      outBuf = zlib.inflateRawSync(compressedSlice);
    } else {
      throw new Error(`Unsupported ZIP compression method (${method}) in '${fileName}'.`);
    }
    files.set(fileName.replace(/^\/+/, ''), outBuf);
  }

  return files;
};

// =========================================================================
// XML & OOXML Spreadsheet Helpers
// =========================================================================

const escapeXml = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const unescapeXml = (val) =>
  String(val ?? '')
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9A-Fa-f]+);/gi, (_m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&');

export const indexToColLetters = (indexZeroBased) => {
  let n = Number(indexZeroBased) + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out || 'A';
};

export const colRefToIndex = (cellRef) => {
  const m = String(cellRef || '').match(/^([A-Za-z]+)/);
  if (!m) return -1;
  const letters = m[1].toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col - 1;
};

const sanitizeSheetName = (raw, usedSet) => {
  let base = String(raw || 'Sheet')
    .replace(/[\\/?*\[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31) || 'Sheet';
  let candidate = base;
  let i = 2;
  while (usedSet.has(candidate.toLowerCase())) {
    const suffix = ` (${i})`;
    candidate = `${base.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
    i += 1;
  }
  usedSet.add(candidate.toLowerCase());
  return candidate;
};

const formatCellXml = (val, rowIndexOneBased, colIndexZeroBased, styleId = 0) => {
  const ref = `${indexToColLetters(colIndexZeroBased)}${rowIndexOneBased}`;
  if (val === null || val === undefined || val === '') {
    return styleId ? `<c r="${ref}" s="${styleId}"/>` : '';
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return `<c r="${ref}"${styleId ? ` s="${styleId}"` : ''} t="n"><v>${val}</v></c>`;
  }
  if (typeof val === 'boolean') {
    return `<c r="${ref}"${styleId ? ` s="${styleId}"` : ''} t="b"><v>${val ? 1 : 0}</v></c>`;
  }
  const str = String(val);
  // Preserve leading whitespace when needed
  const preserve = /^\s|\s$/.test(str) ? ' xml:space="preserve"' : '';
  return `<c r="${ref}"${styleId ? ` s="${styleId}"` : ''} t="inlineStr"><is><t${preserve}>${escapeXml(str)}</t></is></c>`;
};

/**
 * Generates a multi-sheet .xlsx Buffer using SpreadsheetML OOXML.
 * Each sheet: {
 *   name: string,
 *   columns: Array<{ key?, header, required?, width? }>,
 *   rows: Array<Array<any> | Record<string, any>>,
 *   freezeTopRow?: boolean,
 *   validations?: Array<{ sqref, formula1, errorTitle?, errorPrompt? }>,
 * }
 */
export const buildXlsxBuffer = (sheetsInput = []) => {
  const usedNames = new Set();
  const sheets = (Array.isArray(sheetsInput) && sheetsInput.length > 0 ? sheetsInput : [{ name: 'Sheet1', columns: [], rows: [] }]).map(
    (s, idx) => ({
      id: idx + 1,
      rId: `rId${idx + 1}`,
      name: sanitizeSheetName(s?.name || `Sheet${idx + 1}`, usedNames),
      columns: Array.isArray(s?.columns) ? s.columns : [],
      rows: Array.isArray(s?.rows) ? s.rows : [],
      freezeTopRow: s?.freezeTopRow !== false,
      validations: Array.isArray(s?.validations) ? s.validations : [],
    })
  );

  const zipEntries = [];

  // 1. [Content_Types].xml
  const sheetOverrides = sheets
    .map(
      (s) =>
        `  <Override PartName="/xl/worksheets/sheet${s.id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('\n');

  zipEntries.push({
    name: '[Content_Types].xml',
    data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
${sheetOverrides}
</Types>`,
  });

  // 2. _rels/.rels
  zipEntries.push({
    name: '_rels/.rels',
    data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
  });

  // 3. xl/workbook.xml
  const workbookSheetsXml = sheets
    .map((s) => `    <sheet name="${escapeXml(s.name)}" sheetId="${s.id}" r:id="${s.rId}"/>`)
    .join('\n');

  zipEntries.push({
    name: 'xl/workbook.xml',
    data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
${workbookSheetsXml}
  </sheets>
</workbook>`,
  });

  // 4. xl/_rels/workbook.xml.rels
  const sheetRelsXml = sheets
    .map(
      (s) =>
        `  <Relationship Id="${s.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${s.id}.xml"/>`
    )
    .join('\n');
  const stylesRelId = `rId${sheets.length + 1}`;
  const stringsRelId = `rId${sheets.length + 2}`;

  zipEntries.push({
    name: 'xl/_rels/workbook.xml.rels',
    data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheetRelsXml}
  <Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="${stringsRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`,
  });

  // 5. xl/styles.xml (0: body, 1: normal header, 2: required* header, 3: wrapped note cell)
  zipEntries.push({
    name: 'xl/styles.xml',
    data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF1F2937"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF92400E"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF3F4F6"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><bottom style="thin"><color rgb="FFD1D5DB"/></bottom></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
  </cellXfs>
</styleSheet>`,
  });

  // 6. xl/sharedStrings.xml (empty sst; string cells use inlineStr for lossless ordering)
  zipEntries.push({
    name: 'xl/sharedStrings.xml',
    data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="0" uniqueCount="0"/>`,
  });

  // 7. xl/worksheets/sheetN.xml
  for (const sheet of sheets) {
    const colDefs = sheet.columns || [];
    const colsXml =
      colDefs.length > 0
        ? `  <cols>\n${colDefs
            .map(
              (c, idx) =>
                `    <col min="${idx + 1}" max="${idx + 1}" width="${Math.max(10, Math.min(60, Number(c.width || 18)))}" customWidth="1"/>`
            )
            .join('\n')}\n  </cols>\n`
        : '';

    const rowsXml = [];
    // Row 1: Headers
    if (colDefs.length > 0) {
      const headerCells = colDefs
        .map((c, colIdx) => {
          const baseHeader = String(c.header || c.key || `Col${colIdx + 1}`);
          const label = c.required && !baseHeader.endsWith('*') ? `${baseHeader}*` : baseHeader;
          return formatCellXml(label, 1, colIdx, c.required ? 2 : 1);
        })
        .filter(Boolean)
        .join('');
      rowsXml.push(`    <row r="1" ht="22" customHeight="1">${headerCells}</row>`);
    }

    // Data rows
    const startRowOffset = colDefs.length > 0 ? 2 : 1;
    for (let rIdx = 0; rIdx < sheet.rows.length; rIdx += 1) {
      const rowNum = startRowOffset + rIdx;
      const rowSrc = sheet.rows[rIdx];
      let arr;
      if (Array.isArray(rowSrc)) {
        arr = rowSrc;
      } else if (rowSrc && typeof rowSrc === 'object') {
        arr = colDefs.map((c) => (c.key ? rowSrc[c.key] : rowSrc[c.header]));
      } else {
        arr = [];
      }
      const cellsXml = arr
        .map((val, colIdx) => formatCellXml(val, rowNum, colIdx, 0))
        .filter(Boolean)
        .join('');
      if (cellsXml) {
        rowsXml.push(`    <row r="${rowNum}">${cellsXml}</row>`);
      }
    }

    const sheetViewXml = sheet.freezeTopRow
      ? `  <sheetViews>\n    <sheetView tabSelected="${sheet.id === 1 ? 1 : 0}" workbookViewId="0">\n      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>\n    </sheetView>\n  </sheetViews>\n`
      : '';

    const validList = sheet.validations.filter((v) => v && v.sqref && v.formula1);
    const dataValidationsXml =
      validList.length > 0
        ? `\n  <dataValidations count="${validList.length}">\n${validList
            .map(
              (v) =>
                `    <dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorStyle="warning" errorTitle="${escapeXml(v.errorTitle || 'Master Dropdown Notice')}" error="${escapeXml(v.errorPrompt || 'Select a valid value from Master Values.')}" sqref="${escapeXml(v.sqref)}">\n      <formula1>${escapeXml(v.formula1)}</formula1>\n    </dataValidation>`
            )
            .join('\n')}\n  </dataValidations>`
        : '';

    zipEntries.push({
      name: `xl/worksheets/sheet${sheet.id}.xml`,
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
${sheetViewXml}${colsXml}  <sheetData>
${rowsXml.join('\n')}
  </sheetData>${dataValidationsXml}
</worksheet>`,
    });
  }

  return buildZipArchive(zipEntries);
};

// =========================================================================
// OOXML .xlsx & RFC-4180 CSV Parsers
// =========================================================================

const parseSharedStringsXml = (xmlStr) => {
  if (!xmlStr) return [];
  const strings = [];
  const siMatches = xmlStr.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g);
  for (const m of siMatches) {
    const inner = m[1];
    const parts = [];
    const tMatches = inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g);
    for (const tm of tMatches) {
      parts.push(unescapeXml(tm[1]));
    }
    strings.push(parts.join(''));
  }
  return strings;
};

const parseWorkbookMetadata = (filesMap) => {
  const wbXml = filesMap.get('xl/workbook.xml')?.toString('utf8') || '';
  const relsXml = filesMap.get('xl/_rels/workbook.xml.rels')?.toString('utf8') || '';

  const relTargetById = new Map();
  for (const m of relsXml.matchAll(/<Relationship\b([^>]+?)\/?>(?:<\/Relationship>)?/g)) {
    const attrs = m[1];
    const id = attrs.match(/\bId="([^"]+)"/)?.[1];
    const target = attrs.match(/\bTarget="([^"]+)"/)?.[1];
    if (id && target) {
      const cleanTarget = target.startsWith('/') ? target.slice(1) : target.startsWith('xl/') ? target : `xl/${target}`;
      relTargetById.set(id, cleanTarget);
    }
  }

  const sheets = [];
  for (const m of wbXml.matchAll(/<sheet\b([^>]+?)\/?>(?:<\/sheet>)?/g)) {
    const attrs = m[1];
    const name = unescapeXml(attrs.match(/\bname="([^"]*)"/)?.[1] || 'Sheet');
    const rId = attrs.match(/\br:id="([^"]+)"/)?.[1];
    const target = rId ? relTargetById.get(rId) : null;
    if (target && filesMap.has(target)) {
      sheets.push({ name, target });
    }
  }

  if (sheets.length === 0) {
    // Fallback: collect worksheet xmls alphabetically
    for (const key of Array.from(filesMap.keys()).sort()) {
      if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(key)) {
        sheets.push({ name: key.split('/').pop().replace('.xml', ''), target: key });
      }
    }
  }

  return sheets;
};

const parseWorksheetRowsXml = (xmlStr, sharedStrings = []) => {
  const rows = [];
  const rowMatches = xmlStr.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g);
  for (const rm of rowMatches) {
    const rowBody = rm[1];
    const cells = [];
    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let fallbackColIdx = 0;

    for (const cm of rowBody.matchAll(cellRegex)) {
      const attrs = cm[1] || '';
      const body = cm[2] || '';
      const ref = attrs.match(/\br="([A-Za-z]+\d+)"/)?.[1] || '';
      const type = attrs.match(/\bt="([^"]+)"/)?.[1] || '';

      let colIdx = colRefToIndex(ref);
      if (colIdx < 0) colIdx = fallbackColIdx;
      fallbackColIdx = colIdx + 1;

      let value = '';
      if (type === 'inlineStr') {
        const tParts = [];
        for (const tm of body.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) {
          tParts.push(unescapeXml(tm[1]));
        }
        value = tParts.join('');
      } else if (type === 's') {
        const rawIdx = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        const sIdx = rawIdx !== undefined ? parseInt(rawIdx, 10) : -1;
        value = sIdx >= 0 && sIdx < sharedStrings.length ? sharedStrings[sIdx] : '';
      } else if (type === 'b') {
        const bv = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        value = bv === '1' || String(bv).toLowerCase() === 'true' ? 'TRUE' : 'FALSE';
      } else if (type === 'str' || type === 'e') {
        const sv = body.match(/<v>([\s\S]*?)<\/v>/)?.[1] || '';
        value = unescapeXml(sv);
      } else {
        const nv = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        if (nv !== undefined) {
          value = unescapeXml(nv);
        } else {
          // Sometimes Excel puts text inside <is><t> without explicit inlineStr
          const tParts = [];
          for (const tm of body.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) {
            tParts.push(unescapeXml(tm[1]));
          }
          value = tParts.join('');
        }
      }

      while (cells.length <= colIdx) cells.push('');
      cells[colIdx] = String(value ?? '').trim();
    }

    if (cells.some((c) => c !== '')) {
      rows.push(cells);
    }
  }
  return rows;
};

export const parseXlsxBuffer = (buffer, { preferredSheetName = 'Template' } = {}) => {
  const filesMap = parseZipArchive(buffer);
  const sharedStringsXml = filesMap.get('xl/sharedStrings.xml')?.toString('utf8') || '';
  const sharedStrings = parseSharedStringsXml(sharedStringsXml);
  const sheets = parseWorkbookMetadata(filesMap);

  if (sheets.length === 0) {
    throw new Error('No readable worksheets found inside XLSX workbook.');
  }

  let selected =
    sheets.find((s) => s.name.toLowerCase() === String(preferredSheetName || '').toLowerCase()) ||
    sheets.find((s) => !/^(field guide|master values)$/i.test(s.name)) ||
    sheets[0];

  const sheetXml = filesMap.get(selected.target)?.toString('utf8') || '';
  const rawRows = parseWorksheetRowsXml(sheetXml, sharedStrings);
  if (rawRows.length === 0) {
    return {
      sheetNames: sheets.map((s) => s.name),
      selectedSheet: selected.name,
      headers: [],
      rows: [],
    };
  }

  const headers = rawRows[0].map((h) => String(h || '').trim());
  const dataRows = rawRows.slice(1).map((cells, idx) => ({
    rowNumber: idx + 2,
    cells,
  }));

  return {
    sheetNames: sheets.map((s) => s.name),
    selectedSheet: selected.name,
    headers,
    rows: dataRows,
  };
};

// =========================================================================
// RFC-4180 CSV Builder & Parser
// =========================================================================

const csvEscapeCell = (val) => {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const buildCsvBuffer = (headers = [], rows = [], { includeBom = true } = {}) => {
  const lines = [];
  if (headers.length > 0) {
    lines.push(headers.map((h) => csvEscapeCell(h)).join(','));
  }
  for (const row of rows) {
    const arr = Array.isArray(row) ? row : headers.map((h) => row?.[h] ?? '');
    lines.push(arr.map((c) => csvEscapeCell(c)).join(','));
  }
  const body = lines.join('\r\n');
  return Buffer.from((includeBom ? '\uFEFF' : '') + body, 'utf8');
};

export const parseCsvBuffer = (input) => {
  let text = Buffer.isBuffer(input) ? input.toString('utf8') : String(input || '');
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  const parsedRows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((c) => c !== '')) parsedRows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c !== '')) parsedRows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c !== '')) {
    parsedRows.push(row);
  }

  if (parsedRows.length === 0) {
    return { headers: [], rows: [] };
  }
  const headers = parsedRows[0].map((h) => String(h || '').trim());
  const dataRows = parsedRows.slice(1).map((cells, idx) => ({
    rowNumber: idx + 2,
    cells,
  }));
  return { headers, rows: dataRows };
};

export const parseTabularFile = ({ buffer, filename = '', mimeType = '', preferredSheetName = 'Template' }) => {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || '');
  const lower = String(filename || '').toLowerCase();
  const isZipSig = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  const isXlsx =
    isZipSig ||
    lower.endsWith('.xlsx') ||
    String(mimeType || '').includes('spreadsheetml');

  if (isXlsx) {
    const parsed = parseXlsxBuffer(buf, { preferredSheetName });
    return { format: 'xlsx', ...parsed };
  }

  const parsedCsv = parseCsvBuffer(buf);
  return {
    format: 'csv',
    sheetNames: ['CSV'],
    selectedSheet: 'CSV',
    ...parsedCsv,
  };
};

export default {
  crc32,
  buildZipArchive,
  parseZipArchive,
  buildXlsxBuffer,
  parseXlsxBuffer,
  buildCsvBuffer,
  parseCsvBuffer,
  parseTabularFile,
  indexToColLetters,
  colRefToIndex,
};

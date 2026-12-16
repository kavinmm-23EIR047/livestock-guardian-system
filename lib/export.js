// Downloads for every table and report. Heavy libraries load only when used.
const save = (blob, name) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10e3);
};
const fileName = (title, ext) => `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${new Date().toLocaleDateString('en-CA')}.${ext}`;
const text = (v) => (v === undefined || v === null ? '' : String(v));

// Text starting with = + - @ would run as a formula when the file is opened in Excel.
const safe = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) && !/^[+-]?[\d\s.-]+$/.test(v) ? `'${v}` : text(v));
const csvCell = (v) => { const s = safe(v); return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };

export function toCsv(title, columns, rows) {
  const lines = [columns.map((c) => csvCell(c.label)), ...rows.map((r) => columns.map((c) => csvCell(r[c.key])))];
  save(new Blob(['﻿', lines.map((l) => l.join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), fileName(title, 'csv'));
}

const sheetData = (columns, rows) => [
  columns.map((c) => ({ value: c.label, fontWeight: 'bold', backgroundColor: '#E4F3EA' })),
  ...rows.map((r) => columns.map((c) => {
    const v = r[c.key];
    if (v === undefined || v === null || v === '') return null;
    return typeof v === 'number' ? { value: v, type: Number } : { value: String(v), type: String };
  })),
];
const sheetLook = (columns) => ({ columns: columns.map((c) => ({ width: c.width || Math.max(12, Math.min(40, c.label.length + 4)) })), stickyRowsCount: 1 });

export async function toExcel(title, columns, rows) {
  const { default: write } = await import('write-excel-file/browser');
  save(await write(sheetData(columns, rows), sheetLook(columns)).toBlob(), fileName(title, 'xlsx'));
}

/** One file with several sheets: [{ sheet, columns, rows }]. */
export async function toWorkbook(title, sheets) {
  const { default: write } = await import('write-excel-file/browser');
  save(await write(sheets.map(({ sheet, columns, rows }) => ({ sheet, data: sheetData(columns, rows), ...sheetLook(columns) }))).toBlob(), fileName(title, 'xlsx'));
}

export async function toPdf(title, columns, rows, { subtitle = '', summary = [] } = {}) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait' });
  const latin = (v) => text(v).replaceAll('₹', 'Rs. '); // built-in PDF fonts have no rupee sign
  doc.setFontSize(16).text(latin(title), 14, 16);
  doc.setFontSize(10).setTextColor(90);
  const head = [subtitle, summary.map(([k, v]) => `${k}: ${v}`).join('   ')].filter(Boolean);
  head.forEach((l, i) => doc.text(latin(l), 14, 23 + i * 5));
  autoTable(doc, {
    startY: 25 + head.length * 5, head: [columns.map((c) => latin(c.label))], body: rows.map((r) => columns.map((c) => latin(r[c.key]))),
    styles: { fontSize: 8, cellPadding: 1.8 }, headStyles: { fillColor: [11, 31, 58] }, alternateRowStyles: { fillColor: [241, 244, 247] },
    didDrawPage: () => doc.setFontSize(8).text(`Livestock Guardian, page ${doc.getNumberOfPages()}`, 14, doc.internal.pageSize.getHeight() - 8),
  });
  doc.save(fileName(title, 'pdf'));
}

/** Reads the first sheet of a CSV or Excel file into objects keyed by the header row. */
export async function readTable(file) {
  let rows;
  if (/\.csv$/i.test(file.name)) rows = parseCsv(await file.text());
  else if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import('read-excel-file/browser');
    rows = (await readSheet(file)).map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : c)));
  } else throw new Error('Choose a .csv or .xlsx file.');
  const [head, ...body] = rows.filter((r) => r.some((c) => c !== null && c !== ''));
  if (!head || !body.length) throw new Error('The file needs a header row and at least one animal.');
  return body.map((r) => Object.fromEntries(head.map((h, i) => [String(h ?? '').trim(), typeof r[i] === 'string' ? r[i].trim() : r[i] ?? ''])));
}

export function parseCsv(input) {
  const rows = [[]];
  let cell = '', quoted = false;
  const s = input.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      rows.at(-1).push(cell); cell = ''; rows.push([]);
    } else cell += c;
  }
  rows.at(-1).push(cell);
  return rows;
}

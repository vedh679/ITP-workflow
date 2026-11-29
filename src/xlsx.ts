// A small .xlsx writer: text cells, a few styles and column widths, zipped without compression.

export interface XlsxCell { text: string; style?: 'title' | 'head' | 'cell' | 'plain' }
export interface XlsxSheet { name: string; rows: XlsxCell[][] }

const STYLE = { plain: 0, title: 1, head: 2, cell: 3 } as const

const xml = (s: string) => s
  // characters XML does not allow
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
  .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

const colName = (i: number): string => (i >= 26 ? colName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))

/** Excel sheet names: 31 characters at most, no []:*?/\ and no repeats */
function sheetNames(names: string[]) {
  const used = new Set<string>()
  return names.map((raw) => {
    const base = raw.replace(/[[\]:*?/\\]/g, ' ').replace(/^'+|'+$/g, '').trim() || 'Sheet'
    let name = base.slice(0, 31)
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 31 - ` (${n})`.length)} (${n})`
    used.add(name.toLowerCase())
    return name
  })
}

function sheetXml(sheet: XlsxSheet) {
  const widths: number[] = []
  sheet.rows.forEach((row) => row.forEach((c, i) => {
    // titles and notes may run across empty columns, so they don't set widths
    if (c.style === 'title' || c.style === 'plain') return
    const longest = Math.max(...c.text.split('\n').map((l) => l.length))
    widths[i] = Math.max(widths[i] ?? 10, Math.min(60, longest + 3))
  }))
  // the sheet is as wide as its widest table, and at least wide enough to read a paragraph
  const count = Math.max(2, widths.length, ...sheet.rows.map((r) => r.length))
  const all = Array.from({ length: count }, (_, i) => widths[i] ?? 10)
  all[0] = Math.max(all[0], sheet.rows.some((r) => r.length === 2) ? 24 : all[0])
  const spare = 90 - all.reduce((n, w) => n + w, 0)
  if (spare > 0) all[count - 1] += spare
  const total = all.reduce((n, w) => n + w, 0)

  // a line of plain text runs across the whole sheet and wraps there
  const merged: string[] = []
  const rows = sheet.rows.map((row, r) => {
    const paragraph = row.length === 1 && (row[0].style ?? 'plain') === 'plain'
    let height = ''
    if (paragraph) {
      merged.push(`<mergeCell ref="A${r + 1}:${colName(count - 1)}${r + 1}"/>`)
      const lines = row[0].text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / total)), 0)
      if (lines > 1) height = ` ht="${Math.min(409, lines * 15)}" customHeight="1"`
    }
    return `<row r="${r + 1}"${height}>${row.map((c, i) =>
      `<c r="${colName(i)}${r + 1}" s="${STYLE[c.style ?? 'plain']}" t="inlineStr"><is><t xml:space="preserve">${xml(c.text.slice(0, 32767))}</t></is></c>`).join('')}</row>`
  }).join('')
  const cols = all.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')
  return `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><cols>${cols}</cols><sheetData>${rows}</sheetData>${merged.length ? `<mergeCells count="${merged.length}">${merged.join('')}</mergeCells>` : ''}<pageSetup orientation="landscape" paperSize="9" fitToHeight="0"/></worksheet>`
}

const STYLES = `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDEDED"/></patternFill></fill></fills>
<borders count="2"><border/><border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom></border></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="4">
<xf fontId="0" fillId="0" borderId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf fontId="1" fillId="0" borderId="0" applyFont="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf fontId="2" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf fontId="0" fillId="0" borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
</cellXfs>
</styleSheet>`

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (data: Uint8Array) => (data.reduce((c, b) => CRC[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0

function zip(files: [string, string][]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder()
  const u16 = (n: number) => [n & 255, (n >> 8) & 255]
  const u32 = (n: number) => [...u16(n & 0xffff), ...u16(n >>> 16)]
  const parts: Uint8Array[] = []
  const directory: Uint8Array[] = []
  let offset = 0
  for (const [path, content] of files) {
    const name = enc.encode(path)
    const data = enc.encode(content)
    // version, flags (UTF-8 names), stored, time, date (1 Jan 1980), crc, sizes, name length, extra length
    const meta = [...u16(20), ...u16(0x800), ...u16(0), ...u16(0), ...u16(33), ...u32(crc32(data)), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)]
    const local = new Uint8Array([...u32(0x04034b50), ...meta])
    directory.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...meta, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), name)
    parts.push(local, name, data)
    offset += local.length + name.length + data.length
  }
  const size = directory.reduce((n, p) => n + p.length, 0)
  const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(size), ...u32(offset), ...u16(0)])
  const all = [...parts, ...directory, end]
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0))
  all.reduce((at, p) => { out.set(p, at); return at + p.length }, 0)
  return out
}

export function buildXlsx(sheets: XlsxSheet[]): Uint8Array<ArrayBuffer> {
  const names = sheetNames(sheets.map((s) => s.name))
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  const office = 'application/vnd.openxmlformats-officedocument.spreadsheetml'
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const files: [string, string][] = [
    ['[Content_Types].xml', `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${office}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${office}.styles+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${office}.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${names.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ...sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ]
  return zip(files.map(([p, c]) => [p, head + c]))
}

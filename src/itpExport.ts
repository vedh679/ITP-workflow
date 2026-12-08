// Exporting one ITP. The chosen content is first gathered into plain sections,
// then written out either as a printable page (PDF) or as an Excel workbook, so both always match.
import { tableRows } from './components/DocumentView'
import { afterPhotos, beforePhotos } from './inspections'
import { itpState, STATE_LABEL } from './itpStatus'
import { buildXlsx, type XlsxCell, type XlsxSheet } from './xlsx'
import type { AppUser, ChecklistAttachment, DocBlock, Task } from './types'

export interface ItpExportOptions {
  plan: boolean
  details: boolean
  checklistIds: string[]
  inspectionIds: string[]
  workflow: boolean
  attachments: boolean   // checklist attachments and snag photos
  history: boolean       // snag change history and inspection activity
}

type Part =
  | { kind: 'heading'; text: string }
  | { kind: 'text'; text: string }
  | { kind: 'table'; columns?: string[]; rows: string[][] }   // without columns: label / value pairs
  | { kind: 'images'; label: string; images: { src: string; name: string }[] }

export interface ExportSection { title: string; sheet: string; parts: Part[] }

const date = (iso?: string) => iso ? new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
const dateTime = (iso?: string) => iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—'
const isImage = (a: ChecklistAttachment) => a.mimeType.startsWith('image/')
const images = (label: string, list: ChecklistAttachment[]): Part[] =>
  list.length ? [{ kind: 'images', label, images: list.map((a) => ({ src: a.dataUrl, name: a.name })) }] : []

function planParts(blocks: DocBlock[], values: Record<string, string>): Part[] {
  return blocks.flatMap((b): Part[] => {
    if (b.type === 'heading') return [{ kind: 'heading', text: b.text ?? '' }]
    if (b.type === 'paragraph') return [{ kind: 'text', text: b.text ?? '' }]
    if (b.type === 'field') {
      const raw = values[b.id] ?? ''
      return [{ kind: 'table', rows: [[b.label || 'Untitled field', raw ? (b.fieldType === 'date' ? date(raw) : raw) : '—']] }]
    }
    return [
      ...(b.label ? [{ kind: 'text' as const, text: b.label }] : []),
      { kind: 'table', columns: b.columns ?? [], rows: tableRows(b, values[b.id]) },
    ]
  })
}

export function itpSections(task: Task, members: AppUser[], options: ItpExportOptions): ExportSection[] {
  const nameOf = (email?: string) => email ? members.find((m) => m.email === email)?.name ?? email : '—'
  const sections: ExportSection[] = []

  if (options.plan && task.itp) {
    const { itp } = task
    sections.push({
      title: 'Inspection & Test Plan', sheet: 'ITP Plan',
      parts: [
        { kind: 'text', text: `Based on ${itp.templateRef} · ${itp.templateTitle} (v${itp.templateVersion})${itp.updatedAt ? ` · last updated by ${itp.updatedBy} on ${dateTime(itp.updatedAt)}` : ''}` },
        ...planParts(itp.blocks, itp.fieldValues),
      ],
    })
  }

  if (options.details) {
    sections.push({
      title: 'ITP details', sheet: 'Details',
      parts: [{ kind: 'table', rows: [
        ['ITP name', task.name], ['Description', task.description || '—'], ['Location', task.location || '—'],
        ['Due date', date(task.dueDate)], ['Responsible person', nameOf(task.assignedTo)], ['Status', STATE_LABEL[itpState(task)]],
        ['Checklists', String(task.checklists.length)], ['Inspections', String((task.inspections ?? []).length)], ['Created', date(task.createdAt)],
      ] }],
    })
  }

  for (const cl of task.checklists.filter((c) => options.checklistIds.includes(c.id))) {
    const done = cl.items.filter((i) => i.completed).length
    const files = cl.attachments ?? []
    sections.push({
      title: `Checklist: ${cl.templateName}`, sheet: cl.templateName,
      parts: [
        { kind: 'text', text: `Assigned to ${nameOf(cl.assignedTo)} · ${done} of ${cl.items.length} items complete` },
        { kind: 'table', columns: ['#', 'Check', 'Status'], rows: cl.items.map((i, n) => [String(n + 1), i.text, i.completed ? 'Done' : 'Pending']) },
        { kind: 'heading', text: 'Sign-off' },
        { kind: 'text', text: cl.signature ? `Signed by ${cl.signature.name} on ${dateTime(cl.signature.date)}` : cl.requiresSignature ? 'Signature not yet provided' : 'No signature required' },
        ...(cl.signature?.image ? [{ kind: 'images' as const, label: 'Signature', images: [{ src: cl.signature.image, name: cl.signature.name }] }] : []),
        ...(options.attachments && files.length ? [
          { kind: 'heading' as const, text: 'Attachments' },
          { kind: 'table' as const, columns: ['File'], rows: files.map((a) => [a.name]) },
          ...images('Photos', files.filter(isImage)),
        ] : []),
      ],
    })
  }

  for (const insp of (task.inspections ?? []).filter((i) => options.inspectionIds.includes(i.id))) {
    const parts: Part[] = [
      { kind: 'table', rows: [
        ['Type', insp.type], ['Date', date(insp.date)], ['Inspected by', nameOf(insp.inspectedBy)], ['Location', insp.location || '—'],
        ['Notes', insp.notes || '—'], ['Status', insp.status === 'completed' ? `Completed ${date(insp.completedAt)}` : 'Open'],
      ] },
      { kind: 'heading', text: 'Issues / snags' },
      insp.issues.length === 0 ? { kind: 'text', text: 'No issues or snags recorded.' } : {
        kind: 'table',
        columns: ['#', 'Title', 'Description', 'Severity', 'Status', 'Location', 'Assigned to', 'Due', 'Raised', 'Closed', 'Resolution'],
        rows: insp.issues.map((i, n) => [
          String(n + 1), i.title, i.description || '—', i.severity, i.status, i.location || '—', nameOf(i.assignedTo), date(i.dueDate),
          `${i.raisedBy} · ${dateTime(i.raisedAt)}`, i.status === 'closed' ? `${i.closedBy} · ${dateTime(i.closedAt)}` : '—', i.closeNote || '—',
        ]),
      },
    ]
    if (options.attachments) insp.issues.forEach((i, n) => parts.push(
      ...images(`Snag ${n + 1} before: ${i.title}`, beforePhotos(i)),
      ...images(`Snag ${n + 1} after: ${i.title}`, afterPhotos(i)),
    ))
    if (options.history) {
      const rows = [
        ...(insp.log ?? []).map((l) => [l.at, l.by, 'Inspection', l.summary]),
        ...insp.issues.flatMap((i, n) => (i.history ?? []).map((h) => [h.at, h.by, `Snag ${n + 1}`,
          [h.summary, ...(h.changes ?? []).map((c) => `${c.field}: ${c.from} → ${c.to}`), ...(h.note ? [`Note: ${h.note}`] : [])].join('\n')])),
      ].sort((a, b) => a[0].localeCompare(b[0]))
      if (rows.length) parts.push(
        { kind: 'heading', text: 'Change history' },
        { kind: 'table', columns: ['When', 'Who', 'On', 'What'], rows: rows.map(([at, ...rest]) => [dateTime(at), ...rest]) },
      )
    }
    sections.push({ title: `Inspection: ${insp.title}`, sheet: insp.title, parts })
  }

  const run = task.workflowRun
  if (options.workflow && run) {
    sections.push({
      title: `Workflow history: ${run.workflowName}`, sheet: 'Workflow',
      parts: [{ kind: 'table', columns: ['When', 'Step', 'Outcome', 'By', 'Note'], rows: run.log.map((l) => [dateTime(l.at), l.label, l.outcome, l.by, l.note ?? '']) }],
    })
  }

  return sections
}

// ── PDF (printable page) ──────────────────────────────────────────
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const multiline = (s: string) => esc(s).replace(/\n/g, '<br/>')

function partHtml(p: Part): string {
  if (p.kind === 'heading') return `<h3>${esc(p.text)}</h3>`
  if (p.kind === 'text') return `<p>${multiline(p.text)}</p>`
  if (p.kind === 'images') return `<p class="label">${esc(p.label)}</p><div class="photos">${p.images.map((i) => `<figure><img src="${esc(i.src)}"/><figcaption>${esc(i.name)}</figcaption></figure>`).join('')}</div>`
  const head = p.columns ? `<thead><tr>${p.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>` : ''
  const body = p.rows.map((r) => `<tr>${r.map((c, i) => `<td${!p.columns && i === 0 ? ' class="key"' : ''}>${multiline(c)}</td>`).join('')}</tr>`).join('')
  return `<table class="${p.columns ? (p.columns.length > 6 ? 'wide' : '') : 'pairs'}">${head}<tbody>${body}</tbody></table>`
}

export function itpHtml(task: Task, sections: ExportSection[], exportedBy: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"/><title>${esc(task.name)}</title><style>
    body{font-family:system-ui,-apple-system,sans-serif;color:#1e293b;padding:32px;max-width:860px;margin:0 auto;font-size:13px}
    h1{font-size:22px;margin:0 0 4px} h2{font-size:15px;margin:28px 0 10px;border-bottom:2px solid #e2e8f0;padding-bottom:6px;break-after:avoid} h3{font-size:13px;margin:16px 0 6px;break-after:avoid}
    .muted{color:#64748b} .label{font-size:11px;font-weight:700;text-transform:uppercase;color:#475569;margin:12px 0 4px}
    table{border-collapse:collapse;width:100%;margin:6px 0} td,th{border:1px solid #e2e8f0;padding:5px 8px;text-align:left;vertical-align:top;font-size:12px;overflow-wrap:anywhere}
    th{background:#f8fafc;font-size:11px;color:#475569} tr{break-inside:avoid} .pairs{table-layout:fixed} .pairs td.key{width:200px;background:#f8fafc;font-weight:600;color:#475569} .wide td,.wide th{font-size:9.5px;padding:3px 4px;overflow-wrap:break-word}
    .photos{display:flex;gap:10px;flex-wrap:wrap} figure{margin:0;break-inside:avoid} img{max-width:250px;max-height:190px;border:1px solid #e2e8f0;border-radius:6px} figcaption{font-size:10px;color:#64748b}
    @page{margin:14mm} @media print{body{padding:0}}
  </style></head><body>
    <p class="muted" style="margin:0 0 6px;text-transform:uppercase;letter-spacing:.06em;font-size:11px">Inspection &amp; Test Plan</p>
    <h1>${esc(task.name)}</h1>
    <p class="muted">Exported ${esc(dateTime(new Date().toISOString()))} by ${esc(exportedBy)}</p>
    ${sections.map((s) => `<h2>${esc(s.title)}</h2>${s.parts.map(partHtml).join('')}`).join('')}
  </body></html>`
}

// ── Excel: one worksheet per section ──────────────────────────────
export function itpSheets(task: Task, sections: ExportSection[], exportedBy: string): XlsxSheet[] {
  return sections.map((s) => {
    const rows: XlsxCell[][] = [
      [{ text: s.title, style: 'title' }],
      [{ text: `${task.name} · exported ${dateTime(new Date().toISOString())} by ${exportedBy}` }],
      [],
    ]
    let previous: Part['kind'] | undefined
    for (const p of s.parts) {
      if (p.kind === 'images') continue   // pictures are only in the PDF; their file names are listed in the tables
      if (p.kind === 'heading') rows.push([], [{ text: p.text, style: 'head' }])
      else if (p.kind === 'text') rows.push([{ text: p.text }])
      else {
        if (previous === 'table') rows.push([])
        if (p.columns) rows.push(p.columns.map((text) => ({ text, style: 'head' })))
        rows.push(...p.rows.map((r) => r.map((text, i): XlsxCell => ({ text, style: !p.columns && i === 0 ? 'head' : 'cell' }))))
      }
      previous = p.kind
    }
    return { name: s.sheet, rows }
  })
}

const fileName = (task: Task, ext: string) => `${task.name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'ITP'}.${ext}`

export function exportItpExcel(task: Task, sections: ExportSection[], exportedBy: string) {
  const blob = new Blob([buildXlsx(itpSheets(task, sections, exportedBy))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = fileName(task, 'xlsx')
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

/** Opens the printable page and the print dialog, where "Save as PDF" is chosen. False if the pop-up was blocked. */
export function exportItpPdf(task: Task, sections: ExportSection[], exportedBy: string): boolean {
  const win = window.open('', '_blank')
  if (!win) return false
  win.document.write(itpHtml(task, sections, exportedBy))
  win.document.close()
  win.focus()
  setTimeout(() => win.print(), 600)   // wait for pictures to render
  return true
}

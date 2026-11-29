import { useState, type ReactNode } from 'react'
import { useAppStore } from '../store'
import { exportItpExcel, exportItpPdf, itpSections } from '../itpExport'
import type { Task } from '../types'

function Check({ checked, onChange, label, note, indent }: { checked: boolean; onChange: () => void; label: ReactNode; note?: string; indent?: boolean }) {
  return (
    <label className={`flex items-center gap-3 py-1.5 cursor-pointer ${indent ? 'pl-7' : ''}`}>
      <input type="checkbox" checked={checked} onChange={onChange} className="w-4 h-4 accent-coral flex-shrink-0" />
      <span className="text-sm text-slate-200 flex-1 min-w-0 truncate">{label}</span>
      {note && <span className="text-xs text-slate-500 flex-shrink-0">{note}</span>}
    </label>
  )
}

// A tick box for a group that ticks or clears every item in it, with the items listed under it
function Group({ title, items, selected, onChange }: { title: string; items: { id: string; label: string; note: string }[]; selected: string[]; onChange: (ids: string[]) => void }) {
  if (items.length === 0) return <p className="text-sm text-slate-500 py-1.5 pl-7">No {title.toLowerCase()} on this ITP</p>
  const all = selected.length === items.length
  return (
    <div>
      <label className="flex items-center gap-3 py-1.5 cursor-pointer">
        <input type="checkbox" checked={all} ref={(el) => { if (el) el.indeterminate = !all && selected.length > 0 }}
          onChange={() => onChange(all ? [] : items.map((i) => i.id))} className="w-4 h-4 accent-coral flex-shrink-0" />
        <span className="text-sm font-semibold text-ink flex-1">{title}</span>
        <span className="text-xs text-slate-500">{selected.length} of {items.length}</span>
      </label>
      {items.map((i) => (
        <Check key={i.id} indent label={i.label} note={i.note} checked={selected.includes(i.id)}
          onChange={() => onChange(selected.includes(i.id) ? selected.filter((x) => x !== i.id) : [...selected, i.id])} />
      ))}
    </div>
  )
}

export default function ExportItpModal({ task, onClose }: { task: Task; onClose: () => void }) {
  const { members, currentUser } = useAppStore()
  const inspections = task.inspections ?? []
  const [format, setFormat] = useState<'pdf' | 'xlsx'>('pdf')
  const [plan, setPlan] = useState(!!task.itp)
  const [details, setDetails] = useState(true)
  const [checklistIds, setChecklistIds] = useState(task.checklists.map((c) => c.id))
  const [inspectionIds, setInspectionIds] = useState(inspections.map((i) => i.id))
  const [workflow, setWorkflow] = useState(false)
  const [attachments, setAttachments] = useState(true)
  const [history, setHistory] = useState(false)
  const [blocked, setBlocked] = useState(false)

  const nothing = !plan && !details && !workflow && checklistIds.length === 0 && inspectionIds.length === 0

  const run = () => {
    const sections = itpSections(task, members, { plan, details, checklistIds, inspectionIds, workflow, attachments, history })
    const by = currentUser?.name ?? 'Unknown'
    if (format === 'xlsx') exportItpExcel(task, sections, by)
    else if (!exportItpPdf(task, sections, by)) { setBlocked(true); return }
    onClose()
  }

  const heading = 'text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5'
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div role="dialog" aria-label="Export ITP" className="bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl w-full max-w-md max-h-full flex flex-col">
        <div className="px-6 py-5 border-b border-slate-800">
          <h2 className="text-base font-bold text-ink">Export ITP</h2>
          <p className="text-xs text-slate-500 truncate">{task.name}</p>
        </div>

        <div className="px-6 py-5 space-y-5 overflow-y-auto">
          <div>
            <p className={heading}>Format</p>
            <div className="grid grid-cols-2 gap-2">
              {([['pdf', 'PDF', 'To read, print or send'], ['xlsx', 'Excel', 'To sort or work on']] as const).map(([id, label, note]) => (
                <button key={id} onClick={() => setFormat(id)} aria-pressed={format === id}
                  className={`text-left rounded-2xl border px-3 py-2.5 transition-colors ${format === id ? 'bg-coral-tint border-coral' : 'border-slate-700 hover:border-slate-500'}`}>
                  <span className="block text-sm font-semibold text-ink">{label}</span>
                  <span className="block text-xs text-slate-500">{note}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className={heading}>Include</p>
            {task.itp && <Check label="Inspection & test plan document" checked={plan} onChange={() => setPlan(!plan)} />}
            <Check label="ITP details" checked={details} onChange={() => setDetails(!details)} />
            <Group title="Checklists" selected={checklistIds} onChange={setChecklistIds}
              items={task.checklists.map((c) => ({ id: c.id, label: c.templateName, note: `${c.items.filter((i) => i.completed).length}/${c.items.length} done` }))} />
            <Group title="Inspections" selected={inspectionIds} onChange={setInspectionIds}
              items={inspections.map((i) => ({ id: i.id, label: i.title, note: `${i.issues.length} snag${i.issues.length === 1 ? '' : 's'}` }))} />
            {task.workflowRun && <Check label="Workflow history" checked={workflow} onChange={() => setWorkflow(!workflow)} />}
          </div>

          <div>
            <p className={heading}>Extra detail</p>
            <Check label="Attachments and snag photos" note={format === 'xlsx' ? 'File names only' : undefined} checked={attachments} onChange={() => setAttachments(!attachments)} />
            <Check label="Snag change history" checked={history} onChange={() => setHistory(!history)} />
          </div>

          <p className="text-xs text-slate-500">
            {format === 'pdf' ? 'Opens the print window; choose "Save as PDF".' : 'Downloads a workbook with one sheet for each item included.'} Only saved entries are exported.
          </p>
          {blocked && <p className="text-xs rounded-xl bg-amber-50 text-amber-700 px-3 py-2">The browser blocked the new window. Allow pop-ups for this site, then export again.</p>}
        </div>

        <div className="flex gap-3 px-6 py-5 border-t border-slate-800">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-full border border-slate-700 text-slate-300 hover:bg-slate-800 text-sm font-medium transition-colors">Cancel</button>
          <button onClick={run} disabled={nothing} className="flex-1 py-2.5 rounded-full bg-ink hover:bg-ink-soft disabled:opacity-40 text-white text-sm font-bold transition-colors">
            Export {format === 'pdf' ? 'PDF' : 'Excel'}
          </button>
        </div>
      </div>
    </div>
  )
}

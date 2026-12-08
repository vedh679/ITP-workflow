// The Checklists and Inspections tabs of an ITP: one row per item, the whole row opens it
import { useAppStore } from '../store'
import { INSPECTION_COLOR } from '../inspections'
import { isChecklistComplete } from '../workflow'
import type { Task } from '../types'

const row = 'w-full flex items-center gap-4 text-left rounded-2xl border border-slate-700 px-4 py-3 mb-2 hover:border-ink transition-colors'
const add = 'w-full rounded-2xl border-2 border-dashed border-slate-700 py-3 text-sm font-semibold text-slate-500 hover:border-coral hover:text-coral-dark'
const chip = 'text-xs font-semibold rounded-full px-2.5 py-0.5 whitespace-nowrap'

interface Props { task: Task; onOpen: (id: string) => void; onAdd?: () => void }

export function ChecklistRows({ task, onOpen, onAdd }: Props) {
  const members = useAppStore((s) => s.members)
  const nameOf = (email?: string) => members.find((m) => m.email === email)?.name ?? email ?? 'Unassigned'
  return (
    <div>
      {task.checklists.length === 0 && <p className="text-sm text-slate-500 mb-3">No checklists on this ITP yet.</p>}
      {task.checklists.map((c) => {
        const done = c.items.filter((i) => i.completed).length
        const complete = isChecklistComplete(c)
        return (
          <button key={c.id} onClick={() => onOpen(c.id)} className={row}>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-semibold text-ink">{c.templateName}</span>
              <span className="block text-xs text-slate-500">{nameOf(c.assignedTo)} · {done} of {c.items.length} checks{c.requiresSignature ? (c.signature ? ` · signed by ${c.signature.name}` : ' · needs signature') : ''}</span>
            </span>
            <span className="hidden sm:block w-24 h-1.5 rounded-full bg-slate-800 overflow-hidden"><span className="block h-full bg-ink" style={{ width: `${c.items.length ? (done / c.items.length) * 100 : 0}%` }} /></span>
            <span className={`${chip} ${complete ? 'bg-green-50 text-green-700' : done ? 'bg-sky-50 text-sky-800' : 'bg-slate-800 text-slate-400'}`}>{complete ? 'Done' : done ? 'In progress' : 'Not started'}</span>
          </button>
        )
      })}
      {onAdd && <button onClick={onAdd} className={add}>+ Add checklist</button>}
    </div>
  )
}

export function InspectionRows({ task, onOpen, onAdd }: Props) {
  const members = useAppStore((s) => s.members)
  const inspections = task.inspections ?? []
  return (
    <div>
      {inspections.length === 0 && <p className="text-sm text-slate-500 mb-3">No inspections recorded on this ITP yet.</p>}
      {inspections.map((i) => {
        const open = i.issues.filter((x) => x.status !== 'closed').length
        return (
          <button key={i.id} onClick={() => onOpen(i.id)} className={row}>
            <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: INSPECTION_COLOR[i.type] }} />
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-semibold text-ink">{i.title}</span>
              <span className="block text-xs text-slate-500">{i.type} · {new Date(i.date + 'T00:00:00').toLocaleDateString()} · {members.find((m) => m.email === i.inspectedBy)?.name ?? i.inspectedBy}{i.status === 'completed' ? ' · inspection completed' : ''}</span>
            </span>
            <span className={`${chip} ${open ? 'bg-amber-50 text-amber-700' : 'bg-green-50 text-green-700'}`}>{open ? `${open} open snag${open === 1 ? '' : 's'}` : 'No open snags'}</span>
          </button>
        )
      })}
      {onAdd && <button onClick={onAdd} className={add}>+ Add inspection</button>}
    </div>
  )
}

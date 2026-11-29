import { useState, useEffect } from 'react'
import type { Task, AppUser } from '../types'
import { can } from '../access'
import { useAppStore } from '../store'
import MemberPicker from './MemberPicker'
import ItpDetail from './ItpDetail'
import ExportItpModal from './ExportItpModal'
import { INSPECTION_COLOR } from './TaskMindMap'

type Sheet = 'itp' | 'details' | 'checklists' | 'inspections'

interface Props {
  task: Task
  members: AppUser[]
  onOpenChecklist: (id: string) => void
  onOpenInspection: (id: string) => void
}

// ── Shared helpers ────────────────────────────────────────────────
function nameOf(email: string | undefined, members: AppUser[]) {
  if (!email) return '—'
  return members.find((m) => m.email === email)?.name ?? email
}

function fmtDate(iso: string | undefined) {
  if (!iso) return '—'
  return new Date(iso + (iso.includes('T') ? '' : 'T00:00:00'))
    .toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

// ── Shared table primitives ───────────────────────────────────────
function Th({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <th className={`sticky top-0 z-10 px-3 py-2.5 text-left text-xs font-bold text-slate-400 uppercase tracking-wide bg-slate-800 border-b border-r border-slate-700 whitespace-nowrap ${className}`}>
      {children}
    </th>
  )
}

function Td({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <td className={`px-3 py-2.5 text-sm text-slate-300 border-b border-r border-slate-800/80 ${className}`}>
      {children}
    </td>
  )
}

function RowNum({ n }: { n: number }) {
  return (
    <td className="sticky left-0 z-10 px-2 py-2.5 text-xs text-slate-600 text-right border-b border-r border-slate-800 bg-slate-900 select-none w-9 font-mono">
      {n}
    </td>
  )
}

function StatusBadge({ value }: { value: string }) {
  const map: Record<string, string> = {
    'completed': 'bg-green-900/50 text-green-400 border-green-800',
    'in-progress': 'bg-blue-900/50 text-blue-400 border-blue-800',
    'open': 'bg-blue-900/50 text-blue-400 border-blue-800',
    'pending': 'bg-slate-800 text-slate-400 border-slate-700',
  }
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold border ${map[value] ?? 'bg-slate-800 text-slate-400'}`}>
      {value}
    </span>
  )
}

// ── Reusable label ────────────────────────────────────────────────
function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">{children}</p>
  )
}

// ── Sheet 1 — ITP editable form ───────────────────────────────────
function ITPSheet({ task, members, canEdit }: { task: Task; members: AppUser[]; canEdit: boolean }) {
  const updateTask = useAppStore((s) => s.updateTask)

  const [name, setName]             = useState(task.name)
  const [description, setDescription] = useState(task.description ?? '')
  const [location, setLocation]     = useState(task.location ?? '')
  const [dueDate, setDueDate]       = useState(task.dueDate ?? '')
  const [assignedTo, setAssignedTo] = useState(task.assignedTo ?? '')
  const [status, setStatus]         = useState(task.status)

  // Keep local state in sync when a different task is selected
  useEffect(() => {
    setName(task.name)
    setDescription(task.description ?? '')
    setLocation(task.location ?? '')
    setDueDate(task.dueDate ?? '')
    setAssignedTo(task.assignedTo ?? '')
    setStatus(task.status)
  }, [task.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-save on blur for text fields
  const save = (patch: Partial<Task>) => updateTask({ ...task, ...patch })

  // Derived read-only stats
  const totalItems = task.checklists.reduce((s, cl) => s + cl.items.length, 0)
  const doneItems  = task.checklists.reduce((s, cl) => s + cl.items.filter((i) => i.completed).length, 0)
  const doneLists  = task.checklists.filter((cl) =>
    cl.items.length > 0 && cl.items.every((i) => i.completed) &&
    (!cl.requiresSignature || !!cl.signature)
  ).length
  const pct = totalItems > 0 ? Math.round(doneItems / totalItems * 100) : 0

  const inputCls = 'w-full bg-transparent text-slate-100 placeholder-slate-600 rounded-lg px-3 py-2 border border-slate-800 hover:border-slate-600 focus:border-blue-500 focus:outline-none text-sm transition-colors'

  return (
    <div className="overflow-y-auto h-full">
      {/* without "Create & edit ITPs" the details are view-only */}
      <fieldset disabled={!canEdit} className="max-w-2xl mx-auto px-8 py-8 space-y-6 disabled:opacity-80">

        {/* Task name */}
        <div>
          <FieldLabel>ITP Name</FieldLabel>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && save({ name: name.trim() })}
            placeholder="ITP name…"
            className={inputCls + ' text-base font-semibold'}
          />
        </div>

        {/* Description */}
        <div>
          <FieldLabel>Description</FieldLabel>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={() => save({ description })}
            placeholder="Brief description…"
            rows={3}
            className={inputCls + ' resize-none'}
          />
        </div>

        {/* Location + Due date */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <FieldLabel>Location</FieldLabel>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              onBlur={() => save({ location })}
              placeholder="e.g. Site B, Level 2"
              className={inputCls}
            />
          </div>
          <div>
            <FieldLabel>Due Date</FieldLabel>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => { setDueDate(e.target.value); save({ dueDate: e.target.value }) }}
              className={inputCls + ' [color-scheme:dark]'}
            />
          </div>
        </div>

        {/* Status */}
        <div>
          <FieldLabel>Status</FieldLabel>
          <div className="flex gap-2">
            {(['pending', 'in-progress', 'completed'] as Task['status'][]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => { setStatus(s); save({ status: s }) }}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                  status === s
                    ? s === 'completed' ? 'bg-green-900/60 text-green-400 border-green-700'
                      : s === 'in-progress' ? 'bg-blue-900/60 text-blue-400 border-blue-700'
                      : 'bg-slate-700 text-slate-300 border-slate-600'
                    : 'bg-transparent text-slate-600 border-slate-800 hover:border-slate-600 hover:text-slate-400'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Responsible person */}
        <div>
          <FieldLabel>Responsible Person</FieldLabel>
          <MemberPicker
            members={members}
            value={assignedTo}
            onChange={(email) => { setAssignedTo(email); save({ assignedTo: email }) }}
            placeholder="Search by name…"
          />
        </div>

        {/* Divider */}
        <div className="border-t border-slate-800" />

        {/* Read-only stats */}
        <div>
          <FieldLabel>Progress</FieldLabel>
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Checklists', value: `${doneLists} / ${task.checklists.length}` },
              { label: 'Items done', value: `${doneItems} / ${totalItems}` },
              { label: '% Complete', value: `${pct}%` },
            ].map(({ label, value }) => (
              <div key={label} className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-3">
                <p className="text-xs text-slate-500 mb-1">{label}</p>
                <p className="text-lg font-bold text-ink">{value}</p>
              </div>
            ))}
          </div>
          {totalItems > 0 && (
            <div className="mt-3 h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${pct === 100 ? 'bg-green-500' : 'bg-blue-500'}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          )}
        </div>

        {/* Created (read-only) */}
        <div>
          <FieldLabel>Created</FieldLabel>
          <p className="text-sm text-slate-500 px-3 py-2">{fmtDate(task.createdAt)}</p>
        </div>

        {/* Bottom padding */}
        <div className="h-4" />

      </fieldset>
    </div>
  )
}

// ── Sheet 2 — Checklists ─────────────────────────────────────────
function ChecklistsSheet({ task, members, onOpen }: { task: Task; members: AppUser[]; onOpen: (id: string) => void }) {
  if (task.checklists.length === 0) {
    return <EmptySheet message="No checklists attached to this ITP." />
  }

  return (
    <div className="overflow-auto h-full">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className="sticky top-0 left-0 z-20 px-2 w-9 bg-slate-800 border-b border-r border-slate-700" />
            <Th>#</Th>
            <Th>Checklist Name</Th>
            <Th>Assigned To</Th>
            <Th>Items Done</Th>
            <Th>Total Items</Th>
            <Th>Progress</Th>
            <Th>Sig. Required</Th>
            <Th>Signed By</Th>
            <Th>Signed Date</Th>
            <Th>Attachments</Th>
            <Th>Status</Th>
            <Th> </Th>
          </tr>
        </thead>
        <tbody>
          {task.checklists.map((cl, idx) => {
            const done = cl.items.filter((i) => i.completed).length
            const total = cl.items.length
            const pct = total > 0 ? Math.round(done / total * 100) : 0
            const isSigned = !!cl.signature
            const isComplete = done === total && total > 0 && (!cl.requiresSignature || isSigned)
            const status = isComplete ? 'completed' : done > 0 ? 'in-progress' : 'pending'

            return (
              <tr key={cl.id} onClick={() => onOpen(cl.id)} title="Open this checklist" className={`cursor-pointer hover:bg-slate-800 ${idx % 2 === 0 ? 'bg-slate-950' : 'bg-slate-900/40'}`}>
                <RowNum n={idx + 1} />
                <Td className="text-slate-500 font-mono text-xs">{String(idx + 1).padStart(2, '0')}</Td>
                <Td className="font-medium text-ink whitespace-nowrap">{cl.templateName}</Td>
                <Td className="whitespace-nowrap">{nameOf(cl.assignedTo, members)}</Td>
                <Td className="text-center">{done}</Td>
                <Td className="text-center">{total}</Td>
                <Td>
                  <div className="flex items-center gap-2" style={{ minWidth: 100 }}>
                    <div className="flex-1 h-1.5 bg-slate-700 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${pct === 100 ? 'bg-green-500' : 'bg-blue-500'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-xs w-8 text-right">{pct}%</span>
                  </div>
                </Td>
                <Td className="text-center">
                  {cl.requiresSignature
                    ? <span className="text-amber-400 text-xs font-semibold">Yes</span>
                    : <span className="text-slate-600 text-xs">No</span>}
                </Td>
                <Td className="whitespace-nowrap">{isSigned ? cl.signature!.name : '—'}</Td>
                <Td className="whitespace-nowrap text-xs">{isSigned ? fmtDate(cl.signature!.date.split('T')[0]) : '—'}</Td>
                <Td className="text-center">{(cl.attachments ?? []).length || '—'}</Td>
                <Td><StatusBadge value={status} /></Td>
                <Td className="text-xs font-semibold text-coral-dark whitespace-nowrap">Open ›</Td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}


// ── Sheet 3 — Inspections ────────────────────────────────────────
function InspectionsSheet({ task, members, onOpen }: { task: Task; members: AppUser[]; onOpen: (id: string) => void }) {
  const inspections = task.inspections ?? []
  if (inspections.length === 0) {
    return <EmptySheet message="No inspections recorded for this ITP." />
  }

  return (
    <div className="overflow-auto h-full">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className="sticky top-0 left-0 z-20 px-2 w-9 bg-slate-800 border-b border-r border-slate-700" />
            <Th>#</Th>
            <Th>Type</Th>
            <Th>Inspection</Th>
            <Th>Date</Th>
            <Th>Inspected By</Th>
            <Th>Location</Th>
            <Th>Issues</Th>
            <Th>Open</Th>
            <Th>Closed</Th>
            <Th>Completed On</Th>
            <Th>Status</Th>
            <Th> </Th>
          </tr>
        </thead>
        <tbody>
          {inspections.map((insp, idx) => {
            const open = insp.issues.filter((i) => i.status !== 'closed').length
            return (
              <tr key={insp.id} onClick={() => onOpen(insp.id)} title="Open this inspection" className={`cursor-pointer hover:bg-slate-800 ${idx % 2 === 0 ? 'bg-slate-950' : 'bg-slate-900/40'}`}>
                <RowNum n={idx + 1} />
                <Td className="text-slate-500 font-mono text-xs">{String(idx + 1).padStart(2, '0')}</Td>
                <Td className="whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: INSPECTION_COLOR[insp.type] }} />{insp.type}
                  </span>
                </Td>
                <Td className="font-medium text-ink whitespace-nowrap">{insp.title}</Td>
                <Td className="whitespace-nowrap text-xs">{fmtDate(insp.date)}</Td>
                <Td className="whitespace-nowrap">{nameOf(insp.inspectedBy, members)}</Td>
                <Td className="whitespace-nowrap">{insp.location || '—'}</Td>
                <Td className="text-center">{insp.issues.length}</Td>
                <Td className="text-center">{open > 0 ? <span className="text-amber-400 font-semibold">{open}</span> : 0}</Td>
                <Td className="text-center">{insp.issues.length - open}</Td>
                <Td className="whitespace-nowrap text-xs">{insp.completedAt ? fmtDate(insp.completedAt.split('T')[0]) : '—'}</Td>
                <Td><StatusBadge value={insp.status === 'completed' ? 'completed' : 'open'} /></Td>
                <Td className="text-xs font-semibold text-coral-dark whitespace-nowrap">Open ›</Td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function EmptySheet({ message }: { message: string }) {
  return (
    <div className="flex items-center justify-center h-full">
      <p className="text-slate-600 text-sm">{message}</p>
    </div>
  )
}

// ── Root component ────────────────────────────────────────────────
const SHEETS: { id: Sheet; label: string; icon: React.ReactNode }[] = [
  {
    id: 'itp',
    label: 'ITP',
    icon: (
      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
          d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
      </svg>
    ),
  },
  {
    id: 'details',
    label: 'Details',
    icon: (
      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h10" />
      </svg>
    ),
  },
  {
    id: 'checklists',
    label: 'Checklists',
    icon: (
      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
          d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
      </svg>
    ),
  },
  {
    id: 'inspections',
    label: 'Inspections',
    icon: (
      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M11 18a7 7 0 100-14 7 7 0 000 14z" />
      </svg>
    ),
  },
]

export default function TaskTableView({ task, members, onOpenChecklist, onOpenInspection }: Props) {
  const currentUser = useAppStore((s) => s.currentUser)
  const updateTask = useAppStore((s) => s.updateTask)
  const project = useAppStore((s) => s.projects.find((p) => p.id === task.projectId))
  const canManage = can(currentUser, project, 'itp.edit')
  const [sheet, setSheet] = useState<Sheet>('itp')
  const [showExport, setShowExport] = useState(false)

  return (
    <div className="flex flex-col h-full bg-slate-950">
      {/* Sheet tabs */}
      <div className="flex-shrink-0 flex items-center gap-1 px-4 pt-3 border-b border-slate-800 bg-slate-900">
        {SHEETS.map((s) => (
          <button
            key={s.id}
            onClick={() => setSheet(s.id)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-t-lg text-sm font-medium transition-all border-t border-l border-r -mb-px ${
              sheet === s.id
                ? 'bg-slate-950 border-slate-700 text-ink'
                : 'bg-transparent border-transparent text-slate-500 hover:text-slate-300'
            }`}
          >
            {s.icon}
            {s.label}
          </button>
        ))}

        {/* Right side: row counts + export button */}
        <div className="ml-auto pb-2 flex items-center gap-3">
          <span className="text-xs text-slate-600">
            {sheet === 'details' && '9 fields'}
            {sheet === 'inspections' && `${(task.inspections ?? []).length} row${(task.inspections ?? []).length !== 1 ? 's' : ''} · 11 columns`}
            {sheet === 'checklists' && `${task.checklists.length} row${task.checklists.length !== 1 ? 's' : ''} · 12 columns`}
          </span>

          <button
            onClick={() => setShowExport(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 4v12m0 0l-4-4m4 4l4-4" />
            </svg>
            Export ITP
          </button>
        </div>
      </div>

      {/* Table area */}
      <div className="flex-1 overflow-hidden">
        {sheet === 'itp' && (task.itp
          ? <ItpDetail key={task.id} task={task} itp={task.itp} canEdit={canManage} canFill={can(currentUser, project, 'itp.fill')} onSave={(itp) => updateTask({ ...task, itp })} />
          : <p className="p-8 text-sm text-slate-500">This ITP has no inspection and test plan document. The BMS library had no published ITP template when it was created.</p>)}
        {sheet === 'details'    && <ITPSheet        task={task} members={members} canEdit={canManage} />}
        {sheet === 'checklists' && <ChecklistsSheet task={task} members={members} onOpen={onOpenChecklist} />}
        {sheet === 'inspections' && <InspectionsSheet task={task} members={members} onOpen={onOpenInspection} />}
      </div>

      {showExport && <ExportItpModal task={task} onClose={() => setShowExport(false)} />}
    </div>
  )
}

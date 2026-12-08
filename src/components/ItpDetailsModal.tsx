import { useState } from 'react'
import { useAppStore } from '../store'
import MemberPicker from './MemberPicker'
import type { Task } from '../types'

const field = 'w-full mt-1 rounded-xl border border-slate-700 bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:border-coral'
const label = 'block text-xs font-semibold text-slate-500'

// The ITP's own details. Status is not here: it is worked out from the work.
export default function ItpDetailsModal({ task, onClose }: { task: Task; onClose: () => void }) {
  const { members, updateTask } = useAppStore()
  const [draft, setDraft] = useState({ name: task.name, description: task.description, location: task.location, dueDate: task.dueDate, assignedTo: task.assignedTo })
  const set = (patch: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...patch }))

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div role="dialog" aria-label="Edit details" className="w-full max-w-md max-h-full overflow-y-auto rounded-3xl bg-slate-900 p-6 space-y-3 shadow-2xl">
        <h2 className="text-base font-bold text-ink">Edit details</h2>
        <label className={label}>ITP name<input className={field} value={draft.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label className={label}>Description<textarea rows={3} className={field} value={draft.description} onChange={(e) => set({ description: e.target.value })} /></label>
        <label className={label}>Location<input className={field} value={draft.location} onChange={(e) => set({ location: e.target.value })} /></label>
        <label className={label}>Due date<input type="date" className={field} value={draft.dueDate} onChange={(e) => set({ dueDate: e.target.value })} /></label>
        <MemberPicker members={members.filter((m) => m.role !== 'it' && m.projectIds.includes(task.projectId))} value={draft.assignedTo}
          onChange={(assignedTo) => set({ assignedTo })} label="Responsible person" placeholder="Search by name…" />
        <p className="text-xs text-slate-500">Created {new Date(task.createdAt).toLocaleDateString()}</p>
        <div className="flex gap-3 pt-1">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-full border border-slate-700 text-slate-300 text-sm font-medium">Cancel</button>
          <button disabled={!draft.name.trim()} onClick={() => { updateTask({ ...task, ...draft, name: draft.name.trim() }); onClose() }}
            className="flex-1 py-2.5 rounded-full bg-ink text-white text-sm font-bold disabled:opacity-40">Save details</button>
        </div>
      </div>
    </div>
  )
}

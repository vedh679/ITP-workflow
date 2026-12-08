import { useState } from 'react'
import { useAppStore } from '../store'
import { can } from '../access'
import { itpState, waitingFor } from '../itpStatus'
import type { Task } from '../types'

interface Props {
  tasks: Task[]
  selectedId: string | null
  onSelect: (id: string) => void
  onNew?: () => void          // given only to people who may create ITPs
  className: string
}

const fmt = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

// The project's ITPs as a work list: what needs someone first, finished work last
export default function ItpList({ tasks, selectedId, onSelect, onNew, className }: Props) {
  const { currentUser, members, workflows, projects, currentProjectId } = useAppStore()
  const [search, setSearch] = useState('')
  const [mine, setMine] = useState(false)
  const canRun = can(currentUser, projects.find((p) => p.id === currentProjectId), 'workflow.run')

  const rows = tasks
    .map((task) => ({ task, state: itpState(task), why: currentUser ? waitingFor(task, currentUser, members, workflows, canRun) : '' }))
    .filter((r) => r.task.name.toLowerCase().includes(search.toLowerCase()) && (!mine || r.task.assignedTo === currentUser?.email || r.why))
  const needs = (r: (typeof rows)[number]) => r.state !== 'done' && (r.state === 'overdue' || !!r.why)
  const groups = [
    { title: 'Needs action', rows: rows.filter(needs) },
    { title: 'Open', rows: rows.filter((r) => r.state !== 'done' && !needs(r)) },
    { title: 'Done', rows: rows.filter((r) => r.state === 'done') },
  ].filter((g) => g.rows.length)
  const seg = (on: boolean) => `flex-1 rounded-full py-1.5 text-xs font-semibold ${on ? 'bg-white text-ink shadow-sm' : 'text-slate-500'}`

  return (
    <aside className={`flex-col min-h-0 w-full md:w-72 flex-shrink-0 md:border-r border-slate-800 bg-slate-900 ${className}`}>
      <div className="p-3 space-y-2">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search ITPs…" aria-label="Search ITPs"
          className="w-full bg-white text-ink placeholder-slate-500 text-sm rounded-xl px-3 py-2 border border-slate-700 focus:outline-none focus:border-coral" />
        <div className="flex bg-slate-800 rounded-full p-0.5">
          <button onClick={() => setMine(false)} aria-pressed={!mine} className={seg(!mine)}>All</button>
          <button onClick={() => setMine(true)} aria-pressed={mine} className={seg(mine)}>My work</button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-3 pb-3">
        {groups.length === 0 && <p className="text-slate-500 text-xs text-center py-8">No ITPs found</p>}
        {groups.map((g) => (
          <section key={g.title}>
            <h2 className="px-1 pt-3 pb-1.5 text-[11px] font-bold uppercase tracking-widest text-slate-500">{g.title} ({g.rows.length})</h2>
            {g.rows.map(({ task, state, why }) => (
              <button key={task.id} onClick={() => onSelect(task.id)}
                className={`w-full text-left rounded-2xl border px-3 py-2.5 mb-1 ${selectedId === task.id ? 'bg-white border-ink' : 'border-transparent hover:bg-white'}`}>
                <span className="block text-sm font-semibold text-ink">{task.name}</span>
                <span className="flex items-center gap-2 mt-1 text-xs text-slate-500">
                  {state === 'overdue' && <span className="rounded-full bg-red-50 text-red-700 px-2 py-0.5 font-semibold">Overdue</span>}
                  {task.dueDate ? `Due ${fmt(task.dueDate)}` : 'No due date'}
                </span>
                {why && <span className="block mt-1 text-xs font-semibold text-amber-700">{why}</span>}
              </button>
            ))}
          </section>
        ))}
      </div>
      {onNew && <button onClick={onNew} className="m-3 rounded-2xl border border-dashed border-slate-700 py-2.5 text-sm font-semibold text-slate-500 hover:text-ink">+ New ITP</button>}
    </aside>
  )
}

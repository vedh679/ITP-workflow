import { useState } from 'react'
import { useAppStore } from '../store'
import { uid } from '../inspections'
import { applyWorkflow, buildWorkflow, lockedSteps, stepsOf, workflowOf } from '../workflow'
import type { FlowStep, Task } from '../types'

const blank = (): FlowStep => ({ id: uid('step'), kind: 'task', label: '', assignee: '' })
const fresh = (steps: FlowStep[]) => steps.map((s) => ({ ...s, id: uid('step') }))
const field = 'w-full min-w-0 rounded-xl border border-slate-700 bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:border-coral'
const mini = 'rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 disabled:opacity-30'

// The project manager sets up the workflow for one ITP: from a saved or standard process, or from nothing
export default function WorkflowEditor({ task, onClose }: { task: Task; onClose: () => void }) {
  const { workflows, projectWorkflows, templates, members, updateTask, saveProjectWorkflow, deleteProjectWorkflow } = useAppStore()
  const current = workflowOf(task, workflows)
  const saved = projectWorkflows.filter((w) => w.projectId === task.projectId)
  const team = members.filter((m) => m.role !== 'it' && m.projectIds.includes(task.projectId))

  const [steps, setSteps] = useState<FlowStep[]>(() => current ? stepsOf(current) : [blank()])
  const [name, setName] = useState(current?.name ?? '')
  const [source, setSource] = useState('')
  const [reuse, setReuse] = useState(false)
  const [locked] = useState(() => current ? lockedSteps(task, stepsOf(current)) : 0)
  const started = !!task.workflowRun && locked > 0

  const choose = (key: string) => {
    setSource(key)
    const mine = saved.find((w) => w.id === key)
    const standard = workflows.find((w) => w.id === key)
    if (mine) { setSteps(fresh(mine.steps)); setName(mine.name) }
    else if (standard) { setSteps(fresh(stepsOf(standard))); setName(standard.name) }
    else if (key === 'blank') { setSteps([blank()]); setName('') }
  }
  const change = (i: number, patch: Partial<FlowStep>) => setSteps(steps.map((s, n) => n === i ? { ...s, ...patch } : s))
  const move = (i: number, to: number) => setSteps(steps.map((s, n) => n === i ? steps[to] : n === to ? steps[i] : s))

  const problem = steps.length === 0 ? 'Add at least one step.'
    : steps.some((s) => !s.label.trim()) ? 'Name every step.'
    : steps.some((s) => s.kind === 'checklist' && !templates.some((t) => t.id === s.checklistTemplateId)) ? 'Choose a checklist for each checklist step.'
    : reuse && !name.trim() ? 'Name the workflow to save it for reuse.' : ''

  const save = () => {
    const title = name.trim() || `${task.name} workflow`
    updateTask(applyWorkflow(task, buildWorkflow(uid('wf'), title, steps, members), templates, workflows))
    if (reuse) saveProjectWorkflow({ id: uid('saved'), projectId: task.projectId, name: title, steps })
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div role="dialog" aria-label="Workflow" className="w-full max-w-md bg-slate-900 h-full flex flex-col shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-800">
          <h2 className="text-base font-bold text-ink">{current ? 'Edit workflow' : 'Assign workflow'}</h2>
          <p className="text-xs text-slate-500 truncate">For this ITP only: {task.name}</p>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {started ? <p className="text-xs text-slate-500">Completed steps are locked.</p> : (
            <label className="block text-xs font-semibold text-slate-500">Start from
              <select className={`${field} mt-1`} value={source} onChange={(e) => choose(e.target.value)}>
                <option value="">Choose…</option>
                {saved.length > 0 && <optgroup label="Saved on this project">{saved.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</optgroup>}
                <optgroup label="Standard processes">{workflows.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</optgroup>
                <option value="blank">Blank</option>
              </select>
            </label>
          )}
          {saved.some((w) => w.id === source) && (
            <button onClick={() => { deleteProjectWorkflow(source); setSource('') }} className="text-xs font-semibold text-red-600 hover:underline">Delete this saved workflow</button>
          )}

          {steps.map((s, i) => i < locked ? (
            <p key={s.id} className="rounded-2xl bg-slate-800 px-3 py-2.5 text-sm text-slate-400">{i + 1}. {s.label} · done</p>
          ) : (
            <fieldset key={s.id} className="rounded-2xl border border-slate-700 p-3 space-y-2">
              <input className={field} aria-label={`Step ${i + 1} name`} placeholder={`Step ${i + 1} name`} value={s.label} onChange={(e) => change(i, { label: e.target.value })} />
              <div className="grid grid-cols-2 gap-2">
                <select className={field} aria-label={`Step ${i + 1} type`} value={s.kind} onChange={(e) => change(i, { kind: e.target.value as FlowStep['kind'], assignee: s.assignee === 'client' ? '' : s.assignee })}>
                  <option value="task">Task</option><option value="checklist">Checklist</option><option value="approval">Approval</option>
                </select>
                <select className={field} aria-label={`Step ${i + 1} assigned to`} value={s.assignee} onChange={(e) => change(i, { assignee: e.target.value })}>
                  <option value="">{s.kind === 'approval' ? 'Project manager' : 'ITP responsible person'}</option>
                  {s.kind === 'approval' && <option value="client">Client</option>}
                  {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </div>
              {s.kind === 'checklist' && (
                <select className={field} aria-label={`Step ${i + 1} checklist`} value={s.checklistTemplateId ?? ''}
                  onChange={(e) => change(i, { checklistTemplateId: e.target.value, label: s.label || templates.find((t) => t.id === e.target.value)?.name || '' })}>
                  <option value="">Choose a checklist from the BMS library…</option>
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              )}
              {s.kind === 'approval' && <p className="text-xs text-slate-500">If rejected, the ITP goes back one step.</p>}
              <div className="flex gap-2">
                <button type="button" className={mini} disabled={i <= locked} onClick={() => move(i, i - 1)} aria-label={`Move step ${i + 1} up`}>↑</button>
                <button type="button" className={mini} disabled={i === steps.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move step ${i + 1} down`}>↓</button>
                <button type="button" className={mini} onClick={() => setSteps(steps.filter((_, n) => n !== i))}>Remove</button>
              </div>
            </fieldset>
          ))}
          <button onClick={() => setSteps([...steps, blank()])} className="w-full rounded-2xl border-2 border-dashed border-slate-700 py-2.5 text-sm font-semibold text-slate-500">+ Add step</button>

          <label className="block text-xs font-semibold text-slate-500">Workflow name
            <input className={`${field} mt-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Concrete pours" />
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-200">
            <input type="checkbox" className="w-4 h-4 accent-coral" checked={reuse} onChange={(e) => setReuse(e.target.checked)} />
            Save to reuse on other ITPs in this project
          </label>
        </div>

        <div className="px-5 py-4 border-t border-slate-800">
          {problem && <p className="text-xs text-slate-500 mb-2">{problem}</p>}
          <div className="flex gap-3">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-full border border-slate-700 text-slate-300 text-sm font-medium">Cancel</button>
            <button onClick={save} disabled={!!problem} className="flex-1 py-2.5 rounded-full bg-ink text-white text-sm font-bold disabled:opacity-40">Save workflow</button>
          </div>
        </div>
      </div>
    </div>
  )
}

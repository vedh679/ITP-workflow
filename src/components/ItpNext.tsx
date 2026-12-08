import { useState } from 'react'
import { useAppStore } from '../store'
import { KIND_META } from './WorkflowFlow'
import { canActOnStep, completeStep, initiateLabel, initiateStep, isClientApproval, workflowOf } from '../workflow'
import { can } from '../access'
import { itpState } from '../itpStatus'
import type { Task } from '../types'

interface Props {
  task: Task
  onOpenChecklist: (checklistId: string) => void
  onEditWorkflow: () => void
}

// The one "what happens next" line of an ITP, with the actions for whoever has to do it
export default function ItpNext({ task, onOpenChecklist, onEditWorkflow }: Props) {
  const { workflows, templates, members, currentUser, updateTask } = useAppStore()
  const [note, setNote] = useState('')
  const project = useAppStore((s) => s.projects.find((p) => p.id === task.projectId))
  const manager = can(currentUser, project, 'workflow.run')
  const run = task.workflowRun
  const box = 'mt-4 rounded-2xl border px-4 py-3 flex items-center gap-4 flex-wrap'
  const btn = 'px-4 py-2 rounded-full text-sm font-semibold transition-colors'

  const message = (title: string, text: string, tone = 'border-slate-700') => (
    <div className={`${box} ${tone}`}><div className="flex-1 min-w-[200px]"><p className="text-sm font-bold text-ink">{title}</p><p className="text-xs text-slate-500">{text}</p></div></div>
  )

  if (!run) return (
    <div className={`${box} border-ink`}>
      <div className="flex-1 min-w-[200px]">
        <p className="text-sm font-bold text-ink">No workflow assigned</p>
        <p className="text-xs text-slate-500">{manager ? 'Choose the steps and who does each one.' : 'Waiting for the project manager to assign one.'}</p>
      </div>
      {manager && <button onClick={onEditWorkflow} className={`${btn} bg-ink text-white`}>Assign workflow</button>}
    </div>
  )

  const wf = workflowOf(task, workflows)
  if (!wf) return message('Workflow not found', `"${run.workflowName}" no longer exists. Assign a new one from the ⋯ menu.`, 'border-red-300')
  if (itpState(task) === 'done') return message('All work is complete', 'Checklists are complete, snags are closed and the workflow has finished.', 'border-green-300 bg-green-50')
  if (run.status === 'completed') return message('Workflow finished', 'Finish the remaining checklists and snags to complete this ITP.')

  const node = wf.nodes.find((n) => n.id === run.currentNodeId)
  const by = currentUser?.name ?? 'Unknown'
  const apply = (next: Task) => { updateTask(next); setNote('') }

  const approverName = node?.data.kind === 'approval' && !isClientApproval(node)
    ? members.find((m) => m.id === node.data.approverId)?.name : undefined
  const checklist = run.currentChecklistId ? task.checklists.find((c) => c.id === run.currentChecklistId) : undefined
  const meta = node ? KIND_META[node.data.kind] : null
  const awaiting = run.status === 'awaiting-initiation'
  const canAct = !!node && !!currentUser && canActOnStep(currentUser, task, node, members, manager)

  if (!node || !meta) return null
  const owner = node.data.kind === 'approval'
    ? (isClientApproval(node) ? 'Client' : approverName ?? 'Project manager')
    : members.find((m) => m.id === node.data.assigneeId)?.name

  const input = 'bg-white border border-slate-700 rounded-full px-3 py-2 text-xs text-ink w-44 focus:outline-none'
  return (
    <div className={`${box} ${awaiting ? 'border-amber-300 bg-amber-50' : 'border-ink'}`}>
      <div className="flex-1 min-w-[200px]">
        <p className="text-xs text-slate-500">{awaiting ? 'Ready to start' : 'Next'} · {meta.label}{owner ? ` · ${owner}` : ''}</p>
        <p className="text-sm font-bold text-ink">{node.data.label || meta.label}</p>
        {node.data.description && <p className="text-xs text-slate-500 whitespace-pre-wrap">{node.data.description}</p>}
      </div>

      {awaiting ? (
        manager
          ? <button onClick={() => apply(initiateStep(task, wf, templates, by))} className={`${btn} bg-ink text-white`}>{initiateLabel(node)}</button>
          : <span className="text-xs text-slate-500">Waiting for the project manager</span>
      ) : node.data.kind === 'checklist' ? (
        checklist && <>
          <span className="text-xs text-slate-500">{checklist.items.filter((i) => i.completed).length} of {checklist.items.length} checks · moves on when complete</span>
          <button onClick={() => onOpenChecklist(checklist.id)} className={`${btn} bg-ink text-white`}>Open checklist</button>
        </>
      ) : node.data.kind === 'approval' ? (
        canAct ? <>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Comment (optional)" aria-label="Comment" className={input} />
          <button onClick={() => apply(completeStep(task, wf, templates, by, 'yes', note))} className={`${btn} bg-ink text-white`}>{isClientApproval(node) ? 'Client approved' : 'Approve'}</button>
          <button onClick={() => apply(completeStep(task, wf, templates, by, 'no', note))} className={`${btn} bg-slate-800 text-red-700`}>{isClientApproval(node) ? 'Client rejected' : 'Reject'}</button>
        </> : <span className="text-xs text-slate-500">Waiting for {isClientApproval(node) ? 'the client decision to be recorded' : owner}</span>
      ) : (
        canAct
          ? <button onClick={() => apply(completeStep(task, wf, templates, by))} className={`${btn} bg-ink text-white`}>Mark step done</button>
          : <span className="text-xs text-slate-500">Waiting for {owner ?? 'the responsible person'}</span>
      )}
    </div>
  )
}

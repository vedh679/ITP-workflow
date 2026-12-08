// An ITP's status is worked out from its work, never set by hand
import { canActOnStep, isChecklistComplete, workflowOf } from './workflow'
import type { AppUser, Task, Workflow } from './types'

export type ItpState = 'done' | 'overdue' | 'in-progress' | 'not-started'

export const STATE_LABEL: Record<ItpState, string> = { 'done': 'Done', 'overdue': 'Overdue', 'in-progress': 'In progress', 'not-started': 'Not started' }
export const STATE_CHIP: Record<ItpState, string> = {
  'done': 'bg-green-50 text-green-700', 'overdue': 'bg-red-50 text-red-700',
  'in-progress': 'bg-sky-50 text-sky-800', 'not-started': 'bg-slate-800 text-slate-400',
}

const openSnags = (t: Task) => (t.inspections ?? []).flatMap((i) => i.issues).filter((i) => i.status !== 'closed')

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Done = the workflow has finished, every checklist is complete (and signed where required) and no snag is open */
export function itpState(t: Task): ItpState {
  if (t.workflowRun?.status === 'completed' && t.checklists.every(isChecklistComplete) && openSnags(t).length === 0) return 'done'
  if (t.dueDate && t.dueDate < today()) return 'overdue'
  const started = (t.workflowRun?.log.some((l) => l.kind !== 'start') ?? false)
    || t.checklists.some((c) => c.items.some((i) => i.completed)) || (t.inspections ?? []).length > 0
  return started ? 'in-progress' : 'not-started'
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** What on this ITP is waiting for this person, in words ('' if nothing) */
export function waitingFor(t: Task, user: AppUser, members: AppUser[], library: Workflow[], canRun: boolean): string {
  if (itpState(t) === 'done') return ''
  const out: string[] = []
  const lists = t.checklists.filter((c) => c.assignedTo === user.email && !isChecklistComplete(c)).length
  const snags = openSnags(t).filter((i) => i.assignedTo === user.email).length
  if (lists) out.push(`${count(lists, 'checklist')} for you`)
  if (snags) out.push(`${count(snags, 'snag')} for you`)

  const run = t.workflowRun
  const node = run?.currentNodeId ? workflowOf(t, library)?.nodes.find((n) => n.id === run.currentNodeId) : undefined
  if (!run) { if (canRun) out.push('Assign a workflow') }
  else if (run.status === 'awaiting-initiation') { if (canRun) out.push('Ready for you to start the next step') }
  else if (node && node.data.kind !== 'checklist') {
    // only steps that are this person's job, not every step they would be allowed to override
    const named = node.data.kind === 'approval' ? node.data.approverId : node.data.assigneeId
    const theirs = named ? named === user.id
      : node.data.kind === 'approval' ? canActOnStep(user, t, node, members, canRun) : t.assignedTo === user.email
    if (theirs) out.push(node.data.kind === 'approval' ? 'Approval waiting' : 'Next step is yours')
  }
  return out.join(', ')
}

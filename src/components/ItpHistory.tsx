import { useAppStore } from '../store'
import { WorkflowDiagram } from './WorkflowFlow'
import { isClientApproval, workflowOf } from '../workflow'
import type { Task, WorkflowLogOutcome } from '../types'

const OUTCOME_TEXT: Record<WorkflowLogOutcome, string> = {
  done: 'Completed', auto: 'Completed automatically', yes: 'Approved', no: 'Rejected', initiated: 'Initiated',
}

export default function ItpHistory({ task }: { task: Task }) {
  const workflows = useAppStore((s) => s.workflows)
  const wf = workflowOf(task, workflows)
  const run = task.workflowRun
  if (!wf || !run) return <p className="text-sm text-slate-500">No workflow assigned yet.</p>
  return (
    <div className="space-y-4">
      <p className="text-sm font-bold text-ink">{run.workflowName}</p>
      <WorkflowDiagram workflow={wf} run={run} height={360} />
      <ul className="divide-y divide-slate-800">
        {run.log.filter((l) => l.kind !== 'end').reverse().map((l, i) => {
          const client = wf.nodes.some((n) => n.id === l.nodeId && isClientApproval(n))
          return (
            <li key={i} className="py-2.5 text-sm flex items-baseline gap-2 flex-wrap">
              <span className="font-semibold text-ink">{l.label}</span>
              <span className={l.outcome === 'no' ? 'text-red-700' : 'text-slate-400'}>{client && l.outcome === 'initiated' ? 'Sent to client' : OUTCOME_TEXT[l.outcome]}</span>
              <span className="text-xs text-slate-500">{l.by} · {new Date(l.at).toLocaleString()}</span>
              {l.note && <span className="text-xs italic text-slate-500">"{l.note}"</span>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

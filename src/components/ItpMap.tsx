import { useLayoutEffect, useRef, useState } from 'react'
import { INSPECTION_COLOR } from '../inspections'
import { isChecklistComplete } from '../workflow'
import type { Task } from '../types'

interface Props {
  task: Task
  onOpenItp: () => void
  onOpenChecklist: (id: string) => void
  onOpenInspection: (id: string) => void
  onAddChecklist?: () => void     // given only to people who may add
  onAddInspection?: () => void
}

const card = 'w-full text-left rounded-2xl border border-slate-700 bg-white px-4 py-3 shadow-sm hover:border-coral transition-colors'
const add = 'w-full rounded-2xl border-2 border-dashed border-slate-700 py-3 text-sm font-semibold text-slate-500 hover:border-coral hover:text-coral-dark'
const heading = 'text-[11px] font-bold uppercase tracking-widest text-slate-500 text-center'

// The shape of one ITP: its plan in the middle, inspections on the left, checklists on the right
export default function ItpMap({ task, onOpenItp, onOpenChecklist, onOpenInspection, onAddChecklist, onAddInspection }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [paths, setPaths] = useState<string[]>([])

  // right-angled connectors from the middle box to each card, re-drawn when anything changes size
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const draw = () => {
      const origin = el.getBoundingClientRect()
      const hub = el.querySelector('[data-hub]')!.getBoundingClientRect()
      const y = hub.top + hub.height / 2 - origin.top
      const next = (['left', 'right'] as const).flatMap((side) => [...el.querySelectorAll(`[data-side="${side}"] button`)].map((node) => {
        const r = node.getBoundingClientRect()
        const from = (side === 'left' ? hub.left : hub.right) - origin.left
        const to = (side === 'left' ? r.right : r.left) - origin.left
        return `M${from},${y} H${(from + to) / 2} V${r.top + r.height / 2 - origin.top} H${to}`
      }))
      setPaths(next)
    }
    draw()
    const watch = new ResizeObserver(draw)
    watch.observe(el)
    return () => watch.disconnect()
  }, [task])

  const inspections = task.inspections ?? []
  return (
    <div ref={box} className="relative grid grid-cols-1 gap-y-6 md:grid-cols-[1fr_minmax(200px,250px)_1fr] md:gap-x-14 items-center py-4">
      <svg aria-hidden="true" className="hidden md:block absolute inset-0 w-full h-full pointer-events-none">
        {paths.map((d, i) => <path key={i} d={d} fill="none" stroke="#C4C4C4" strokeWidth="1.5" />)}
      </svg>

      <div data-side="left" className="relative space-y-3">
        <p className={heading}>Inspections</p>
        {inspections.map((i) => {
          const open = i.issues.filter((x) => x.status !== 'closed').length
          return (
            <button key={i.id} onClick={() => onOpenInspection(i.id)} className={card}>
              <span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: INSPECTION_COLOR[i.type] }} /><span className="text-sm font-bold text-ink truncate">{i.title}</span></span>
              <span className="block text-xs text-slate-500 mt-1">{i.type} · {open ? `${open} open snag${open === 1 ? '' : 's'}` : 'No open snags'}</span>
            </button>
          )
        })}
        {onAddInspection ? <button onClick={onAddInspection} className={add}>+ Add inspection</button>
          : inspections.length === 0 && <p className="text-sm text-slate-500 text-center">None yet</p>}
      </div>

      <button data-hub onClick={onOpenItp} className="order-first md:order-none relative rounded-3xl bg-ink text-white px-5 py-7 text-center shadow-float hover:scale-[1.02] transition-transform">
        <span className="block text-[10px] uppercase tracking-widest opacity-60">Inspection &amp; Test Plan</span>
        <span className="block text-base font-bold mt-2 leading-snug">{task.name}</span>
        <span className="block text-xs font-semibold text-coral mt-2">Open ITP ›</span>
      </button>

      <div data-side="right" className="relative space-y-3">
        <p className={heading}>Checklists</p>
        {task.checklists.map((c) => (
          <button key={c.id} onClick={() => onOpenChecklist(c.id)} className={card}>
            <span className="block text-sm font-bold text-ink truncate">{c.templateName}</span>
            <span className="block text-xs text-slate-500 mt-1">{c.items.filter((i) => i.completed).length} of {c.items.length} checks{isChecklistComplete(c) ? ' · done' : ''}</span>
          </button>
        ))}
        {onAddChecklist ? <button onClick={onAddChecklist} className={add}>+ Add checklist</button>
          : task.checklists.length === 0 && <p className="text-sm text-slate-500 text-center">None yet</p>}
      </div>
    </div>
  )
}

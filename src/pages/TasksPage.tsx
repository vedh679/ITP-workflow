import { useState, useEffect } from 'react'
import { Navigate } from 'react-router-dom'
import { useAppStore } from '../store'
import AddChecklistModal from '../components/AddChecklistModal'
import ChecklistDetail from '../components/ChecklistDetail'
import NewTaskModal from '../components/NewTaskModal'
import AddInspectionModal from '../components/AddInspectionModal'
import InspectionDetail from '../components/InspectionDetail'
import AppHeader from '../components/AppHeader'
import ItpList from '../components/ItpList'
import ItpNext from '../components/ItpNext'
import ItpMap from '../components/ItpMap'
import ItpHistory from '../components/ItpHistory'
import { ChecklistRows, InspectionRows } from '../components/ItpWorkLists'
import ItpDetail from '../components/ItpDetail'
import ItpDetailsModal from '../components/ItpDetailsModal'
import WorkflowEditor from '../components/WorkflowEditor'
import ExportItpModal from '../components/ExportItpModal'
import { can, canAccessTasks } from '../access'
import { itpFromTemplate, itpTemplate } from '../projectDocs'
import { itpState, STATE_CHIP, STATE_LABEL } from '../itpStatus'
import { isChecklistComplete } from '../workflow'
import type { Task, ChecklistTemplate, Inspection } from '../types'

type Tab = 'map' | 'document' | 'checklists' | 'inspections' | 'history'

const formatDate = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

// One page per ITP, beside the project's work list. On a phone the list and the ITP are two screens.
export default function TasksPage() {
  const { currentUser, currentProjectId, members, tasks, templates, addTask, updateTask, bmsDocuments, projects } = useAppStore()
  const projectTasks = tasks.filter((t) => t.projectId === currentProjectId)

  const [selectedId, setSelectedId] = useState<string | null>(projectTasks[0]?.id ?? null)
  const [screen, setScreen] = useState<'list' | 'itp'>('list')
  const [tab, setTab] = useState<Tab>('map')
  const [openChecklistId, setOpenChecklistId] = useState<string | null>(null)
  const [openInspectionId, setOpenInspectionId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'new' | 'details' | 'workflow' | 'export' | 'checklist' | 'inspection' | null>(null)
  const [menu, setMenu] = useState(false)

  const show = (id: string | null) => {
    setSelectedId(id)
    setTab('map')
    setOpenChecklistId(null)
    setOpenInspectionId(null)
    setMenu(false)
  }
  // start afresh when the active project changes
  useEffect(() => { show(projectTasks[0]?.id ?? null); setScreen('list') }, [currentProjectId])  // eslint-disable-line react-hooks/exhaustive-deps

  if (!currentUser) return <Navigate to="/" replace />   // signed out
  if (!canAccessTasks(currentUser)) return <Navigate to="/home" replace />   // IT doesn't work on ITPs

  const project = projects.find((p) => p.id === currentProjectId)
  const canEdit = can(currentUser, project, 'itp.edit')
  const canRun = can(currentUser, project, 'workflow.run')
  const task = projectTasks.find((t) => t.id === selectedId) ?? null
  const close = () => setDialog(null)

  const createTask = (fields: Omit<Task, 'id' | 'createdAt' | 'checklists' | 'projectId'>) => {
    // every new ITP gets its own inspection and test plan, started from the BMS library's ITP template
    const template = itpTemplate(bmsDocuments)
    const next: Task = {
      id: `task-${Date.now()}`,
      ...(template ? { itp: itpFromTemplate(template) } : {}),
      checklists: [], createdAt: new Date().toISOString(), projectId: currentProjectId ?? '',
      ...fields,
    }
    addTask(next)
    show(next.id)
    setScreen('itp')
    close()
  }

  const addChecklist = (template: ChecklistTemplate, assignedTo: string) => {
    if (!task) return
    updateTask({ ...task, checklists: [...task.checklists, {
      id: `cl-${Date.now()}`, templateId: template.id, templateName: template.name, requiresSignature: template.requiresSignature,
      assignedTo: assignedTo || undefined, items: template.items.map((i) => ({ ...i, completed: false })),
    }] })
    close()
  }

  const addInspection = (inspection: Inspection) => {
    if (!task) return
    updateTask({ ...task, inspections: [...(task.inspections ?? []), inspection] })
    close()
    setOpenInspectionId(inspection.id)
  }

  const onAddChecklist = can(currentUser, project, 'checklist.manage') ? () => setDialog('checklist') : undefined
  const onAddInspection = can(currentUser, project, 'inspection.manage') ? () => setDialog('inspection') : undefined
  const openChecklist = task?.checklists.find((c) => c.id === openChecklistId)
  const openInspection = task?.inspections?.find((i) => i.id === openInspectionId)
  const pill = 'px-4 py-2 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold'
  const item = 'w-full text-left px-3 py-2 rounded-xl text-sm text-slate-200 hover:bg-slate-800'

  const tabs: { id: Tab; label: string; count?: string }[] = [
    { id: 'map', label: 'Map' },
    { id: 'document', label: 'ITP document' },
    { id: 'checklists', label: 'Checklists', count: task ? `${task.checklists.filter(isChecklistComplete).length}/${task.checklists.length}` : '' },
    { id: 'inspections', label: 'Inspections', count: String(task?.inspections?.length ?? 0) },
    { id: 'history', label: 'History' },
  ]

  return (
    <div className="flex flex-col h-full bg-white overflow-hidden">
      <AppHeader active="tasks" />
      <div className="flex flex-1 min-h-0 border-t border-slate-800">
        <ItpList tasks={projectTasks} selectedId={selectedId} className={screen === 'itp' ? 'hidden md:flex' : 'flex'}
          onSelect={(id) => { show(id); setScreen('itp') }} onNew={canEdit ? () => setDialog('new') : undefined} />

        <main className={`relative flex-1 min-w-0 ${screen === 'list' ? 'hidden md:block' : 'block'}`}>
          {!task ? (
            <p className="h-full flex items-center justify-center text-sm text-slate-500">{projectTasks.length ? 'Choose an ITP from the list.' : 'No ITPs on this project yet.'}</p>
          ) : (
            <div className="h-full overflow-y-auto">
              <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5">
                <button onClick={() => setScreen('list')} className="md:hidden mb-3 text-sm font-semibold text-slate-400">‹ All ITPs</button>

                <div className="flex items-start gap-3 flex-wrap">
                  <div className="flex-1 min-w-[180px]">
                    <h1 className="text-2xl font-bold text-ink">{task.name}</h1>
                    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-sm text-slate-500">
                      <span className={`text-xs font-semibold rounded-full px-2.5 py-0.5 ${STATE_CHIP[itpState(task)]}`}>{STATE_LABEL[itpState(task)]}</span>
                      {task.location && <span>{task.location}</span>}
                      {task.dueDate && <span className={itpState(task) === 'overdue' ? 'font-semibold text-red-700' : ''}>Due {formatDate(task.dueDate)}</span>}
                      {task.assignedTo && <span>{members.find((m) => m.email === task.assignedTo)?.name ?? task.assignedTo}</span>}
                    </p>
                  </div>
                  <button onClick={() => setDialog('export')} className={pill}>Export</button>
                  {(canEdit || canRun) && (
                    <div className="relative">
                      <button onClick={() => setMenu((v) => !v)} className={pill} aria-label="More actions" aria-expanded={menu}>⋯</button>
                      {menu && (
                        <div className="absolute right-0 top-full mt-1 z-30 w-48 rounded-2xl border border-slate-700 bg-white p-1 shadow-2xl">
                          {canEdit && <button onClick={() => { setMenu(false); setDialog('details') }} className={item}>Edit details</button>}
                          {canRun && <button onClick={() => { setMenu(false); setDialog('workflow') }} className={item}>{task.workflowRun ? 'Edit workflow' : 'Assign workflow'}</button>}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <ItpNext key={task.id} task={task} onOpenChecklist={setOpenChecklistId} onEditWorkflow={() => setDialog('workflow')} />

                <div role="tablist" className="flex gap-1 mt-4 border-b border-slate-800 overflow-x-auto">
                  {tabs.map((t) => (
                    <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                      className={`px-4 py-2.5 text-sm font-semibold whitespace-nowrap border-b-2 ${tab === t.id ? 'border-ink text-ink' : 'border-transparent text-slate-500 hover:text-ink'}`}>
                      {t.label}{t.count && <span className="ml-1.5 text-xs font-medium">{t.count}</span>}
                    </button>
                  ))}
                </div>

                <div className="pt-4">
                  {tab === 'map' && <ItpMap task={task} onOpenItp={() => setTab('document')} onOpenChecklist={setOpenChecklistId}
                    onOpenInspection={setOpenInspectionId} onAddChecklist={onAddChecklist} onAddInspection={onAddInspection} />}
                  {/* stays loaded while other tabs are open, so entries not yet saved are not lost */}
                  <div className={tab === 'document' ? '' : 'hidden'}>
                    {task.itp
                      ? <ItpDetail key={`${task.id}-${task.itp.updatedAt ?? ''}`} task={task} itp={task.itp} canEdit={canEdit} canFill={can(currentUser, project, 'itp.fill')} onSave={(itp) => updateTask({ ...task, itp })} />
                      : <p className="text-sm text-slate-500">This ITP has no document. The BMS library had no published ITP template when it was created.</p>}
                  </div>
                  {tab === 'checklists' && <ChecklistRows task={task} onOpen={setOpenChecklistId} onAdd={onAddChecklist} />}
                  {tab === 'inspections' && <InspectionRows task={task} onOpen={setOpenInspectionId} onAdd={onAddInspection} />}
                  {tab === 'history' && <ItpHistory task={task} />}
                </div>
              </div>
            </div>
          )}

          {/* a checklist or inspection is its own page, with only its own actions */}
          {task && openChecklist && (
            <ChecklistDetail task={task} checklist={openChecklist} onClose={() => setOpenChecklistId(null)}
              onDelete={() => { updateTask({ ...task, checklists: task.checklists.filter((c) => c.id !== openChecklist.id) }); setOpenChecklistId(null) }} />
          )}
          {task && openInspection && (
            <InspectionDetail task={task} inspection={openInspection} onClose={() => setOpenInspectionId(null)}
              onDelete={() => { updateTask({ ...task, inspections: (task.inspections ?? []).filter((i) => i.id !== openInspection.id) }); setOpenInspectionId(null) }} />
          )}
        </main>
      </div>

      {dialog === 'new' && <NewTaskModal onAdd={createTask} onClose={close} />}
      {task && dialog === 'details' && <ItpDetailsModal task={task} onClose={close} />}
      {task && dialog === 'workflow' && <WorkflowEditor task={task} onClose={close} />}
      {task && dialog === 'export' && <ExportItpModal task={task} onClose={close} />}
      {task && dialog === 'checklist' && <AddChecklistModal
          templates={templates}
          projectId={task.projectId}
          onAdd={(tmpl, assignedTo) => addChecklist(tmpl, assignedTo)}
          onClose={close}
        />}
      {task && dialog === 'inspection' && <AddInspectionModal projectId={task.projectId} onSave={addInspection} onClose={close} />}
    </div>
  )
}

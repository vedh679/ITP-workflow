import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { syncRun } from './workflow'
import { blocksToText, field, heading, para } from './docBlocks'
import { itpFromTemplate } from './projectDocs'
import { PRESETS, ROLE_LABEL, permissionLabel, permissionsOf } from './access'
import type { AppUser, Project, Task, ChecklistTemplate, BmsDocument, Workflow, ProjectDocument, ProjectOrgEntry, TimesheetDay, TimesheetSession, TimesheetSubmission, ProjectDocSubmission, Permission, ProjectRole, SavedWorkflow } from './types'

interface AppState {
  currentUser: AppUser | null
  currentProjectId: string | null
  members: AppUser[]
  projects: Project[]
  tasks: Task[]
  templates: ChecklistTemplate[]
  bmsDocuments: BmsDocument[]
  workflows: Workflow[]
  projectDocuments: ProjectDocument[]
  projectOrg: ProjectOrgEntry[]
  timesheetDays: TimesheetDay[]
  timesheetSubmissions: TimesheetSubmission[]

  setCurrentUser: (user: AppUser | null) => void
  setCurrentProjectId: (id: string | null) => void

  // Members
  addMember: (member: AppUser) => void
  updateMember: (member: AppUser) => void

  // Projects
  addProject: (project: Project) => void
  updateProject: (project: Project) => void
  deleteProject: (id: string) => void

  // Tasks
  addTask: (task: Task) => void
  updateTask: (task: Task) => void
  deleteTask: (id: string) => void
  projectWorkflows: SavedWorkflow[]
  saveProjectWorkflow: (w: SavedWorkflow) => void
  deleteProjectWorkflow: (id: string) => void

  // Templates
  addTemplate: (template: ChecklistTemplate) => void
  updateTemplate: (template: ChecklistTemplate) => void
  deleteTemplate: (id: string) => void

  // BMS documents
  addBmsDocument: (doc: BmsDocument) => void
  updateBmsDocument: (doc: BmsDocument) => void
  deleteBmsDocument: (id: string) => void

  // Workflows
  addWorkflow: (workflow: Workflow) => void
  updateWorkflow: (workflow: Workflow) => void
  deleteWorkflow: (id: string) => void

  // Project documents: a project pulls a BMS library template in to create its own document
  createProjectDocument: (doc: ProjectDocument) => void
  updateProjectDocument: (id: string, patch: Partial<Pick<ProjectDocument, 'status'>>) => void
  saveProjectDocUpdateDraft: (id: string, toVersion: string, values: Record<string, string>, by: string) => void
  discardProjectDocUpdateDraft: (id: string) => void
  submitProjectDocChange: (id: string, change: Omit<ProjectDocSubmission, 'by' | 'at'>, by: string) => void
  approveProjectDocChange: (id: string, approver: string, signature?: string) => void
  setMemberRole: (projectId: string, memberId: string, role: ProjectRole, by: string) => void
  setMemberPermissions: (projectId: string, memberId: string, permissions: Permission[], by: string) => void
  returnProjectDocChange: (id: string, comment: string, by: string) => void
  reviewProjectDocument: (id: string, comment: string, by: string) => void
  saveProjectDocEditDraft: (id: string, values: Record<string, string>, by: string) => void
  discardProjectDocEditDraft: (id: string) => void

  // Timesheets
  setTimesheetSession: (userId: string, date: string, index: 0 | 1, patch: Partial<TimesheetSession>) => void
  submitTimesheetWeek: (userId: string, weekStart: string) => void
  reopenTimesheetWeek: (userId: string, weekStart: string) => void

  setProjectOrgEntry: (projectId: string, memberId: string, patch: Partial<Pick<ProjectOrgEntry, 'title' | 'reportsToId'>>) => void
}

// ── Sample projects ───────────────────────────────────────────────
const SAMPLE_PROJECTS: Project[] = [
  { id: 'p1', adminId: 'u2', code: 'BLD-A', name: 'Building A Renovation', description: 'Full structural and services renovation of Building A' },
  { id: 'p2', adminId: 'u2', code: 'SUB-UP', name: 'Substation Upgrade', description: 'Electrical substation upgrade and commissioning' },
]

// ── Sample members ────────────────────────────────────────────────
const SAMPLE_MEMBERS: AppUser[] = [
  { id: 'u1', email: 'it@itp.com',        name: 'IT Admin',        role: 'it',       team: 'Executive',    projectIds: ['p1', 'p2'] },
  { id: 'u2', email: 'manager@itp.com',   name: 'Project Manager', role: 'manager',  team: 'Manager',  projectIds: ['p1', 'p2'] },
  { id: 'u3', email: 'vedh@itp.com',      name: 'Vedh',            role: 'manager',  team: 'Manager',  projectIds: ['p1'] },
  { id: 'u4', email: 'inspector@itp.com', name: 'Site Inspector',  role: 'engineer', team: 'Quality', projectIds: ['p1'] },
  { id: 'u5', email: 'engineer@itp.com',  name: 'Field Engineer',  role: 'engineer', team: 'Site Engineer', projectIds: ['p2'] },
]

// ── Sample templates ──────────────────────────────────────────────
const SAMPLE_TEMPLATES: ChecklistTemplate[] = [
  {
    id: 't1', name: 'Site Safety Inspection',
    description: 'Standard safety checklist for site inspections',
    requiresSignature: true,
    items: [
      { id: 'i1', text: 'PPE available and worn correctly', completed: false },
      { id: 'i2', text: 'Emergency exits clear and marked', completed: false },
      { id: 'i3', text: 'Fire extinguishers in place and in date', completed: false },
      { id: 'i4', text: 'Hazardous materials properly stored', completed: false },
    ],
    createdAt: new Date().toISOString(),
  },
  {
    id: 't2', name: 'Electrical Systems Check',
    description: 'Electrical installation test checklist',
    requiresSignature: false,
    items: [
      { id: 'i5', text: 'Visual inspection of all wiring', completed: false },
      { id: 'i6', text: 'Earth continuity test completed', completed: false },
      { id: 'i7', text: 'Insulation resistance measured', completed: false },
      { id: 'i8', text: 'RCD trip times verified', completed: false },
      { id: 'i9', text: 'Labelling accurate and legible', completed: false },
    ],
    createdAt: new Date().toISOString(),
  },
  {
    id: 't3', name: 'Structural Integrity Review',
    description: 'Structural elements inspection checklist',
    requiresSignature: false,
    items: [
      { id: 'i10', text: 'Foundation inspection complete', completed: false },
      { id: 'i11', text: 'Load-bearing walls checked', completed: false },
      { id: 'i12', text: 'Roof structure assessed', completed: false },
      { id: 'i13', text: 'No visible cracks or deformation', completed: false },
    ],
    createdAt: new Date().toISOString(),
  },
]

// ── Sample tasks ──────────────────────────────────────────────────
const SAMPLE_TASKS: Task[] = [
  {
    id: 'task1', name: 'Building A — Level 3 ITP',
    description: 'Inspection and test plan for Building A, Level 3',
    location: 'Building A, Level 3', dueDate: '2026-05-01',
    assignedTo: 'vedh@itp.com', projectId: 'p1',
    checklists: [
      {
        id: 'tc1', templateId: 't1', templateName: 'Site Safety Inspection',
        requiresSignature: true, assignedTo: 'inspector@itp.com',
        items: [
          { id: 'i1', text: 'PPE available and worn correctly', completed: true },
          { id: 'i2', text: 'Emergency exits clear and marked', completed: false },
          { id: 'i3', text: 'Fire extinguishers in place and in date', completed: false },
          { id: 'i4', text: 'Hazardous materials properly stored', completed: false },
        ],
      },
    ],
    createdAt: new Date().toISOString(),
  },
  {
    id: 'task2', name: 'Substation Electrical ITP',
    description: 'Electrical systems test for substation installation',
    location: 'Site B — Substation', dueDate: '2026-06-15',
    assignedTo: 'manager@itp.com', projectId: 'p2',
    checklists: [],
    createdAt: new Date().toISOString(),
  },
]

// ── Sample BMS documents ──────────────────────────────────────────
const qmBlocks = [
  heading('1. Purpose', 2), para('This manual describes how the business plans, controls and improves the quality of its work.'),
  heading('2. Scope', 2), para('It applies to all projects, sites and personnel working under the business management system.'),
  heading('3. Project details', 2), field('Project name'), field('Project manager'),
  heading('4. Responsibilities', 2), para('Project managers are responsible for applying this manual on their projects and keeping project records up to date.'),
  heading('5. Project quality objectives', 2), field('Quality objectives for this project', 'long', 'List the measurable objectives the project team will work to.'),
]
const itpBlocks = [
  heading('Inspection & Test Plan', 1),
  para('Complete this plan before work starts. Each inspection point must be signed off before the next activity begins.'),
  field('Project'), field('Activity'), field('Location / area'),
  heading('Inspection points', 2), field('Inspection points and acceptance criteria', 'long', 'One per line: inspection point, acceptance criteria, hold or witness.'),
  field('Date prepared', 'date'),
]
const ncrBlocks = [
  heading('Non-Conformance Report', 1),
  para('Record every non-conformance and close it out with corrective action.'),
  field('NCR number'), field('Date raised', 'date'), field('Description of non-conformance', 'long'),
  field('Root cause', 'long'), field('Corrective action', 'long'), field('Closed out by'),
]
const SAMPLE_BMS: BmsDocument[] = [
  { id: 'bms1', title: 'Quality Manual', docNumber: 'BMS-QM-001', category: 'Manual', version: '1.0',
    description: 'Top-level description of the quality management system.',
    blocks: qmBlocks, content: blocksToText(qmBlocks),
    changeNote: 'Initial release', revisions: [], updatedAt: new Date().toISOString() },
  { id: 'bms2', title: 'Inspection & Test Plan Template', docNumber: 'BMS-TP-010', category: 'Template', version: '1.0',
    description: 'Standard ITP layout used on all projects.',
    blocks: itpBlocks, content: blocksToText(itpBlocks),
    changeNote: 'Initial release', revisions: [], updatedAt: new Date().toISOString() },
  { id: 'bms3', title: 'Non-Conformance Report', docNumber: 'BMS-FM-020', category: 'Form', version: '1.0',
    description: 'Form for recording and closing out non-conformances.',
    blocks: ncrBlocks, content: blocksToText(ncrBlocks),
    changeNote: 'Initial release', revisions: [], updatedAt: new Date().toISOString() },
]

// ── Sample workflow ───────────────────────────────────────────────
const SAMPLE_WORKFLOWS: Workflow[] = [
  {
    id: 'wf1', name: 'Standard ITP Process', description: 'Inspect, approve internally, complete the works, then send to the client for approval.',
    nodes: [
      { id: 'n1', position: { x: 300, y: 0 },   data: { kind: 'start',     label: 'Start', description: '' } },
      { id: 'n2', position: { x: 250, y: 100 }, data: { kind: 'procedure', label: 'Prepare work area', description: 'Isolate and prepare the area; confirm drawings are the latest revision.' } },
      { id: 'n3', position: { x: 250, y: 230 }, data: { kind: 'checklist', label: 'Safety inspection', description: '', checklistTemplateId: 't1' } },
      { id: 'n4', position: { x: 245, y: 360 }, data: { kind: 'approval',  label: 'Inspector approves?', description: 'Hold point — work cannot proceed without sign-off.', approverType: 'member', approverId: 'u2', managerInitiates: false } },
      { id: 'n5', position: { x: 250, y: 560 }, data: { kind: 'task',      label: 'Complete the works', description: 'Carry out the works and confirm they are done.' } },
      { id: 'n6', position: { x: 560, y: 380 }, data: { kind: 'task',      label: 'Raise NCR and rework', description: 'Record the non-conformance and correct before re-inspection.' } },
      { id: 'n8', position: { x: 245, y: 700 }, data: { kind: 'approval',  label: 'Client approves?', description: 'Send the completed ITP to the client for sign-off.', approverType: 'client' } },
      { id: 'n9', position: { x: 560, y: 720 }, data: { kind: 'task',      label: 'Address client comments', description: '' } },
      { id: 'n7', position: { x: 300, y: 900 }, data: { kind: 'end',       label: 'End', description: '' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2' },
      { id: 'e2', source: 'n2', target: 'n3' },
      { id: 'e3', source: 'n3', target: 'n4' },
      { id: 'e4', source: 'n4', target: 'n5', sourceHandle: 'yes' },
      { id: 'e5', source: 'n4', target: 'n6', sourceHandle: 'no' },
      { id: 'e6', source: 'n6', target: 'n3' },
      { id: 'e7', source: 'n5', target: 'n8' },
      { id: 'e8', source: 'n8', target: 'n7', sourceHandle: 'yes' },
      { id: 'e9', source: 'n8', target: 'n9', sourceHandle: 'no' },
      { id: 'e10', source: 'n9', target: 'n5' },
    ],
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  },
]

// ── Sample project documents: each project has already created a document from each sample template ──
const SAMPLE_PROJECT_DOCUMENTS: ProjectDocument[] = SAMPLE_PROJECTS.flatMap((project) =>
  SAMPLE_BMS.map((template) => ({
    id: `pd-${project.id}-${template.id}`, projectId: project.id, bmsDocumentId: template.id, adoptedVersion: template.version,
    adoptedAt: new Date().toISOString(), adoptedBy: 'System', createdAt: new Date().toISOString(),
    sequence: 1, revision: 1, lastEditedAt: new Date().toISOString(), versions: [], status: 'active' as const,
    history: [{ version: template.version, at: new Date().toISOString(), by: 'System', note: 'Created from the BMS library' }],
  })))

// ── Sample project organisation ──
const SAMPLE_PROJECT_ORG: ProjectOrgEntry[] = [
  { projectId: 'p1', memberId: 'u1', title: 'IT Administrator',   reportsToId: null },
  { projectId: 'p1', memberId: 'u2', title: 'Project Manager',       reportsToId: 'u1' },
  { projectId: 'p1', memberId: 'u3', title: 'Site Manager',          reportsToId: 'u2' },
  { projectId: 'p1', memberId: 'u4', title: 'Site Inspector (QA)',   reportsToId: 'u3' },
  { projectId: 'p2', memberId: 'u1', title: 'IT Administrator',   reportsToId: null },
  { projectId: 'p2', memberId: 'u2', title: 'Project Manager',       reportsToId: 'u1' },
  { projectId: 'p2', memberId: 'u5', title: 'Commissioning Engineer', reportsToId: 'u2' },
]

// ── Store ─────────────────────────────────────────────────────────
// Close the current revision of a project document (kept exactly as it was) and open the next one
function nextRevision(d: ProjectDocument, by: string, now: string, note: string): ProjectDocument {
  const revision = d.revision ?? 1
  const previous = { revision, templateVersion: d.adoptedVersion, fieldValues: d.fieldValues ?? {}, startedAt: d.revisionStartedAt ?? d.adoptedAt, endedAt: now, endedBy: by, note, issue: d.issue }
  return { ...d, revision: revision + 1, revisionStartedAt: now, versions: [...(d.versions ?? []), previous] }
}

function logAccess(p: Project, members: AppUser[], memberId: string, by: string, change: string): Project {
  const entry = { id: `acc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, at: new Date().toISOString(), by, member: members.find((m) => m.id === memberId)?.name ?? 'Unknown', change }
  return { ...p, permissionLog: [entry, ...(p.permissionLog ?? [])].slice(0, 100) }
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      currentUser: null,
      currentProjectId: null,
      members: SAMPLE_MEMBERS,
      projects: SAMPLE_PROJECTS,
      tasks: SAMPLE_TASKS.map((t) => { const tpl = SAMPLE_BMS.find((b) => b.docNumber === 'BMS-TP-010'); return tpl ? { ...t, itp: itpFromTemplate(tpl) } : t }),
      templates: SAMPLE_TEMPLATES,
      bmsDocuments: SAMPLE_BMS,
      workflows: SAMPLE_WORKFLOWS,
      projectWorkflows: [],
      projectDocuments: SAMPLE_PROJECT_DOCUMENTS,
      projectOrg: SAMPLE_PROJECT_ORG,
      timesheetDays: [],
      timesheetSubmissions: [],

      setCurrentUser: (user) => set({ currentUser: user, currentProjectId: null }),
      setCurrentProjectId: (id) => set({ currentProjectId: id }),

      addMember: (m) => set((s) => ({ members: [...s.members, m] })),
      updateMember: (m) => set((s) => ({ members: s.members.map((x) => x.id === m.id ? m : x), currentUser: s.currentUser?.id === m.id ? m : s.currentUser })),

      addProject: (p) => set((s) => ({ projects: [...s.projects, p] })),
      updateProject: (p) => set((s) => ({ projects: s.projects.map((x) => x.id === p.id ? p : x) })),
      deleteProject: (id) => set((s) => ({ projects: s.projects.filter((x) => x.id !== id), members: s.members.map((m) => ({ ...m, projectIds: m.projectIds.filter((p) => p !== id) })) })),

      addTask: (task) => set((s) => ({ tasks: [...s.tasks, task] })),
      // changes such as a completed checklist move the ITP's workflow on automatically
      updateTask: (task) => set((s) => ({ tasks: s.tasks.map((t) => t.id === task.id ? syncRun(task, s.workflows, s.templates) : t) })),
      // saving under a name the project already uses replaces that one
      saveProjectWorkflow: (w) => set((s) => ({ projectWorkflows: [...s.projectWorkflows.filter((x) => !(x.projectId === w.projectId && x.name.toLowerCase() === w.name.toLowerCase())), w] })),
      deleteProjectWorkflow: (id) => set((s) => ({ projectWorkflows: s.projectWorkflows.filter((x) => x.id !== id) })),
      deleteTask: (id) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),

      addTemplate: (t) => set((s) => ({ templates: [...s.templates, t] })),
      updateTemplate: (t) => set((s) => ({ templates: s.templates.map((x) => x.id === t.id ? t : x) })),
      deleteTemplate: (id) => set((s) => ({ templates: s.templates.filter((t) => t.id !== id) })),

      addBmsDocument: (d) => set((s) => ({ bmsDocuments: [...s.bmsDocuments, d] })),
      updateBmsDocument: (d) => set((s) => ({ bmsDocuments: s.bmsDocuments.map((x) => x.id === d.id ? d : x) })),
      deleteBmsDocument: (id) => set((s) => ({ bmsDocuments: s.bmsDocuments.filter((x) => x.id !== id) })),

      addWorkflow: (w) => set((s) => ({ workflows: [...s.workflows, w] })),
      updateWorkflow: (w) => set((s) => ({ workflows: s.workflows.map((x) => x.id === w.id ? w : x) })),
      deleteWorkflow: (id) => set((s) => ({ workflows: s.workflows.filter((x) => x.id !== id) })),

      // Edit one cell group of a day; a day with nothing in it is removed
      setTimesheetSession: (userId, date, index, patch) => set((s) => {
        const blank = (): TimesheetSession => ({ in: '', out: '', code: '' })
        const existing = s.timesheetDays.find((d) => d.userId === userId && d.date === date)
        const sessions: [TimesheetSession, TimesheetSession] = existing ? [{ ...existing.sessions[0] }, { ...existing.sessions[1] }] : [blank(), blank()]
        sessions[index] = { ...sessions[index], ...patch }
        const empty = sessions.every((x) => !x.in && !x.out && !x.code)
        const others = s.timesheetDays.filter((d) => !(d.userId === userId && d.date === date))
        return { timesheetDays: empty ? others : [...others, { userId, date, sessions }] }
      }),
      submitTimesheetWeek: (userId, weekStart) => set((s) => ({
        timesheetSubmissions: [...s.timesheetSubmissions.filter((x) => !(x.userId === userId && x.weekStart === weekStart)),
          { userId, weekStart, submittedAt: new Date().toISOString() }],
      })),
      reopenTimesheetWeek: (userId, weekStart) => set((s) => ({
        timesheetSubmissions: s.timesheetSubmissions.filter((x) => !(x.userId === userId && x.weekStart === weekStart)),
      })),

      setProjectOrgEntry: (projectId, memberId, patch) => set((s) => {
        const existing = s.projectOrg.find((e) => e.projectId === projectId && e.memberId === memberId)
        if (existing) return { projectOrg: s.projectOrg.map((e) => e === existing ? { ...e, ...patch } : e) }
        return { projectOrg: [...s.projectOrg, { projectId, memberId, title: '', reportsToId: null, ...patch }] }
      }),

      // A project pulls a library template in to create its own document
      createProjectDocument: (doc) => set((s) => ({ projectDocuments: [...s.projectDocuments, doc] })),
      updateProjectDocument: (id, patch) => set((s) => ({ projectDocuments: s.projectDocuments.map((d) => d.id === id ? { ...d, ...patch } : d) })),
      // A draft of the project details: kept for later, not a new revision and does not restart the review period
      saveProjectDocEditDraft: (id, values, by) => set((s) => ({
        projectDocuments: s.projectDocuments.map((d) => d.id === id ? { ...d, editDraft: { values, savedAt: new Date().toISOString(), savedBy: by } } : d),
      })),
      discardProjectDocEditDraft: (id) => set((s) => ({
        projectDocuments: s.projectDocuments.map((d) => d.id === id ? { ...d, editDraft: undefined } : d),
      })),
      // An update to a newer template version, started but not yet applied
      saveProjectDocUpdateDraft: (id, toVersion, values, by) => set((s) => ({
        projectDocuments: s.projectDocuments.map((d) => d.id === id ? { ...d, updateDraft: { toVersion, values, savedAt: new Date().toISOString(), savedBy: by } } : d),
      })),
      discardProjectDocUpdateDraft: (id) => set((s) => ({
        projectDocuments: s.projectDocuments.map((d) => d.id === id ? { ...d, updateDraft: undefined } : d),
      })),
      // A completed change waits here; the current revision is untouched until it is approved
      submitProjectDocChange: (id, change, by) => set((s) => {
        const now = new Date().toISOString()
        return { projectDocuments: s.projectDocuments.map((d) => d.id !== id ? d : {
          ...d, submission: { ...change, by, at: now }, returned: undefined,
          editDraft: undefined, updateDraft: undefined,
          history: [...d.history, { version: change.toVersion, at: now, by, note: 'Submitted for approval' }],
        }) }
      }),
      // Approve & issue: the current revision is kept as it was, and the submitted change becomes the next one
      // Choosing a role applies its preset; each change to access is logged
      setMemberRole: (projectId, memberId, role, by) => set((s) => ({
        projects: s.projects.map((p) => {
          if (p.id !== projectId) return p
          const { [memberId]: _old, ...permissions } = p.permissions ?? {}
          return logAccess({ ...p, roles: { ...p.roles, [memberId]: role }, permissions }, s.members, memberId, by, `Role set to ${ROLE_LABEL[role]}, with its preset permissions`)
        }),
      })),
      setMemberPermissions: (projectId, memberId, next, by) => set((s) => ({
        projects: s.projects.map((p) => {
          const member = s.members.find((m) => m.id === memberId)
          if (p.id !== projectId || !member) return p
          const before = permissionsOf(p, member)
          const given = next.filter((k) => !before.includes(k)), taken = before.filter((k) => !next.includes(k))
          if (!given.length && !taken.length) return p
          const change = [given.length && `Given ${given.map(permissionLabel).join(', ')}`, taken.length && `Removed ${taken.map(permissionLabel).join(', ')}`].filter(Boolean).join('. ')
          return logAccess({ ...p, permissions: { ...p.permissions, [memberId]: next } }, s.members, memberId, by, change)
        }),
      })),
      approveProjectDocChange: (id, approver, signature) => set((s) => {
        const now = new Date().toISOString()
        return { projectDocuments: s.projectDocuments.map((d) => {
          const sub = d.submission
          if (d.id !== id || !sub) return d
          const update = sub.kind === 'update'
          const next = nextRevision(d, approver, now, sub.note ?? (update ? `Updated to template v${sub.toVersion}` : 'Project details edited'))
          return { ...next, submission: undefined, issue: { preparedBy: sub.by, approvedBy: approver, approvedAt: now, signature },
            ...(update ? { adoptedVersion: sub.toVersion, adoptedAt: now, adoptedBy: approver } : {}),
            fieldValues: sub.values, fieldsUpdatedAt: now, fieldsUpdatedBy: sub.by, lastEditedAt: now,
            history: [...d.history, { version: sub.toVersion, at: now, by: approver, note: `Approved and issued as revision ${next.revision} (prepared by ${sub.by})` }] }
        }) }
      }),
      // Send it back with comments: the work becomes a draft again
      returnProjectDocChange: (id, comment, by) => set((s) => {
        const now = new Date().toISOString()
        return { projectDocuments: s.projectDocuments.map((d) => {
          const sub = d.submission
          if (d.id !== id || !sub) return d
          return { ...d, submission: undefined, returned: { by, at: now, comment },
            ...(sub.kind === 'update'
              ? { updateDraft: { toVersion: sub.toVersion, values: sub.values, savedAt: now, savedBy: sub.by } }
              : { editDraft: { values: sub.values, savedAt: now, savedBy: sub.by } }),
            history: [...d.history, { version: sub.toVersion, at: now, by, note: `Returned${comment ? `: ${comment}` : ''}` }] }
        }) }
      }),
      // A review that finds nothing to change keeps the same revision; it is logged and the next review date moves on
      reviewProjectDocument: (id, comment, by) => set((s) => {
        const now = new Date().toISOString()
        return { projectDocuments: s.projectDocuments.map((d) => {
          if (d.id !== id) return d
          const revision = d.revision ?? 1
          return { ...d, lastReviewedAt: now, lastReviewedBy: by,
            reviews: [{ id: `prev-${Date.now()}`, at: now, by, revision, comment: comment.trim() }, ...(d.reviews ?? [])],
            history: [...d.history, { version: d.adoptedVersion, at: now, by, note: `Reviewed, no changes — still revision ${revision}${comment.trim() ? `: ${comment.trim()}` : ''}` }] }
        }) }
      }),
    }),
    {
      name: 'itp-store',
      // v2: the old "admin" access role became "IT"
      // v3: the short-lived "BMS team" role was removed (IT maintains the BMS core library)
      // v4: the timesheet became a table with two sessions (IN / OUT / project code) per day
      // v5/v6: a project's documents became instances of BMS library templates; their name and number come from the template
      // v7: project documents have revisions and a 12-month review period
      // v8/v9: each ITP has its own inspection and test plan document, started from the BMS ITP template
      // v10: each project has an admin who controls its members
      // v11: access is per project (role preset plus permissions)
      version: 11,
      migrate: (persisted, version) => {
        const state = persisted as { members?: { id: string; role: string }[]; currentUser?: { role: string } | null; projectOrg?: { memberId: string }[] }
        if (version < 2) {
          const fix = <T extends { role: string }>(u: T): T => (u.role === 'admin' ? { ...u, role: 'it' } : u)
          if (state.members) state.members = state.members.map(fix)
          if (state.currentUser) state.currentUser = fix(state.currentUser)
        }
        if (version < 3) {
          // remove BMS team members, anything that referred to them, and sign them out
          const gone = new Set((state.members ?? []).filter((m) => m.role === 'bms').map((m) => m.id))
          if (state.members) state.members = state.members.filter((m) => m.role !== 'bms')
          if (state.projectOrg) state.projectOrg = state.projectOrg.filter((e) => !gone.has(e.memberId))
          if (state.currentUser?.role === 'bms') state.currentUser = null
        }
        if (version < 4) {
          const legacy = (state as { timesheetEntries?: { userId: string; date: string; start: string; end: string; projectId: string }[]; projects?: { id: string; name: string; code?: string }[]; timesheetDays?: unknown[] })
          const codeOf = (id: string) => {
            const p = legacy.projects?.find((x) => x.id === id)
            return p?.code ?? (p ? p.name.split(/\s+/).map((w) => w[0]).join('').toUpperCase() : '')
          }
          // the first two entries of each day become the two sessions; the old list is left untouched
          const byDay = new Map<string, NonNullable<typeof legacy.timesheetEntries>>()
          for (const e of legacy.timesheetEntries ?? []) byDay.set(`${e.userId}|${e.date}`, [...(byDay.get(`${e.userId}|${e.date}`) ?? []), e])
          legacy.timesheetDays = [...byDay.values()].map((list) => {
            const sorted = [...list].sort((a, b) => a.start.localeCompare(b.start))
            const sess = (e?: (typeof sorted)[number]) => ({ in: e?.start ?? '', out: e?.end ?? '', code: e ? codeOf(e.projectId) : '' })
            return { userId: sorted[0].userId, date: sorted[0].date, sessions: [sess(sorted[0]), sess(sorted[1])] }
          })
          if (legacy.projects) legacy.projects = legacy.projects.map((p) => ({ ...p, code: p.code ?? codeOf(p.id) }))
        }
        if (version < 6) {
          // a project document's name and number now come from its BMS template, and copies are numbered automatically
          const legacy = state as { projectDocuments?: { projectId: string; bmsDocumentId: string; adoptedAt: string; sequence?: number; status?: string; createdAt?: string; title?: string; docNumber?: string }[] }
          const seen: Record<string, number> = {}
          legacy.projectDocuments = (legacy.projectDocuments ?? []).map(({ title: _t, docNumber: _n, ...d }) => {
            const key = `${d.projectId}|${d.bmsDocumentId}`
            seen[key] = (seen[key] ?? 0) + 1
            return { ...d, sequence: d.sequence ?? seen[key], status: d.status ?? 'active', createdAt: d.createdAt ?? d.adoptedAt }
          })
        }
        if (version < 7) {
          const legacy = state as { projectDocuments?: { adoptedAt: string; fieldsUpdatedAt?: string; revision?: number; lastEditedAt?: string; versions?: unknown[] }[] }
          legacy.projectDocuments = (legacy.projectDocuments ?? []).map((d) => ({ ...d, revision: d.revision ?? 1, lastEditedAt: d.lastEditedAt ?? d.fieldsUpdatedAt ?? d.adoptedAt, versions: d.versions ?? [] }))
        }
        if (version < 9) {
          // give each ITP its own document, started from the BMS ITP template
          const legacy = state as { tasks?: { itp?: unknown; itpDocumentId?: string }[]; bmsDocuments?: BmsDocument[] }
          const tpl = legacy.bmsDocuments?.find((b) => b.docNumber === 'BMS-TP-010')
          legacy.tasks = (legacy.tasks ?? []).map(({ itpDocumentId: _x, ...t }) => (t.itp || !tpl ? t : { ...t, itp: itpFromTemplate(tpl) }))
        }
        if (version < 10) {
          const legacy = state as { projects?: { id: string; adminId?: string }[]; members?: { id: string; role: string; projectIds?: string[] }[] }
          legacy.projects = (legacy.projects ?? []).map((p) => ({ ...p, adminId: p.adminId ?? legacy.members?.find((m) => m.role === 'manager' && m.projectIds?.includes(p.id))?.id }))
        }
        if (version < 11) {
          // keep each member's role per project, and carry "Approve & issue" across as a permission
          const legacy = state as { projects?: (Project & { approverIds?: string[] })[]; members?: AppUser[] }
          legacy.projects = (legacy.projects ?? []).map(({ approverIds, ...p }) => {
            const team = (legacy.members ?? []).filter((m) => m.role !== 'it' && m.projectIds.includes(p.id))
            const roles = Object.fromEntries(team.map((m) => [m.id, m.role as ProjectRole]))
            const permissions = Object.fromEntries(team.filter((m) => approverIds?.includes(m.id)).map((m) => [m.id, [...PRESETS[m.role as ProjectRole], 'register.approve' as Permission]]))
            return { ...p, roles: { ...roles, ...p.roles }, permissions: { ...permissions, ...p.permissions } }
          })
        }
        return state as never
      },
    }
  )
)

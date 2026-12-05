/**
 * Per-domain playbooks.
 *
 * Every domain works differently: a software project ships code, a project
 * management project ships plans, schedules, registers and reports, a research
 * project ships method and analysis. These playbooks make the builder dynamic
 * instead of assuming every project is a coding project.
 */

export interface DomainPlaybook {
  /** Does the implementation actually produce runnable code? */
  buildsCode: boolean;
  /** What one implementation section is called for this domain. */
  unitNoun: string;
  unitNounPlural: string;
  /** Headline copy for the implementation screen. */
  headline: string;
  subhead: string;
  /** Extra instructions appended to the section-planning prompt. */
  planInstructions: string;
  /** Task instructions used when generating one section. */
  sectionTask: string;
  /** Typical deliverables the AI should draw from. */
  deliverables: string[];
  /** Plain-language primer shown before the student starts the steps. */
  gettingStarted?: {
    title: string;
    intro: string;
    /** What the student physically creates, and in which everyday tool. */
    tools: { label: string; detail: string }[];
    /** How the workflow runs, step by step, in plain words. */
    how: string[];
    note?: string;
  };
}

const CODE_PLAN =
  "Exactly one section must have kind 'structure' (creating the project folder/file structure) and it should come early. All other sections use kind 'step'.";

const codePlaybook = (deliverables: string[]): DomainPlaybook => ({
  buildsCode: true,
  unitNoun: "Step",
  unitNounPlural: "Implementation steps",
  headline: "Implementation steps",
  subhead:
    "Simple steps, in order. Open a step, generate it when you're ready, then confirm to move on.",
  planInstructions: CODE_PLAN,
  sectionTask:
    "Produce runnable code for THIS section only, split into SMALL PARTS. Each block is one small logical part, with a short simple title and 2-4 plain-language bullets explaining just that part. NEVER put installation commands and the rest of the code in one block. Keep every block short (typically under 20 lines) and continue directly from the previous sections' code (same variable names, same file conventions). Write BEGINNER-FRIENDLY code: simple, readable, straight-line steps with clear descriptive variable names and a short comment above each important line. Prefer the simplest efficient approach over clever one-liners, custom classes, decorators, deep nesting or heavy abstractions.",
  deliverables,
});

const cybersecurityBase = codePlaybook([
  "Authorization and scope",
  "Asset inventory",
  "Threat model",
  "Security controls",
  "Safe validation",
  "Findings and risk ratings",
  "Mitigation and retesting",
  "Final security report",
]);

const CYBERSECURITY: DomainPlaybook = {
  ...cybersecurityBase,
  planInstructions:
    `${CODE_PLAN} This is a DEFENSIVE CYBERSECURITY project. Start by documenting written authorization, scope, rules of engagement and a safe test environment. Focus on threat modelling, secure configuration or coding, detection, risk assessment, mitigation and validation. Keep all testing to systems the student owns, has explicit permission to assess, or an isolated training lab. Never plan attacks against public or third-party targets. Do not generate credential theft, malware, stealth, persistence, evasion, data exfiltration, destructive actions or denial-of-service work.`,
  sectionTask:
    `${cybersecurityBase.sectionTask} SECURITY BOUNDARIES: Keep code defensive and limited to the project’s authorized scope. Use local mock data, owned systems or intentionally vulnerable training labs for validation. Never include credential harvesting, malware, stealth, persistence, evasion, exfiltration, destructive commands, denial-of-service or instructions to attack real third-party systems. Prefer secure defaults, least privilege, input validation, logging, patching and clear remediation.`,
};

const nonCodePlaybook = (
  o: Omit<DomainPlaybook, "buildsCode" | "unitNoun" | "unitNounPlural"> &
    Partial<Pick<DomainPlaybook, "unitNoun" | "unitNounPlural">>,
): DomainPlaybook => ({
  buildsCode: false,
  unitNoun: o.unitNoun ?? "Deliverable",
  unitNounPlural: o.unitNounPlural ?? "Project deliverables",
  ...o,
});

const PM_DELIVERABLES = [
  "Project definition (what, why, for whom, success criteria, in scope vs out of scope)",
  "Project charter and objectives",
  "Stakeholder map and RACI responsibility matrix",
  "Scope statement and work breakdown structure (WBS)",
  "Schedule with tasks, durations, dependencies and milestones (Gantt-style table)",
  "Resource plan and budget estimate",
  "Risk register with likelihood, impact and mitigation",
  "Communication plan and reporting cadence",
  "Change control / scope-creep handling process",
  "Progress tracking: status report, % complete, blockers, schedule and budget variance",
  "Quality plan and acceptance criteria",
  "Closure: deliverable sign-off, lessons learned, archive and resource release",
];

const PM: DomainPlaybook = nonCodePlaybook({
  unitNoun: "Deliverable",
  unitNounPlural: "Project management deliverables",
  headline: "Project management plan",
  subhead:
    "Each step produces a real management deliverable — charter, WBS, schedule, risk register, status reports and closure. No coding required.",
  planInstructions:
    "This is a PROJECT MANAGEMENT project. There is NO CODE anywhere. Every section is a management deliverable a project manager actually produces, in real project order: define the project, plan the work, plan people and responsibilities, plan the schedule, plan cost and resources, plan risk, plan communication, execute and track progress, control scope and change, then close the project with lessons learned. Titles must be plain deliverable names such as 'Define the Project', 'Project Charter', 'Stakeholder Map', 'Scope and WBS', 'Schedule and Dependencies', 'Budget and Resources', 'Risk Register', 'Communication Plan', 'Track Progress', 'Close the Project'. Never use a 'structure' section. NEVER mention programming, terminals, command line, shells, installing packages, repositories, IDEs or any developer tooling. The reader is not technical: assume the deliverables are written in Word, Excel/Google Sheets and PowerPoint. All sections after the first use kind 'step'.",
  sectionTask:
    "Produce the actual management deliverable for THIS section as a real, usable document — never code. Split it into 2-5 blocks. For each block, put the deliverable content itself in `code` as clean plain text or a markdown table (for example a WBS list, a schedule table with Task | Duration | Dependency | Owner, a RACI matrix, or a risk register table with Risk | Likelihood | Impact | Mitigation | Owner), and use `explanation` for 2-4 plain-language bullets telling the student how to read, use and defend it. In the FIRST bullet of each block, say plainly where this content goes — e.g. 'Paste this table into a new sheet in Excel called Schedule' or 'Add this as a section in your Word charter document'. Fill the tables with realistic, project-specific rows — never placeholders like 'TBD'. STRICTLY FORBIDDEN: code, terminal or command-line instructions, install commands, file paths, repositories, or any developer tool. Set `language` to 'markdown', return an empty `files` array and null `structure`.",
  deliverables: PM_DELIVERABLES,
  gettingStarted: {
    title: "Before you start — how this project gets made",
    intro:
      "This is a management project, so you won't write any code or use a terminal. Everything you produce here is an ordinary document you can open, edit, print and hand in.",
    tools: [
      {
        label: "Word (or Google Docs)",
        detail:
          "Your written documents: project charter, scope statement, communication plan, status reports and the closure report.",
      },
      {
        label: "Excel (or Google Sheets)",
        detail:
          "Your tables: work breakdown structure, schedule with dates and dependencies, budget, RACI matrix and risk register.",
      },
      {
        label: "PowerPoint (or Google Slides)",
        detail: "Your final presentation and viva slides summarising the project.",
      },
    ],
    how: [
      "Open a step below and press Generate — the AI drafts that deliverable for your project.",
      "Copy the text or table it gives you into the matching Word or Excel file.",
      "Edit the details so they fit your real project — dates, names, costs and risks.",
      "Confirm the step to move on. Each step builds on the one before it.",
    ],
    note: "Keep all files in one folder (for example 'Project Documents') so your charter, schedule, budget and reports stay together for submission.",
  },
});

const RESEARCH: DomainPlaybook = nonCodePlaybook({
  unitNoun: "Stage",
  unitNounPlural: "Research stages",
  headline: "Research plan",
  subhead:
    "Each stage produces part of your study — problem, literature, method, data, analysis, findings.",
  planInstructions:
    "This is a RESEARCH project. Sections are research stages (research problem, literature review, research questions and hypotheses, methodology, data collection plan, analysis plan, findings, discussion, limitations, conclusion). Only include code if the study genuinely requires an analysis script; otherwise write no code. Never use a 'structure' section.",
  sectionTask:
    "Produce the written research content for THIS stage. Use `code` only when a short analysis snippet is genuinely needed; otherwise leave `code` empty and put the substance in `explanation` as clear academic prose or structured points (e.g. a comparison table of prior studies, a variable table, a sampling plan). Set `language` to 'markdown', return an empty `files` array and null `structure`.",
  deliverables: [
    "Research problem and rationale",
    "Literature review matrix",
    "Research questions and hypotheses",
    "Methodology and study design",
    "Sampling and data collection plan",
    "Analysis plan",
    "Findings, discussion and limitations",
  ],
});

const BUSINESS: DomainPlaybook = nonCodePlaybook({
  unitNoun: "Deliverable",
  unitNounPlural: "Business deliverables",
  headline: "Business plan steps",
  subhead: "Each step produces a business deliverable — no coding required.",
  planInstructions:
    "This is a BUSINESS / MANAGEMENT project. Sections are business deliverables (problem and opportunity, market and competitor analysis, customer segments, value proposition, business model, operations plan, financial projections, go-to-market, risks, recommendations). No code, no 'structure' section.",
  sectionTask:
    "Produce the real business deliverable for THIS section. Put tables and frameworks (SWOT, competitor matrix, cost breakdown, projections) in `code` as markdown tables and use `explanation` for 2-4 plain-language bullets. Never write programming code. Set `language` to 'markdown', return an empty `files` array and null `structure`.",
  deliverables: [
    "Problem and opportunity",
    "Market and competitor analysis",
    "Value proposition and segments",
    "Business model and operations",
    "Financials and projections",
    "Go-to-market and risks",
  ],
});

const PLAYBOOKS: Record<string, DomainPlaybook> = {
  project_management: PM,
  research: RESEARCH,
  business: BUSINESS,
  software: codePlaybook(["Architecture", "Features", "Tests", "Deployment"]),
  it: codePlaybook(["Requirements", "Setup & configuration", "Automation", "Testing & runbook"]),
  web: codePlaybook(["Pages", "API", "Database", "Deployment"]),
  mobile: codePlaybook(["Screens", "State", "Device APIs", "Builds"]),
  data_science: codePlaybook(["Dataset", "EDA", "Model", "Evaluation"]),
  ml_ai: codePlaybook(["Dataset", "Training", "Evaluation", "Serving"]),
  analytics: codePlaybook(["Data", "Cleaning", "Analysis", "Dashboard"]),
  cybersecurity: CYBERSECURITY,
  cloud: codePlaybook(["Architecture", "Provisioning", "Deployment", "Reliability"]),
  iot: codePlaybook(["Hardware", "Firmware", "Connectivity", "Dashboard"]),
  engineering: codePlaybook(["Design", "Simulation", "Build", "Validation"]),
};

const DEFAULT_PLAYBOOK = codePlaybook(["Plan", "Build", "Test", "Document"]);

export function getPlaybook(domain: string | null | undefined): DomainPlaybook {
  return (domain && PLAYBOOKS[domain]) || DEFAULT_PLAYBOOK;
}

export const domainBuildsCode = (domain: string | null | undefined) =>
  getPlaybook(domain).buildsCode;

/* ------------------------------------------------------------------ */
/* Project Management: fixed artifact sequence                         */
/* ------------------------------------------------------------------ */

export interface PmProfile {
  industry: string;
  methodology: string;
  duration: string;
}

export interface FixedSection {
  title: string;
  question: string;
  objective: string;
  kind: "overview" | "step";
}

/** Every PM project produces exactly these artifacts, in this order. */
export const PM_ARTIFACT_PLAN: FixedSection[] = [
  {
    title: "Problem Statement",
    question: "What problem does this project solve and what does success look like?",
    objective:
      "Explain the problem, the proposed solution, the business objectives and the success criteria — no tables yet.",
    kind: "overview",
  },
  { title: "Project Charter", question: "Why does this project exist and who authorises it?", objective: "Write the charter: purpose, objectives, high-level scope, sponsor, project manager, budget envelope and milestones.", kind: "step" },
  { title: "Stakeholder Register", question: "Who is involved and what do they care about?", objective: "List every stakeholder with role, interest, influence and engagement approach.", kind: "step" },
  { title: "Requirements", question: "What exactly must the project deliver?", objective: "Capture numbered functional and non-functional requirements with priority and acceptance criteria.", kind: "step" },
  { title: "Scope Statement", question: "What is in scope and what is not?", objective: "Define deliverables, boundaries, assumptions, constraints and explicit exclusions.", kind: "step" },
  { title: "Work Breakdown Structure (WBS)", question: "How does the work break into manageable pieces?", objective: "Produce a numbered WBS down to work-package level.", kind: "step" },
  { title: "Task Breakdown", question: "What are the actual tasks under each work package?", objective: "List tasks with IDs, owners, effort estimates and deliverable produced.", kind: "step" },
  { title: "Dependencies", question: "Which tasks depend on which?", objective: "Map predecessor/successor relationships, dependency type and the critical path.", kind: "step" },
  { title: "Gantt / Schedule", question: "When does each task happen?", objective: "Build a week-by-week schedule table with start, finish, duration, dependency and milestone markers.", kind: "step" },
  { title: "Resource Plan", question: "Who and what is needed, and when?", objective: "Allocate people, roles, effort and other resources across the schedule, and estimate cost.", kind: "step" },
  { title: "Risk Register", question: "What could go wrong and how will you handle it?", objective: "List risks with likelihood, impact, score, response strategy and owner.", kind: "step" },
  { title: "Communication Plan", question: "Who gets told what, how often?", objective: "Define audiences, messages, channels, frequency and owners for reporting.", kind: "step" },
  { title: "Quality Plan", question: "How will you prove the work is good enough?", objective: "Define quality standards, review/testing activities, metrics and acceptance sign-off.", kind: "step" },
  { title: "Change Management", question: "How are changes requested and approved?", objective: "Define the change control process, change request form fields, approval authority and change log.", kind: "step" },
  { title: "Progress / KPI Tracking", question: "How do you know if the project is on track?", objective: "Define KPIs and produce a status report format with % complete, schedule and budget variance and blockers.", kind: "step" },
  { title: "Final Project Report", question: "What was delivered and how did it perform?", objective: "Write the closure report: outcomes vs objectives, schedule and budget performance, sign-off.", kind: "step" },
  { title: "Lessons Learned", question: "What would you do differently next time?", objective: "Capture what went well, what did not, root causes and recommendations for future projects.", kind: "step" },
];


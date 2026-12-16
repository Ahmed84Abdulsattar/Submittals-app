/** Wording of a subcontractor's page (D42, ADR-0004, docs/05 §15). */

const submittals = (count: string, n: number) => `${count} ${n === 1 ? 'submittal' : 'submittals'}`;
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

export const profileMessages = {
  back: 'Subcontractors',
  overline: 'Subcontractor',
  cells: {
    log: 'Log',
    projects: 'Projects',
    latest: 'Latest submittals',
    approvalRate: 'Approval rate',
    alsoWritten: 'Also written as',
  },
  projectLabel: (code: string, name: string) => `${code} ${name}`,
  scope: {
    allProjects: 'All projects',
    onProject: (name: string) => `On ${name}`,
  },
  logs: {
    title: 'Their logs',
    hint: 'Each log has its own figures, over all projects. Choose one to see it below.',
    approved: 'approved',
    ofLatest: (count: string) => `of ${count} latest`,
    onProjects: (n: number) => `on ${n} ${n === 1 ? 'project' : 'projects'}`,
    firstTime: (rate: string) => `First time ${rate}`,
    overdue: (rate: string) => `Overdue ${rate}`,
    none: 'No submittals in this log',
    shown: 'Shown below',
  },
  performance: {
    title: 'How they perform',
    description: (scope: string) => `${scope}, compared with every subcontractor in the same log.`,
    wholeLog: (value: string) => `Whole log: ${value}`,
    place: {
      label: 'Place by approval rate',
      value: (rank: number, ranked: number) => `${rank} of ${ranked}`,
      sample: (count: string, n: number) => `Based on ${submittals(count, n)}`,
      unranked: 'Not ranked',
      wholeLog: (rate: string) => `Approval rate of the whole log: ${rate}`,
      tooFew: (count: string, n: number, minimum: number) =>
        `Only ${submittals(count, n)}; a place needs at least ${minimum}`,
      help: (minimum: number) =>
        `Subcontractors of this log with at least ${minimum} latest submittals, highest approval rate first. Equal rates share a place.`,
    },
    firstTime: {
      label: 'Approved first time',
      base: (count: string, reviewed: string) => `${count} of ${reviewed} answered at Rev 0`,
      noBase: 'No Rev 0 answered yet',
      help: 'Submittals whose Rev 0 came back A or B, out of those whose Rev 0 came back A, B, C or D.',
    },
    rejection: {
      label: 'Revise / rejected against target',
      met: (target: string) => `Below the ${target} target`,
      missed: (target: string) => `Not below the ${target} target`,
      noTarget: 'Their projects have different targets',
      noRate: 'No submittals',
      help: 'C + D, out of all their latest revisions, against the rejection target of the projects they work on.',
    },
    rounds: {
      label: 'Review rounds',
      base: (count: string, n: number) => `Average over ${submittals(count, n)} sent`,
      noBase: 'Nothing sent yet',
      help: 'How many times a submittal went to the consultant on average: 1 means the first one was enough so far.',
    },
  },
  attention: {
    title: 'Needs attention',
    description: 'The longest waiting first. A row opens in the register.',
    tabs: 'Lists of submittals that need attention',
    overdue: {
      label: 'Overdue',
      days: (n: number) => `${days(n)} overdue`,
      empty: 'Nothing is overdue with the consultant.',
      seeAll: 'See all overdue in the register',
      note: (savedAt: string) => `Overdue days are read from the Excel as it was saved on ${savedAt} (UTC).`,
    },
    underReview: {
      label: 'Under review',
      days: (n: number) => `${days(n)} with the consultant`,
      empty: 'Nothing is under review.',
      seeAll: 'See all under review in the register',
    },
    late: {
      label: 'Late to submit',
      days: (n: number) => `${days(n)} past the planned date`,
      empty: 'Nothing is late against the plan.',
      seeAll: 'See all late to submit in the register',
    },
    failed: 'Could not load this list.',
    retry: 'Try again',
    loading: 'Loading the list',
  },
  breakdown: {
    disciplineTitle: 'By discipline',
    disciplineDescription: 'Out of their latest submittals in each discipline.',
    discipline: 'Discipline',
    categoryTitle: 'By category',
    categoryDescription: 'Out of their latest submittals in each category.',
    category: 'Category',
  },
  projects: {
    title: 'By project',
    caption: 'Their figures per project',
    selectHint: 'Choose a project to see their figures and records on it.',
    columns: {
      project: 'Project',
      total: 'Total',
      approved: 'Approved',
      underReview: 'Under review',
      reviseOrRejected: 'Revise / rejected',
      overdue: 'Overdue',
      approvalRate: 'Approval rate',
    },
    empty: 'No submittals of this subcontractor in this log.',
  },
  progress: {
    title: (scope: string) => `Monthly progress · ${scope}`,
    description: 'Every revision, as the template counts it.',
  },
  records: {
    caption: (scope: string) => `Their submittals · ${scope}`,
  },
  notInLog: {
    title: (log: string) => `No ${log} from this subcontractor`,
    description: 'Choose another log above to see their submittals.',
  },
  notFound: {
    title: 'Subcontractor not found',
    description: 'No submittal names this subcontractor. Go back to the list to find another one.',
  },
} as const;

/** Wording of the Look-ahead screen (ADR-0004). */
export const lookAheadMessages = {
  title: 'Look-ahead',
  subtitle: 'What is planned for submission and what is due back from the consultant.',
  weeks: { label: 'Show the next', two: '2 weeks', four: '4 weeks' },
  late: {
    label: 'Already past their date',
    submit: (count: string) => `${count} late to submit`,
    back: (count: string) => `${count} overdue with the consultant`,
    ages: 'How late the consultant is',
    age: (from: number, to: number | null) => (to === null ? `${from} days or more` : `${from} to ${to} days`),
  },
  tabs: 'What is coming up',
  submit: {
    tab: 'To submit',
    caption: 'Planned for submission',
    date: 'Planned date',
    empty: 'Nothing is planned for submission in these weeks.',
    emptyHint: 'The planned dates come from the Planned Submission Date column of the log.',
  },
  back: {
    tab: 'Due back',
    caption: 'Due back from the consultant',
    date: 'Due date',
    /** Group header of the rows whose due date is before the report date (the Excel was saved before it). */
    passed: 'Date passed, not overdue in the Excel yet',
    empty: 'Nothing is due back from the consultant in these weeks.',
    emptyHint: 'The due date is the submission date plus the review days of the project.',
  },
  weekOf: (day: string) => `Week of ${day}`,
  columns: { project: 'Project', reference: 'Submittal ref. no.', title: 'Title / description', subcontractor: 'Subcontractor' },
  noSubcontractor: 'Not named',
} as const;

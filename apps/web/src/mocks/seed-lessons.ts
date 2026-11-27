import type { CreateLesson } from '@innovo/contracts';

/** Demo lessons learned: a few per demo project (by position in DEMO_PROJECTS), written by the demo admin. */
export const DEMO_LESSONS: readonly (readonly CreateLesson[])[] = [
  [
    {
      title: 'Submit facade mock-up samples before the shop drawings',
      date: '2026-08-12',
      description:
        'The facade shop drawings were returned Code C because the approved sample was not yet on site, which added two review cycles.',
      recommendation:
        'Plan the physical sample approval at least four weeks ahead of the shop drawing submission and link both in the register.',
    },
    {
      title: 'Check Location 2 against the building list before the first upload',
      date: '2026-09-03',
      description:
        'Several rows used a location spelling that is not in the project lists, so they showed warnings in every sync.',
      recommendation:
        'Agree the location list with the consultant at kick-off and let the document controller validate it in the template.',
    },
  ],
  [
    {
      title: 'Return dates must be entered the same day',
      date: '2026-09-21',
      description:
        'Late entry of consultant return dates made the overdue figures look worse than the real review times.',
      recommendation: 'Enter the Date Returned in the log on the day the consultant stamp arrives.',
    },
  ],
];

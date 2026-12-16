import type { CreateLesson, Lesson } from '@innovo/contracts';
import { notFound } from './problem';

/** Published demo lessons learned, written and approved by the demo admin. */
const APPROVED: readonly CreateLesson[] = [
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
];

/** Approved, with a change proposed by the engineer that waits for an admin. */
const WITH_CHANGE: CreateLesson = {
  title: 'Return dates must be entered the same day',
  date: '2026-09-21',
  description:
    'Late entry of consultant return dates made the overdue figures look worse than the real review times.',
  recommendation: 'Enter the Date Returned in the log on the day the consultant stamp arrives.',
};
const PROPOSED_RECOMMENDATION =
  'Enter the Date Returned in the log on the day the consultant stamp arrives, and check the open rows every Thursday.';

const DRAFT: CreateLesson = {
  title: 'Book the crane before the precast delivery is confirmed',
  date: '2026-10-06',
  description: 'Two precast deliveries waited at the gate because the tower crane was booked by another trade.',
  recommendation: 'Reserve the crane slot when the delivery is ordered, not when it is confirmed.',
};

const WAITING: CreateLesson = {
  title: 'Send door hardware samples with the door schedule',
  date: '2026-10-01',
  description: 'The consultant held the door schedule for three weeks until the hardware samples arrived.',
  recommendation: 'Submit the hardware samples and the door schedule in one package.',
};

const RETURNED: CreateLesson = {
  title: 'Waterproofing details need the landscape levels',
  date: '2026-09-28',
  description: 'The podium waterproofing drawings were revised twice after the landscape levels changed.',
  recommendation: 'Freeze the landscape levels first.',
};
const RETURN_NOTE = 'Say who freezes the levels and by when, so that another project can follow it.';

type Person = Lesson['author'];

function personOf(people: Readonly<Record<string, Person>>, id: string): Person {
  const found = people[id];
  if (found === undefined) throw notFound(`Demo user "${id}"`);
  return found;
}

const withChange = (lesson: Lesson, by: Person, now: string): Lesson => ({
  ...lesson,
  changePending: true,
  pendingChange: {
    ...WITH_CHANGE,
    recommendation: PROPOSED_RECOMMENDATION,
    reviewNote: null,
    status: 'IN_REVIEW',
    proposedBy: by,
    proposedAt: now,
  },
});

/** At least one lesson per state of the review: approved, approved with a pending change, draft, waiting, returned. */
export function demoLessons(people: Readonly<Record<string, Person>>, now: string, newId: () => string): Lesson[] {
  const admin = personOf(people, 'u-admin');
  const manager = personOf(people, 'u-tm');
  const engineer = personOf(people, 'u-eng');
  const draft = (text: CreateLesson, author: Person): Lesson => ({
    ...text,
    id: newId(),
    author,
    status: 'DRAFT',
    reviewNote: null,
    submittedAt: null,
    reviewedBy: null,
    reviewedAt: null,
    changePending: false,
    pendingChange: null,
    createdAt: now,
    updatedAt: now,
  });
  const waiting = (text: CreateLesson, author: Person): Lesson => ({
    ...draft(text, author),
    status: 'IN_REVIEW',
    submittedAt: now,
  });
  const reviewed = { reviewedBy: admin, reviewedAt: now };
  const approved = (text: CreateLesson, author: Person): Lesson => ({
    ...waiting(text, author),
    ...reviewed,
    status: 'APPROVED',
  });
  return [
    ...APPROVED.map((text) => approved(text, admin)),
    withChange(approved(WITH_CHANGE, manager), engineer, now),
    draft(DRAFT, engineer),
    waiting(WAITING, manager),
    { ...waiting(RETURNED, engineer), ...reviewed, status: 'CHANGES_REQUESTED', reviewNote: RETURN_NOTE },
  ];
}

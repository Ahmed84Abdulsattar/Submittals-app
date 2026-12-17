import { CreateUserSchema, type Role, type User } from '@innovo/contracts';
import { ApiError } from '@/shared/api';
import { usersMessages as m } from '../messages';

export const ROLES: readonly Role[] = ['ADMIN', 'TECHNICAL_MANAGER', 'ENGINEER', 'VIEWER'];
export const ROLE_OPTIONS = ROLES.map((role) => ({ value: role, label: m.roles[role] }));

export interface UserDraft {
  email: string;
  name: string;
  role: Role;
  projectIds: string[];
}

export type DraftErrors = Partial<Record<keyof UserDraft | 'form', string>>;

const DRAFT_KEYS = ['email', 'name', 'role', 'projectIds'] as const;

export const emptyDraft = (): UserDraft => ({ email: '', name: '', role: 'ENGINEER', projectIds: [] });

export const draftOf = (user: User): UserDraft => ({
  email: user.email,
  name: user.name,
  role: user.role,
  projectIds: [...user.projectIds],
});

/** Checks a new account with the API's own schema; the domain rule is the one the server enforces too. */
export function checkCreate(draft: UserDraft, domain: string): DraftErrors {
  const errors: DraftErrors = {};
  const email = draft.email.trim().toLowerCase();
  if (email === '') errors.email = m.form.emailRequired;
  else if (!CreateUserSchema.shape.email.safeParse(email).success) {
    errors.email = m.form.emailInvalid;
  } else if (domain !== '' && !email.endsWith(`@${domain.toLowerCase()}`)) {
    errors.email = m.form.emailDomain(domain);
  }
  if (draft.name.trim() === '') errors.name = m.form.nameRequired;
  return errors;
}

export function checkEdit(draft: UserDraft): DraftErrors {
  return draft.name.trim() === '' ? { name: m.form.nameRequired } : {};
}

/** Why the API refused to disable or demote an administrator (409), else undefined. */
export function refusalOf(error: unknown): string | undefined {
  if (!(error instanceof ApiError) || error.code !== 'CONFLICT') return undefined;
  if (error.reason.code !== 'OWN_ACCOUNT') return m.statusChange.lastAdmin;
  return error.problem?.errors?.[0]?.path === 'role' ? m.ownRole : m.disable.ownAccount;
}

/** The field (or form) message of a failed create / update, by the API's stable code. */
export function saveFailure(error: unknown, domain: string): DraftErrors {
  if (error instanceof ApiError) {
    if (error.code === 'EMAIL_DOMAIN_NOT_ALLOWED') return { email: m.form.emailDomain(domain) };
    if (error.code === 'EMAIL_TAKEN') return { email: m.form.emailTaken };
    if (error.code === 'CONFLICT') return { form: refusalOf(error) ?? m.form.saveFailed };
    const first = error.problem?.errors?.[0];
    if (error.code === 'VALIDATION_FAILED' && first) {
      const field = DRAFT_KEYS.find((key) => key === first.path.split('.')[0]) ?? 'form';
      return { [field]: first.message };
    }
  }
  return { form: m.form.saveFailed };
}

/** Names of the projects of a user, or the admin wording. */
export function projectsLabel(user: User, names: ReadonlyMap<string, string>): string {
  if (user.role === 'ADMIN') return m.allProjects;
  const list = user.projectIds.map((id) => names.get(id) ?? id);
  return list.length === 0 ? m.noProjects : list.join(', ');
}

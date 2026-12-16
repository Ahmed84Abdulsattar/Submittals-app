import { CreateIdeaSchema, type CreateIdea, type Idea } from '@innovo/contracts';
import { ideasMessages as m } from '../messages';

/** The form's state: text only, so the inputs stay controlled; a blank category is sent as null. */
export interface IdeaDraft {
  title: string;
  category: string;
  description: string;
}

export type DraftKey = keyof IdeaDraft;
export type DraftErrors = Partial<Record<DraftKey, string>>;

export const emptyDraft: IdeaDraft = { title: '', category: '', description: '' };

export const draftOf = (idea: Idea): IdeaDraft => ({
  title: idea.title,
  category: idea.category ?? '',
  description: idea.description,
});

export type Checked = { ok: true; input: CreateIdea } | { ok: false; errors: DraftErrors };

/** Checks the draft with the API's own Zod schema. */
export function checkDraft({ title, category, description }: IdeaDraft): Checked {
  const parsed = CreateIdeaSchema.safeParse({ title, description, category: category.trim() === '' ? null : category });
  if (parsed.success) return { ok: true, input: parsed.data };
  const errors: DraftErrors = {};
  for (const problem of parsed.error.issues) {
    const key = String(problem.path[0]) as DraftKey;
    errors[key] ??= problem.code === 'too_small' ? m.form.required(key) : problem.message;
  }
  return { ok: false, errors };
}

'use client';

import { Kbd, Modal, useShortcutList, type ShortcutInfo } from '@innovo/ui';
import { commandMessages as m } from './messages';

/** Shortcuts every page has, even before a page registers its own (the palette registers Ctrl/⌘ K itself). */
const ALWAYS: readonly ShortcutInfo[] = [
  { spec: 'mod+k', description: m.sheet.palette, group: m.sheet.general },
];

/** Groups in order of first appearance; "General" first. */
export function groupShortcuts(
  list: readonly ShortcutInfo[],
): { group: string; items: ShortcutInfo[] }[] {
  const seen = new Set<string>();
  const all = [...ALWAYS, ...list].filter((s) =>
    seen.has(s.spec) ? false : (seen.add(s.spec), true),
  );
  const groups = new Map<string, ShortcutInfo[]>();
  all.forEach((s) => {
    const g = s.group ?? m.sheet.general;
    groups.set(g, [...(groups.get(g) ?? []), s]);
  });
  return [...groups.entries()].map(([group, items]) => ({ group, items }));
}

/** The `?` sheet: every shortcut registered right now (the page's own included), as key caps beside their meaning. */
export function ShortcutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const list = useShortcutList();
  if (!open) return null;
  return (
    <Modal open onClose={onClose} title={m.sheet.title} size="md">
      <div className="space-y-5">
        {groupShortcuts(list).map(({ group, items }) => (
          <section key={group} aria-label={group}>
            <h3 className="ui-overline mb-2">{group}</h3>
            <dl className="divide-y divide-hair">
              {items.map((s) => (
                <div key={s.spec} className="flex items-center justify-between gap-4 py-2 text-sm">
                  <dt>{s.description}</dt>
                  <dd>
                    <Kbd shortcut={s.spec} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}

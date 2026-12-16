'use client';

import type { Me } from '@innovo/contracts';
import { Button, Icon, useSidebar } from '@innovo/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { ROLE_LABELS } from './messages';
import { ThemeSwitch } from './theme-switch';
import { CHANGE_PASSWORD_PATH, isBareRoute, sessionMessages as text, useLogout, useMe } from '../session';

/** Closes the menu on Escape (focus returns to the button) and on a click outside it. */
function useDismiss(open: boolean, close: () => void, root: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close();
      root.current?.querySelector('button')?.focus();
    };
    const onPointer = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [open, close, root]);
}

/** First letter of the first and last name ("Amira Admin" -> "AA"; one name -> one letter). */
export const initialsOf = (name: string): string => {
  const parts = name.split(/\s+/).filter(Boolean);
  const picked = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return picked.map((part) => part?.[0]?.toUpperCase() ?? '').join('');
};

function UserBlock({ me, compact, collapsed, open }: { me: Me; compact: boolean; collapsed: boolean; open: boolean }) {
  return (
    <>
      {/* The initials are drawn by CSS (data-initials), not DOM text: decoration that must not become part of the
          visible label the button's name has to start with (WCAG 2.5.3, axe label-content-name-mismatch). */}
      <span
        data-testid="user-avatar"
        data-initials={initialsOf(me.name)}
        aria-hidden="true"
        className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-[13px] font-semibold leading-none text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.35)] before:content-[attr(data-initials)] [[data-theme='dark']_&]:text-[var(--color-slate)]"
      />
      {!compact && !collapsed && (
        <span className="min-w-0 leading-tight">
          <span className="block truncate font-medium">{me.name}</span>{' '}
          <span className="block truncate text-xs text-white/60">{ROLE_LABELS[me.role]}</span>
        </span>
      )}
      {(compact || !collapsed) && (
        <Icon
          name="chevron-down"
          size={16}
          className={`ms-auto shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        />
      )}
    </>
  );
}

/**
 * User menu for the foot of the side panel (and the phone bar with `compact`): initials, name and role;
 * the menu offers the theme switch, change password and sign out. Hidden on the sign-in screens.
 */
export function UserMenu({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname();
  const { me } = useMe();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const { collapsed } = useSidebar();
  useDismiss(open, () => setOpen(false), root);
  if (!me || isBareRoute(pathname)) return null;

  return (
    <div ref={root} className="relative min-w-0">
      <button
        type="button"
        aria-expanded={open}
        aria-label={text.userMenuLabel(me.name, ROLE_LABELS[me.role])}
        title={me.name}
        onClick={() => setOpen((v) => !v)}
        className="ui-focus flex min-h-[var(--nav-row,2.75rem)] w-full items-center gap-3 overflow-hidden cursor-pointer rounded-lg ps-2 pe-3 text-start text-sm transition-[background-color,transform] duration-150 hover:bg-white/8 active:scale-97 active:bg-white/10 aria-expanded:bg-white/10"
      >
        <UserBlock me={me} compact={compact} collapsed={collapsed} open={open} />
      </button>
      {open && <MenuPanel me={me} compact={compact} onNavigate={() => setOpen(false)} />}
    </div>
  );
}

function MenuPanel({ me, compact, onNavigate }: { me: Me; compact: boolean; onNavigate: () => void }) {
  const logout = useLogout();
  return (
    <div className={`absolute z-40 w-64 ${compact ? 'end-0 top-full mt-1' : 'bottom-full start-0 mb-1'} max-w-[calc(100vw-1rem)] rounded-lg border border-line bg-card p-3 text-fg shadow-overlay`}>
      <p className="truncate text-sm font-semibold">{me.name}</p>
      <p className="truncate text-xs text-fg-muted">{me.email}</p>
      <p className="mb-3 text-xs text-fg-muted">{ROLE_LABELS[me.role]}</p>
      <div className="flex flex-col gap-2">
        <ThemeSwitch />
        <Link
          href={CHANGE_PASSWORD_PATH}
          onClick={onNavigate}
          className="ui-focus flex min-h-11 items-center rounded-md px-3 text-sm font-medium hover:bg-hover"
        >
          {text.changePassword}
        </Link>
        <Button variant="secondary" loading={logout.isPending} onClick={() => logout.mutate()}>
          {text.logOut}
        </Button>
        {logout.isError && (
          <p role="alert" className="text-sm font-medium">
            {text.logOutFailed}
          </p>
        )}
      </div>
    </div>
  );
}

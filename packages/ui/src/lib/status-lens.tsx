import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

/**
 * Status lens (section 14.3 Dashboard signature). Hover or focus a status letter anywhere (hero chip, Key, a segment,
 * a donut slice) and every chart dims the other statuses to 24 % in 160 ms; click or Enter pins it (the page turns the
 * pin into a filter chip); Esc unpins. One context per page; charts read it and never recompute data.
 */
export interface StatusLensState {
  /** Letters lit now: the pinned lens, else the hovered one; null when no lens is on. */
  lens: readonly string[] | null;
  pinned: readonly string[] | null;
  hover: (codes: readonly string[] | null) => void;
  /** Pins these letters; pinning the same letters again unpins. */
  pin: (codes: readonly string[]) => void;
  unpin: () => void;
}

const LensContext = createContext<StatusLensState | null>(null);

/** Splits a series or bucket code ("A·B", "C-D", "UR") into its letters. */
export function lettersOf(code: string | undefined): string[] {
  if (!code) return [];
  return code.split(/[\s·\-–,]+/).filter(Boolean);
}

/** True when the lens is off or the code shares a letter with it (the mark stays at full strength). */
export function inLens(lens: readonly string[] | null, code: string | undefined): boolean {
  if (!lens) return true;
  return lettersOf(code).some((c) => lens.includes(c));
}

const same = (a: readonly string[] | null, b: readonly string[]) =>
  a !== null && a.length === b.length && a.every((c) => b.includes(c));

export interface StatusLensProviderProps {
  /** Controlled pin (e.g. from the URL's status filter); omit for an uncontrolled lens. */
  pinned?: readonly string[] | null;
  /** Called on pin / unpin, so the page applies or clears the status filter. */
  onPinChange?: (codes: readonly string[] | null) => void;
  children: ReactNode;
}

export function StatusLensProvider({ pinned: controlled, onPinChange, children }: StatusLensProviderProps) {
  const [hovered, setHovered] = useState<readonly string[] | null>(null);
  const [own, setOwn] = useState<readonly string[] | null>(null);
  const pinned = controlled === undefined ? own : controlled;
  const setPinned = useCallback(
    (codes: readonly string[] | null) => {
      setOwn(codes);
      onPinChange?.(codes);
    },
    [onPinChange],
  );
  const pin = useCallback((codes: readonly string[]) => setPinned(same(pinned, codes) ? null : codes), [pinned, setPinned]);
  const unpin = useCallback(() => setPinned(null), [setPinned]);
  useEffect(() => {
    if (!pinned) return undefined;
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && unpin();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pinned, unpin]);
  const value = useMemo(
    () => ({ lens: pinned ?? hovered, pinned, hover: setHovered, pin, unpin }),
    [pinned, hovered, pin, unpin],
  );
  return <LensContext.Provider value={value}>{children}</LensContext.Provider>;
}

/** The page's lens, or null outside a StatusLensProvider (charts then never dim). */
export function useStatusLens(): StatusLensState | null {
  return useContext(LensContext);
}

/**
 * Handlers that make a button a lens trigger for these letters: pointer enter / focus light the lens, leave / blur
 * clear it, click (and so Enter / Space) pins. Outside a provider they do nothing.
 */
export function useLensTrigger(codes: readonly string[]) {
  const lens = useStatusLens();
  const key = codes.join('|');
  return useMemo(() => {
    const letters = key ? key.split('|') : [];
    return {
      onPointerEnter: () => lens?.hover(letters),
      onPointerLeave: () => lens?.hover(null),
      onFocus: () => lens?.hover(letters),
      onBlur: () => lens?.hover(null),
      // On a button, Enter and Space arrive as a click.
      onClick: () => lens?.pin(letters),
    };
  }, [lens, key]);
}

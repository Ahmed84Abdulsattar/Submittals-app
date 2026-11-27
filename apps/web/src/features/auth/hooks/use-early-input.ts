import { useLayoutEffect, useRef, type Dispatch, type SetStateAction } from 'react';

/**
 * Keeps what was typed (or autofilled) before React hydrated. The page is server-rendered, so a fast typist on a slow
 * browser can fill a field before the controlled inputs take over with their initial '' — the next render would then
 * wipe the text. Right after hydration the inputs' DOM values are copied into the draft (only the non-empty ones that
 * differ from it). Returns `inputRef(key)`, the ref of each field.
 */
export function useEarlyInput<D extends { [K in keyof D]: string }>(setDraft: Dispatch<SetStateAction<D>>) {
  const inputs = useRef(new Map<keyof D, HTMLInputElement>());
  useLayoutEffect(() => {
    const typed = [...inputs.current].map(([key, el]) => [key, el.value] as const).filter(([, value]) => value !== '');
    if (typed.length === 0) return;
    setDraft((d) => {
      if (typed.every(([key, value]) => d[key] === value)) return d;
      const next = { ...d };
      for (const [key, value] of typed) next[key] = value as D[keyof D];
      return next;
    });
  }, [setDraft]);
  return (key: keyof D) => (el: HTMLInputElement | null) => {
    if (el) inputs.current.set(key, el);
    else inputs.current.delete(key);
  };
}

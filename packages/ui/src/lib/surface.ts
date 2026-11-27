import { createContext, useContext } from 'react';

/**
 * True inside a glass surface (a Card). Surfaces that would otherwise draw their own glass (DataTable) read it and
 * stay flat, so a table in a card is never glass inside glass with a lip (audit A7, made the default in D54).
 */
export const OnSurfaceContext = createContext(false);

export const useOnSurface = (): boolean => useContext(OnSurfaceContext);

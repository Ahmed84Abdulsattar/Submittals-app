import { createContext, useContext } from 'react';
import type { TileTarget } from '@/shared/kpi';

/** Opens the register on the rows behind a figure or a bar. */
export type OpenRows = (target: TileTarget) => void;

/** Set by the page; without it the charts only show their figures. */
export const OpenRowsContext = createContext<OpenRows | undefined>(undefined);

export const useOpenRows = (): OpenRows | undefined => useContext(OpenRowsContext);

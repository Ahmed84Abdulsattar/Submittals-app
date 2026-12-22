'use client';

import dynamic from 'next/dynamic';

/** Starts loading the dialog's code: called when a pointer or the keyboard reaches an Export button. */
export const preloadExportDialog = () => import('./export-dialog');

/** The export dialog, loaded only when it is first wanted, not with the register. */
export const ExportDialog = dynamic(() => preloadExportDialog().then((mod) => mod.ExportDialog), { ssr: false });

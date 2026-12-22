'use client';

import dynamic from 'next/dynamic';

/** Starts loading the dialog's code: called when a pointer or the keyboard reaches an "Upload Excel" button. */
export const preloadImportDialog = () => import('./import-dialog');

/** The Upload Excel dialog (with its scan views), loaded only when it is first wanted, not with the page. */
export const ImportDialog = dynamic(() => preloadImportDialog().then((mod) => mod.ImportDialog), { ssr: false });

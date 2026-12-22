import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { Attachment } from '@innovo/contracts';
import { apiWrapper, hang } from '@/shared/api/test-api';
import type { RegisterAccess } from '../hooks/use-access';
import { AttachmentsPanel } from './attachments-panel';

afterEach(cleanup);

const file: Attachment = {
  id: 'a1',
  submittalId: 's1',
  fileName: 'shop-drawing.pdf',
  contentType: 'application/pdf',
  sizeBytes: 2048,
  uploadedBy: { id: 'u1', name: 'Sara' },
  createdAt: '2026-12-01T08:00:00.000Z',
  downloadUrl: '/api/projects/p1/submittals/s1/attachments/a1',
};

const writer: RegisterAccess = {
  ready: true,
  has: () => true,
  canCorrect: false,
  correctionsEnabled: true,
  correctableFields: () => [],
};

const show = (listAttachments: () => Promise<{ items: Attachment[] }>) =>
  render(<AttachmentsPanel projectId="p1" submittalId="s1" access={writer} />, {
    wrapper: apiWrapper({ listAttachments, downloadAttachment: hang, deleteAttachment: hang }),
  });

it('keeps its place with skeleton lines while the list loads', () => {
  show(hang);
  const loading = screen.getByRole('status', { name: 'Loading attachments' });
  expect(loading.querySelectorAll('.ui-skeleton')).toHaveLength(3);
});

it('does not remove a file while it downloads, nor download it while it is removed', async () => {
  show(() => Promise.resolve({ items: [file] }));
  const download = await screen.findByRole('button', { name: 'Download shop-drawing.pdf' });
  fireEvent.click(download);
  await waitFor(() => expect(screen.getByRole('button', { name: /^Remove/ })).toHaveProperty('disabled', true));
});

it('does not download a file while it is removed', async () => {
  show(() => Promise.resolve({ items: [file] }));
  fireEvent.click(await screen.findByRole('button', { name: /^Remove/ }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Download shop-drawing.pdf' })).toHaveProperty('disabled', true));
});

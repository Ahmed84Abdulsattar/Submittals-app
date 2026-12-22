import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Project, ProjectImage } from '@innovo/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { project } from '@/shared/project/test-utils';
import { problem, renderWithSession } from '@/shared/session/test-utils';
import { PhotoCard } from './components/photo-card';
import { DEFAULT_FOCAL_POINT, planOf, toFocalPoint, toImageFocal } from './lib/photo';

afterEach(cleanup);
beforeEach(() => {
  // jsdom has no object URLs: the editor previews a chosen file through one.
  URL.createObjectURL = vi.fn(() => 'blob:chosen');
  URL.revokeObjectURL = vi.fn();
});

const image: ProjectImage = {
  url: '/api/projects/p1/image?size=banner&v=1',
  thumbUrl: '/api/projects/p1/image?size=thumb&v=1',
  focalX: 0.5,
  focalY: 0.35,
  width: 1920,
  height: 1080,
  updatedAt: '2026-11-23T09:00:00.000Z',
};
const withPhoto: Project = { ...project, image };

const fileOf = (type: string, size = 1024) => {
  const file = new File(['x'], 'tower.jpg', { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};
/** The editor is a modal (portalled to the body): its file input lives in the dialog, not the card. */
const choose = (file: File) => {
  const input = within(screen.getByRole('dialog')).getByLabelText('Project photo', { selector: 'input' });
  fireEvent.change(input, { target: { files: [file] } });
};
const dialog = () => screen.queryByRole('dialog');
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
/** The editor's code loads when it is first opened: wait for the dialog. */
const openEditor = async (name: 'Add photo' | 'Change photo') => {
  click(name);
  await screen.findByRole('dialog');
};
const nudgeFocal = () => {
  const handle = screen.getByRole('slider', { name: 'Focal point' });
  fireEvent.keyDown(handle, { key: 'ArrowRight' });
  fireEvent.keyUp(handle, { key: 'ArrowRight' });
};

function renderCard(p: Project, readOnly = false) {
  const api = {
    uploadProjectImage: vi.fn().mockResolvedValue(image),
    updateProjectImageFocal: vi.fn().mockResolvedValue(image),
    deleteProjectImage: vi.fn().mockResolvedValue(undefined),
  };
  renderWithSession(<PhotoCard project={p} readOnly={readOnly} />, api);
  return { api };
}

describe('Project photo draft (D43, D50)', () => {
  it('converts the focal point between the API fractions and the UI percent', () => {
    expect(toFocalPoint({ focalX: 0.5, focalY: 0.35 })).toEqual({ x: 50, y: 35 });
    expect(toImageFocal({ x: 42.4, y: 120 })).toEqual({ focalX: 0.424, focalY: 1 });
  });

  it('plans only the requests the draft needs', () => {
    const file = fileOf('image/png');
    const keep = { file: null, removed: false, focal: toFocalPoint(image) };
    expect(planOf(keep, image)).toEqual({ kind: 'none' });
    expect(planOf({ ...keep, focal: { x: 60, y: 35 } }, image)).toEqual({
      kind: 'focal',
      focal: { focalX: 0.6, focalY: 0.35 },
    });
    expect(planOf({ ...keep, removed: true }, image)).toEqual({ kind: 'remove' });
    expect(planOf({ ...keep, removed: true }, null)).toEqual({ kind: 'none' });
    expect(planOf({ file, removed: false, focal: DEFAULT_FOCAL_POINT }, null)).toEqual({ kind: 'upload', file, focal: null });
  });
});

describe('Project photo in settings (D50)', () => {
  it('shows a read-only preview with one "Change photo" button and no editor', () => {
    renderCard(withPhoto);
    // The photo whole, then the small square as the project dashboard (48 px) and the lists (28 px) show it.
    expect(screen.getByRole('img', { name: `Photo of ${project.name}` }).getAttribute('src')).toBe(image.url);
    const thumbs = screen.getByTestId('photo-thumbs');
    expect([...thumbs.querySelectorAll('.ui-thumb')].map((t) => t.getAttribute('data-size'))).toEqual(['lg', 'sm']);
    expect([...thumbs.querySelectorAll('.ui-thumb img')].map((i) => i.getAttribute('src'))).toEqual([image.thumbUrl, image.thumbUrl]);
    expect(thumbs.textContent).toContain('Project dashboard');
    expect(thumbs.textContent).toContain('Lists and project picker');
    // No banner any more: the dashboard has none.
    expect(screen.queryByText('Dashboard banner')).toBeNull();
    // D54: caption and action on one row, the action inside the figure caption.
    expect(screen.getByRole('button', { name: 'Change photo' }).closest('figcaption')?.textContent).toContain('focal point');
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(screen.queryByRole('slider', { name: 'Focal point' })).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(dialog()).toBeNull();
  });

  it('Add photo, choose, Save: uploads, closes the editor and confirms', async () => {
    const { api } = renderCard(project);
    await openEditor('Add photo');
    expect(dialog()).toBeTruthy();
    const file = fileOf('image/jpeg');
    choose(file);
    expect(screen.getByRole('slider', { name: 'Focal point' })).toBeTruthy();
    expect(api.uploadProjectImage).not.toHaveBeenCalled();
    click('Save');
    await waitFor(() => expect(dialog()).toBeNull());
    expect(api.uploadProjectImage).toHaveBeenCalledWith('p1', file);
    expect(api.updateProjectImageFocal).not.toHaveBeenCalled();
    expect(screen.getByText('Photo saved')).toBeTruthy();
  });

  it('a moved focal point of a new photo follows the upload as a PATCH', async () => {
    const { api } = renderCard(withPhoto);
    await openEditor('Change photo');
    choose(fileOf('image/png'));
    nudgeFocal();
    click('Save');
    await waitFor(() => expect(dialog()).toBeNull());
    expect(api.uploadProjectImage).toHaveBeenCalledOnce();
    expect(api.updateProjectImageFocal).toHaveBeenCalledWith('p1', { focalX: 0.51, focalY: 0.35 });
  });

  it('a focal point move is saved as fractions on Save, not before', async () => {
    const { api } = renderCard(withPhoto);
    await openEditor('Change photo');
    nudgeFocal();
    expect(api.updateProjectImageFocal).not.toHaveBeenCalled();
    click('Save');
    await waitFor(() => expect(dialog()).toBeNull());
    expect(api.updateProjectImageFocal).toHaveBeenCalledWith('p1', { focalX: 0.51, focalY: 0.35 });
    expect(api.uploadProjectImage).not.toHaveBeenCalled();
  });

  it('Cancel discards a removal and a new file: nothing is sent, the editor closes', async () => {
    const { api } = renderCard(withPhoto);
    await openEditor('Change photo');
    click('Remove');
    expect(screen.getByText('The photo will be removed when you save.')).toBeTruthy();
    choose(fileOf('image/png'));
    click('Cancel');
    expect(dialog()).toBeNull();
    expect(api.deleteProjectImage).not.toHaveBeenCalled();
    expect(api.uploadProjectImage).not.toHaveBeenCalled();
    // Reopened, the editor starts from the saved photo again.
    await openEditor('Change photo');
    expect(screen.getByRole('button', { name: 'Remove' })).toBeTruthy();
  });

  it('Remove, Save: sends the DELETE, closes and confirms', async () => {
    const { api } = renderCard(withPhoto);
    await openEditor('Change photo');
    click('Remove');
    expect(api.deleteProjectImage).not.toHaveBeenCalled();
    click('Save');
    await waitFor(() => expect(dialog()).toBeNull());
    expect(api.deleteProjectImage).toHaveBeenCalledWith('p1');
    expect(screen.getByText('Photo removed')).toBeTruthy();
  });

  it('Save without changes just closes', async () => {
    const { api } = renderCard(withPhoto);
    await openEditor('Change photo');
    click('Save');
    expect(dialog()).toBeNull();
    expect(api.updateProjectImageFocal).not.toHaveBeenCalled();
  });

  it('checks type and size before a file is kept', async () => {
    renderCard(project);
    await openEditor('Add photo');
    choose(fileOf('image/gif'));
    expect(screen.getByRole('alert').textContent).toContain('Choose a JPG, PNG or WebP photo.');
    choose(fileOf('image/png', 6 * 1024 * 1024));
    expect(screen.getByRole('alert').textContent).toContain('Choose one up to 5 MB');
    expect(screen.queryByRole('slider', { name: 'Focal point' })).toBeNull();
  });

  it('keeps the editor open with the server sentence when Save is refused', async () => {
    const { api } = renderCard(project);
    api.uploadProjectImage.mockRejectedValue(problem(422, 'IMAGE_INVALID', 'This file is not a readable image.'));
    await openEditor('Add photo');
    choose(fileOf('image/webp'));
    click('Save');
    expect((await screen.findByRole('alert')).textContent).toContain('This file is not a readable image.');
    expect(dialog()).toBeTruthy();
    expect(screen.queryByText('Photo saved')).toBeNull();
  });

  it('explains a failed removal and keeps the editor open', async () => {
    const { api } = renderCard(withPhoto);
    api.deleteProjectImage.mockRejectedValue(new Error('down'));
    await openEditor('Change photo');
    click('Remove');
    click('Save');
    expect((await screen.findByRole('alert')).textContent).toContain('The photo could not be removed.');
    expect(dialog()).toBeTruthy();
  });

  it('is read-only without the photo permission', () => {
    renderCard(withPhoto, true);
    expect(screen.getByTestId('photo-thumbs')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Change photo|Add photo/ })).toBeNull();
    expect(screen.getByText('Only administrators can change the photo.')).toBeTruthy();
    cleanup();
    renderCard(project, true);
    expect(screen.getByText('This project has no photo yet.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add photo' })).toBeNull();
  });
});

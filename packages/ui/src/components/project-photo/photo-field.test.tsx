import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { focalForKey } from './focal-picker';
import { PhotoField, type PhotoFieldProps } from './photo-field';
import { formatFileSize, photoHint, validatePhotoFile } from './photo-validate';

const MB = 1024 * 1024;
const file = (type: string, size: number, name = 'photo') => {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

function setup(overrides: Partial<PhotoFieldProps> = {}) {
  const props = {
    label: 'Project photo',
    value: null,
    onFileSelect: vi.fn(),
    onFocalChange: vi.fn(),
    onRemove: vi.fn(),
    code: 'i128',
    thumbPlaces: [
      { size: 'lg' as const, label: 'Project dashboard' },
      { size: 'sm' as const, label: 'Lists and project picker' },
    ],
    ...overrides,
  };
  const view = render(<PhotoField {...props} />);
  const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
  return { ...view, props, input };
}

const choose = (input: HTMLInputElement, f: File) =>
  fireEvent.change(input, { target: { files: [f] } });

describe('photo rules', () => {
  it('formats the hint and sizes like the API rules', () => {
    expect(photoHint()).toBe('JPG, PNG or WebP, up to 5 MB');
    expect(formatFileSize(7.24 * MB)).toBe('7.2 MB');
    expect(formatFileSize(820 * 1024)).toBe('820 KB');
  });

  it('refuses other types and files over 5 MB, with a message that says what to do', () => {
    expect(validatePhotoFile({ type: 'image/gif', size: 10 })).toBe(
      'Choose a JPG, PNG or WebP photo.',
    );
    expect(validatePhotoFile({ type: 'image/png', size: 6 * MB })).toBe(
      'This photo is 6 MB. Choose one up to 5 MB.',
    );
    expect(validatePhotoFile({ type: 'image/webp', size: 5 * MB })).toBeNull();
  });

  it('moves the focal point 1 % per arrow, 10 % with Shift, Home / End to the edges, clamped', () => {
    const f = { x: 50, y: 35 };
    expect(focalForKey(f, 'ArrowRight', false)).toEqual({ x: 51, y: 35 });
    expect(focalForKey(f, 'ArrowUp', true)).toEqual({ x: 50, y: 25 });
    expect(focalForKey({ x: 95, y: 0 }, 'ArrowRight', true)).toEqual({ x: 100, y: 0 });
    expect(focalForKey(f, 'Home', false)).toEqual({ x: 0, y: 35 });
    expect(focalForKey(f, 'End', false)).toEqual({ x: 100, y: 35 });
    expect(focalForKey(f, 'a', false)).toBeNull();
  });
});

describe('PhotoField', () => {
  it('starts as a drop zone with a real file button and the size / type hint', () => {
    setup();
    const group = screen.getByRole('group', { name: 'Project photo' });
    expect(group).toHaveAccessibleDescription('JPG, PNG or WebP, up to 5 MB');
    expect(screen.getByRole('button', { name: 'Choose photo' })).toBeEnabled();
    expect(screen.queryByRole('slider')).toBeNull();
  });

  it('hands a valid file to the caller, and keeps an invalid one with an announced error', () => {
    const { input, props } = setup();
    choose(input, file('image/gif', 100));
    expect(props.onFileSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a JPG, PNG or WebP photo.');
    choose(input, file('image/jpeg', 2 * MB));
    expect(props.onFileSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('takes a dropped photo', () => {
    const { props } = setup();
    const group = screen.getByRole('group', { name: 'Project photo' });
    const photo = file('image/png', MB);
    const transfer = { types: ['Files'], files: [photo], dropEffect: 'none' };
    fireEvent.dragEnter(group, { dataTransfer: transfer });
    expect(screen.getByText('Drop to upload')).toBeInTheDocument();
    const drop = createEvent.drop(group, { dataTransfer: transfer });
    fireEvent(group, drop);
    expect(props.onFileSelect).toHaveBeenCalledWith(photo);
  });

  it('with a photo shows the whole photo with the focal handle, the thumbnails with the crop, Replace and Remove', () => {
    const { props, container } = setup({ value: { url: '/p.jpg', focal: { x: 40, y: 30 } } });
    expect(screen.queryByText('Dashboard banner')).toBeNull();
    expect(container.querySelector('.ui-photo-banner')).toBeNull();
    const thumbs = [...container.querySelectorAll('.ui-thumb')];
    expect(thumbs.map((t) => t.getAttribute('data-size'))).toEqual(['lg', 'sm']);
    for (const thumb of thumbs) expect(thumb.querySelector('img')).toHaveStyle({ objectPosition: '40% 30%' });
    expect(screen.getByText('Project dashboard')).toBeInTheDocument();
    expect(screen.getByText('Lists and project picker')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(props.onRemove).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Replace' })).toBeEnabled();
  });

  it('moves the focal point with the arrow keys, previews it live and saves once per gesture', () => {
    const { props, container } = setup({ value: { url: '/p.jpg', focal: { x: 40, y: 30 } } });
    const slider = screen.getByRole('slider', { name: 'Focal point' });
    expect(slider).toHaveAttribute('aria-valuetext', '40% across, 30% down');
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    fireEvent.keyDown(slider, { key: 'ArrowDown', shiftKey: true });
    expect(props.onFocalChange).not.toHaveBeenCalled();
    expect(slider).toHaveAttribute('aria-valuetext', '41% across, 40% down');
    expect(container.querySelector('.ui-thumb img')).toHaveStyle({ objectPosition: '41% 40%' });
    fireEvent.keyUp(slider, { key: 'ArrowDown' });
    expect(props.onFocalChange).toHaveBeenCalledExactlyOnceWith({ x: 41, y: 40 });
  });

  it('is locked while busy and says so without a spinner; shows a server error', () => {
    setup({
      value: { url: '/p.jpg', focal: { x: 50, y: 50 } },
      busy: true,
      error: 'The image cannot be used',
    });
    expect(screen.getByRole('button', { name: 'Replace' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled();
    expect(screen.getByRole('slider')).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Uploading photo…');
    expect(screen.getByRole('group')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('The image cannot be used');
    expect(document.querySelector('.ui-spinner')).toBeNull();
  });
});

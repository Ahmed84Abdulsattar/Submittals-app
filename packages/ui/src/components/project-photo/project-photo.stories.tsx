import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { samplePhoto, sampleTiles } from '../../stories/photo-fixtures';
import type { FocalPoint } from './focal';
import { PhotoField, type PhotoFieldValue } from './photo-field';
import { ProjectThumb } from './project-thumb';

/* D43 project photo: thumbnails, their preview and the settings photo field. Switch Theme for light and dark. */
const meta = { title: 'Patterns/Project photo', parameters: { layout: 'padded' } } satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Thumbnails: Story = {
  render: () => (
    <ul className="grid gap-3">
      {sampleTiles.map((t, i) => (
        <li key={t.id} className="flex items-center gap-3 text-sm text-fg">
          <ProjectThumb
            photoUrl={t.photoUrl}
            code={t.code}
            size={(['sm', 'md', 'lg'] as const)[i % 3]}
          />
          <span className="font-medium">{t.code}</span> {t.name}
        </li>
      ))}
    </ul>
  ),
};

function PhotoFieldDemo({
  initial,
  busy,
  error,
}: {
  initial: PhotoFieldValue | null;
  busy?: boolean;
  error?: string;
}) {
  const [value, setValue] = useState(initial);
  const save = (focal: FocalPoint) => setValue((v) => (v ? { ...v, focal } : v));
  return (
    <div style={{ maxInlineSize: 720 }}>
      <PhotoField
        label="Project photo"
        value={value}
        onFileSelect={(file) =>
          setValue({ url: URL.createObjectURL(file), focal: { x: 50, y: 35 } })
        }
        onFocalChange={save}
        onRemove={() => setValue(null)}
        code="i128"
        busy={busy}
        error={error}
      />
    </div>
  );
}

export const PhotoFieldEmpty: Story = { render: () => <PhotoFieldDemo initial={null} /> };

export const PhotoFieldWithPhoto: Story = {
  render: () => <PhotoFieldDemo initial={{ url: samplePhoto('dusk'), focal: { x: 50, y: 35 } }} />,
};

export const PhotoFieldBusyWithError: Story = {
  render: () => (
    <PhotoFieldDemo
      initial={{ url: samplePhoto('day', 5), focal: { x: 30, y: 60 } }}
      busy
      error="The image cannot be used: the file could not be read."
    />
  ),
};

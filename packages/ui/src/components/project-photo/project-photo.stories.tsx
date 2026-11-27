import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../button/button';
import { samplePhoto, sampleTiles } from '../../stories/photo-fixtures';
import type { FocalPoint } from './focal';
import { PhotoField, type PhotoFieldValue } from './photo-field';
import { ProjectHero } from './project-hero';
import { ProjectMosaic } from './project-mosaic';
import { ProjectThumb } from './project-thumb';

/*
 * D43 project photo. Switch Theme in the toolbar for light and dark (the banner is dark in both; its frame shadow
 * follows the theme), the viewport to 360 px for the phone layout, and turn on "reduce motion" in the OS to see the
 * static mosaic and no Ken Burns.
 */
const meta = {
  title: 'D43/Project photo',
  component: ProjectHero,
  args: {
    photoUrl: samplePhoto('dusk'),
    focal: { x: 50, y: 35 },
    code: 'i128',
    monthLabel: 'November 2026',
    title: 'Dubai Police Academy',
    accentLine: '2 Towers + Podium',
    subtitle: 'Palm Developments · Shop Drawings register',
  },
} satisfies Meta<typeof ProjectHero>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Hero: Story = {};

export const HeroWithoutPhoto: Story = { args: { photoUrl: null } };

/** Worst case for contrast: a near-white photo. Title, subtitle and pills stay AA on the fade. */
export const HeroOnWhitePhoto: Story = { args: { photoUrl: samplePhoto('light') } };

export const HeroWithActions: Story = {
  args: {
    actions: (
      <Button variant="secondary" size="sm" icon="pencil">
        Project settings
      </Button>
    ),
  },
};

export const HeroAt360: Story = {
  decorators: [
    (S) => (
      <div style={{ maxInlineSize: 360 }}>
        <S />
      </div>
    ),
  ],
};

export const Mosaic: Story = {
  render: () => (
    <ProjectMosaic
      tiles={sampleTiles}
      monthLabel="November 2026"
      title="Portfolio"
      subtitle="6 active projects · Shop Drawings"
    />
  ),
};

export const MosaicWithMore: Story = {
  render: () => (
    <ProjectMosaic
      tiles={[
        ...sampleTiles,
        ...sampleTiles.map((t) => ({ ...t, id: `${t.id}b`, code: `${t.code}b` })),
      ]}
      moreHref="#projects"
      monthLabel="November 2026"
      title="Portfolio"
      subtitle="12 active projects · Shop Drawings"
    />
  ),
};

export const MosaicAt360: Story = {
  render: () => (
    <div style={{ maxInlineSize: 360 }}>
      <ProjectMosaic
        tiles={sampleTiles}
        monthLabel="Nov 2026"
        title="Portfolio"
        subtitle="6 active projects"
      />
    </div>
  ),
};

export const Thumbnails: Story = {
  render: () => (
    <ul className="grid gap-3">
      {sampleTiles.map((t, i) => (
        <li key={t.id} className="flex items-center gap-3 text-sm text-fg">
          <ProjectThumb
            photoUrl={t.photoUrl}
            focal={t.focal}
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
        title="Dubai Police Academy"
        monthLabel="November 2026"
        subtitle="Palm Developments · Shop Drawings register"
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

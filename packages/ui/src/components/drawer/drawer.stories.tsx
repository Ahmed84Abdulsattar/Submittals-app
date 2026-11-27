import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { statusC } from '../../stories/fixtures';
import { Badge } from '../badge/badge';
import { Button } from '../button/button';
import { Drawer, type DrawerProps } from './drawer';

const meta = {
  title: 'Components/Drawer',
  component: Drawer,
  args: { open: false, onClose: () => undefined, title: 'I128-SD-014' },
} satisfies Meta<typeof Drawer>;

export default meta;
type Story = StoryObj<typeof meta>;

function Demo(props: DrawerProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open submittal</Button>
      <Drawer
        {...props}
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => setOpen(false)}>Save</Button>
          </>
        }
      />
    </>
  );
}

/** Docked to the inline-end edge; full width below the sm breakpoint (360px). */
export const SubmittalDetail: Story = {
  render: (args) => (
    <Demo {...args} description="Shop drawing, architecture">
      <div className="grid gap-3 text-sm">
        <Badge status={statusC} />
        <p>Revision history, dates and edit fields go here.</p>
      </div>
    </Demo>
  ),
};

export const Wide: Story = { render: (args) => <Demo {...args} size="lg" /> };

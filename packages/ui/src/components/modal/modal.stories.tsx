import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../button/button';
import { Input } from '../input/input';
import { Modal, type ModalProps } from './modal';

const meta = {
  title: 'Components/Modal',
  component: Modal,
  args: { open: false, onClose: () => undefined, title: 'Confirm import' },
} satisfies Meta<typeof Modal>;

export default meta;
type Story = StoryObj<typeof meta>;

function Demo(props: ModalProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open modal</Button>
      <Modal
        {...props}
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => setOpen(false)}>Confirm</Button>
          </>
        }
      />
    </>
  );
}

/** Esc, the close button and the scrim close it; Tab stays inside; focus returns to the button. */
export const Confirmation: Story = {
  render: (args) => (
    <Demo {...args} description="42 new and 7 changed submittals will be saved.">
      <p className="text-sm">The September log has no validation errors.</p>
    </Demo>
  ),
};

export const WithForm: Story = {
  args: { title: 'Add revision' },
  render: (args) => (
    <Demo {...args} size="sm">
      <Input label="Revision note" />
    </Demo>
  ),
};

/** Only the buttons close it: scrim clicks and Esc are ignored (use for unsaved or destructive flows). */
export const Persistent: Story = {
  args: { title: 'Discard changes?', closeOnScrim: false, closeOnEsc: false },
  render: (args) => (
    <Demo {...args} size="sm">
      <p className="text-sm">Choose Cancel or Confirm to continue.</p>
    </Demo>
  ),
};

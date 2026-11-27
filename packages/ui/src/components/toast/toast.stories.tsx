import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../button/button';
import { ToastProvider, useToast } from './toast-provider';

function Demo() {
  const toast = useToast();
  return (
    <div className="flex flex-wrap gap-3">
      <Button
        onClick={() =>
          toast.show({
            tone: 'success',
            title: 'Import complete',
            description: '1,695 submittals saved.',
          })
        }
      >
        Success
      </Button>
      <Button
        variant="secondary"
        onClick={() => toast.show({ tone: 'info', title: 'Draft saved' })}
      >
        Info
      </Button>
      <Button
        variant="danger"
        onClick={() =>
          toast.show({
            tone: 'error',
            title: 'Import failed',
            description: '3 rows have an unknown status code.',
          })
        }
      >
        Error
      </Button>
    </div>
  );
}

const meta = {
  title: 'Components/Toast',
  component: Demo,
  decorators: [
    (Story) => (
      <ToastProvider>
        <Story />
      </ToastProvider>
    ),
  ],
} satisfies Meta<typeof Demo>;

export default meta;

/** Wrap the app in ToastProvider once, then call useToast().show(...). Hover or focus pauses the timer. */
export const Playground: StoryObj<typeof meta> = {};

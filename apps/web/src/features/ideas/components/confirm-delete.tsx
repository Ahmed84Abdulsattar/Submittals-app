import { Button, Modal } from '@innovo/ui';

interface ConfirmDeleteProps {
  title: string;
  text: { readonly description: string; readonly confirm: string; readonly cancel: string };
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** The confirm dialog before an idea or a comment is deleted. */
export function ConfirmDelete({ title, text, pending, onConfirm, onClose }: ConfirmDeleteProps) {
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={title}
      description={text.description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {text.cancel}
          </Button>
          <Button variant="danger" onClick={onConfirm} loading={pending}>
            {text.confirm}
          </Button>
        </>
      }
    />
  );
}

import { useId, useRef, useState, type ChangeEvent, type ReactNode, type RefObject } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { Button } from '../button/button';
import type { FocalPoint } from './focal';
import { FocalPicker } from './focal-picker';
import { PhotoDropZone, useFileDrop } from './photo-drop-zone';
import { BannerPreview, CardPreview } from './photo-previews';
import { PHOTO_TYPES, photoHint, validatePhotoFile, type PhotoRules } from './photo-validate';

export interface PhotoFieldValue {
  url: string;
  focal: FocalPoint;
}

export interface PhotoFieldProps extends PhotoRules {
  /** Visible label, e.g. "Project photo". */
  label: string;
  /** The current photo, or null (empty state: the drop zone). */
  value: PhotoFieldValue | null;
  /** A file that passed the type and size check (the server checks again and re-encodes it). */
  onFileSelect: (file: File) => void;
  /** The focal point at the end of each drag or key gesture: save it here. */
  onFocalChange: (focal: FocalPoint) => void;
  /** The Remove button. Confirm first if the caller wants to (the photo is gone for every user). */
  onRemove: () => void;
  /** Preview copy, as the dashboard banner will show it. */
  code: string;
  title: string;
  monthLabel?: string;
  subtitle?: string;
  /** Upload or save refusal from the server (problem+json message). Shown with an icon and announced. */
  error?: string;
  /** Uploading or saving: controls are disabled and the status line says so (no spinner). */
  busy?: boolean;
  busyLabel?: string;
  disabled?: boolean;
  /** Replaces the "JPG, PNG or WebP, up to 5 MB" hint. */
  hint?: string;
  /** An extra action on the dashboard-banner preview's caption row (caption start, action end, one line). */
  captionAction?: ReactNode;
  className?: string;
}

interface EditorProps extends PhotoFieldProps {
  value: PhotoFieldValue;
  focal: FocalPoint;
  setFocal: (focal: FocalPoint) => void;
  locked: boolean;
}

/** Photo chosen: the dashboard banner (the whole photo), and the focal handle with the card it is for. */
function PhotoEditor({ value, focal, setFocal, locked, onFocalChange, ...copy }: EditorProps) {
  const focalHint = useId();
  const banner = {
    url: value.url,
    code: copy.code,
    title: copy.title,
    monthLabel: copy.monthLabel,
    subtitle: copy.subtitle,
  };
  return (
    <div className="ui-photo-previews grid gap-4">
      <BannerPreview {...banner} captionAction={copy.captionAction} />
      <div className="ui-photo-edit-row">
        <div className="min-w-0">
          <FocalPicker
            url={value.url}
            focal={focal}
            onMove={setFocal}
            onCommit={onFocalChange}
            disabled={locked}
            describedBy={focalHint}
          />
          <p id={focalHint} className="m-0 mt-1.5 text-xs text-fg-muted">
            The banner shows the whole photo. For the small pictures, drag the dot (or use the arrow keys) to choose what stays in view.
          </p>
        </div>
        <CardPreview url={value.url} focal={focal} code={copy.code} />
      </div>
    </div>
  );
}

/** Local draft of the focal point while a gesture runs, per photo url (a new photo starts from its own value). */
function useFocalDraft(value: PhotoFieldValue | null) {
  const [draft, setDraft] = useState<{ url: string; focal: FocalPoint } | null>(null);
  const focal = value && draft?.url === value.url ? draft.focal : value?.focal;
  const setFocal = (next: FocalPoint) => {
    if (value) setDraft({ url: value.url, focal: next });
  };
  return { focal, setFocal };
}

interface PickerOptions {
  props: PhotoFieldProps;
  locked: boolean;
}

/** The hidden file input, the drop target and the client-side type / size check. */
function usePhotoPicker({ props, locked }: PickerOptions) {
  const input = useRef<HTMLInputElement>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const take = (file: File) => {
    const problem = validatePhotoFile(file, props);
    setLocalError(problem);
    if (!problem) props.onFileSelect(file);
  };
  const drop = useFileDrop(take, locked);
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) take(file);
  };
  return { input, localError, drop, onChange, choose: () => input.current?.click() };
}

interface ActionsProps {
  choose: () => void;
  onRemove: () => void;
  locked: boolean;
  hintId: string;
  hint: string;
}

function PhotoActions({ choose, onRemove, locked, hintId, hint }: ActionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="secondary" size="sm" icon="image" onClick={choose} disabled={locked}>
        Replace
      </Button>
      <Button variant="ghost" size="sm" icon="trash" onClick={onRemove} disabled={locked}>
        Remove
      </Button>
      <span id={hintId} className="text-xs text-fg-muted">
        {hint}
      </span>
    </div>
  );
}

interface MessagesProps {
  /** Polite status (the busy text), announced only. */
  status: string;
  error: string | null | undefined;
  errorId: string;
}

/** The announced busy status and the error slot (icon + text, never colour alone). */
function PhotoMessages({ status, error, errorId }: MessagesProps) {
  return (
    <>
      <p role="status" className="sr-only">
        {status}
      </p>
      {error && (
        <p
          id={errorId}
          role="alert"
          className="m-0 flex items-start gap-1 text-sm font-medium text-fg"
        >
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </>
  );
}

interface FileInputProps {
  ref: RefObject<HTMLInputElement | null>;
  label: string;
  accept: readonly string[] | undefined;
  disabled: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}

/** The native file input, hidden: the Choose / Replace buttons open it (a real button is the accessible way in). */
function FileInput({ ref, label, accept, disabled, onChange }: FileInputProps) {
  return (
    <input
      ref={ref}
      type="file"
      hidden
      accept={(accept ?? PHOTO_TYPES).join(',')}
      aria-label={label}
      disabled={disabled}
      onChange={onChange}
    />
  );
}

/** The line under the picker: busy text, the drop prompt, or the type and size hint. */
function hintText(props: PhotoFieldProps, over: boolean): string {
  if (props.busy) return props.busyLabel ?? 'Uploading photo…';
  if (over && props.value) return 'Drop to replace';
  return props.hint ?? photoHint(props);
}

interface BodyProps extends PhotoFieldProps {
  locked: boolean;
  hint: string;
  hintId: string;
  over: boolean;
  choose: () => void;
}

/** The drop zone without a photo; the previews, focal picker and Replace / Remove with one. */
function PhotoBody({ locked, hint, hintId, over, choose, ...props }: BodyProps) {
  const { focal, setFocal } = useFocalDraft(props.value);
  if (props.value && focal) {
    return (
      <>
        <PhotoEditor
          {...props}
          value={props.value}
          focal={focal}
          setFocal={setFocal}
          locked={locked}
        />
        <PhotoActions
          choose={choose}
          onRemove={props.onRemove}
          locked={locked}
          hintId={hintId}
          hint={hint}
        />
      </>
    );
  }
  return (
    <PhotoDropZone over={over} disabled={locked} hintId={hintId} hint={hint}>
      <Button variant="secondary" icon="image" onClick={choose} disabled={locked}>
        Choose photo
      </Button>
    </PhotoDropZone>
  );
}

/**
 * D43 Project settings photo picker (admins only): drop zone + file button, the preview of the real banner,
 * a draggable (and arrow-key) focal point, Replace / Remove, the type and size hint, an error slot. Files are checked
 * for type and size before `onFileSelect`; the caller uploads. No spinner: `busy` disables and says "Uploading".
 */
export function PhotoField(props: PhotoFieldProps) {
  const { label, busy, className } = props;
  const ids = { label: useId(), hint: useId(), error: useId() };
  const locked = Boolean(props.disabled || busy);
  const { input, localError, drop, onChange, choose } = usePhotoPicker({ props, locked });
  const error = props.error ?? localError;
  const hint = hintText(props, drop.over);
  return (
    <div
      role="group"
      aria-labelledby={ids.label}
      aria-describedby={cx(ids.hint, error && ids.error)}
      aria-busy={busy || undefined}
      data-busy={busy ? '' : undefined}
      className={cx('grid gap-3', className)}
      {...drop.handlers}
    >
      <p id={ids.label} className="m-0 text-caption font-medium text-fg">
        {label}
      </p>
      <FileInput
        ref={input}
        label={label}
        accept={props.accept}
        disabled={locked}
        onChange={onChange}
      />
      <PhotoBody
        {...props}
        locked={locked}
        hint={hint}
        hintId={ids.hint}
        over={drop.over}
        choose={choose}
      />
      <PhotoMessages status={busy ? hint : ''} error={error} errorId={ids.error} />
    </div>
  );
}

import { RingsMark } from '../canvas/rings-mark';
import { usePhotoLoad } from './use-photo-load';

/**
 * The photo of a banner: the whole picture, never cropped, zoomed or darkened (product owner, 16 Dec 2026), fading in
 * when it has loaded. Underneath, and in its place without a photo, the deep-ocean brand surface with the rings.
 * Decorative (`alt=""`): the heading next to it names the project.
 */
export function PhotoLayer({ url }: { url: string | null | undefined }) {
  const { ref, state, onLoad, onError } = usePhotoLoad(url);
  return (
    <>
      <div aria-hidden="true" className="ui-photo-fallback" data-empty={url && state !== 'failed' ? undefined : ''}>
        <RingsMark size={240} rings={9} />
      </div>
      {url && state !== 'failed' && (
        <img ref={ref} src={url} alt="" decoding="async" draggable={false} className="ui-photo-whole" data-loaded={state === 'loaded' ? '' : undefined} onLoad={onLoad} onError={onError} />
      )}
    </>
  );
}

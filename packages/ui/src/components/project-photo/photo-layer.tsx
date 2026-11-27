import { RingsMark } from '../canvas/rings-mark';
import { focalPosition, type FocalPoint } from './focal';
import { usePhotoLoad } from './use-photo-load';

export interface PhotoLayerProps {
  url: string | null | undefined;
  focal?: FocalPoint;
  /** Play the 1.04 to 1 settle once the photo has loaded (first view only; CSS drops it under reduced motion). */
  kenBurns?: boolean;
  /** Draw the brand rings on the fallback surface (default true). */
  rings?: boolean;
}

/**
 * The photo of a banner or tile: the deep-ocean brand surface (with rings) underneath, the cover-cropped photo on top
 * that fades in when it has loaded. Decorative (`alt=""`): the heading next to it names the project.
 */
export function PhotoLayer({ url, focal, kenBurns, rings = true }: PhotoLayerProps) {
  const { ref, state, onLoad, onError } = usePhotoLoad(url);
  return (
    <>
      <div aria-hidden="true" className="ui-photo-fallback">
        {rings && <RingsMark size={240} rings={9} />}
      </div>
      {url && state !== 'failed' && (
        <img
          ref={ref}
          src={url}
          alt=""
          decoding="async"
          draggable={false}
          className="ui-photo-img"
          style={{ objectPosition: focalPosition(focal) }}
          data-loaded={state === 'loaded' ? '' : undefined}
          data-kenburns={kenBurns ? '' : undefined}
          onLoad={onLoad}
          onError={onError}
        />
      )}
    </>
  );
}

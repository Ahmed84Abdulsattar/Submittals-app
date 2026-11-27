import { useCallback, useState } from 'react';

export type PhotoLoadState = 'idle' | 'loading' | 'loaded' | 'failed';

interface LoadRecord {
  url: string;
  state: 'loaded' | 'failed';
}

/**
 * Load state of the `<img>` that takes the returned callback `ref`, per `url` (a new url starts at "loading"). A
 * photo that is already complete when it mounts (browser cache, server render before hydration) counts as loaded at
 * once, so it never stays invisible. No spinner: until it is loaded the brand surface shows, and a failed photo
 * simply leaves the brand surface in place.
 */
export function usePhotoLoad(url: string | null | undefined) {
  const [record, setRecord] = useState<LoadRecord | null>(null);
  const state: PhotoLoadState = !url ? 'idle' : record?.url === url ? record.state : 'loading';
  const ref = useCallback(
    (img: HTMLImageElement | null) => {
      if (img && url && img.complete && img.naturalWidth > 0) setRecord({ url, state: 'loaded' });
    },
    [url],
  );
  const onLoad = useCallback(() => {
    if (url) setRecord({ url, state: 'loaded' });
  }, [url]);
  const onError = useCallback(() => {
    if (url) setRecord({ url, state: 'failed' });
  }, [url]);
  return { ref, state, onLoad, onError };
}

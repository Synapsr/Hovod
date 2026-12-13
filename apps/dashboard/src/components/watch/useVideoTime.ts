import { useEffect, useState } from 'react';

/**
 * The video's current time in whole seconds, re-rendering only when that
 * second changes (not on every `timeupdate`). The element may mount a moment
 * after the caller, so it is looked up until found.
 */
export function useVideoTime(videoRef: React.RefObject<HTMLVideoElement | null>): number {
  const [seconds, setSeconds] = useState(() => Math.floor(videoRef.current?.currentTime ?? 0));

  useEffect(() => {
    let el: HTMLVideoElement | null = null;
    let timer = 0;
    const update = () => {
      if (el) setSeconds(Math.floor(el.currentTime));
    };
    const attach = () => {
      el = videoRef.current;
      if (!el) {
        timer = window.setTimeout(attach, 250);
        return;
      }
      el.addEventListener('timeupdate', update);
      el.addEventListener('seeked', update);
      el.addEventListener('loadedmetadata', update);
      update();
    };
    attach();
    return () => {
      window.clearTimeout(timer);
      el?.removeEventListener('timeupdate', update);
      el?.removeEventListener('seeked', update);
      el?.removeEventListener('loadedmetadata', update);
    };
  }, [videoRef]);

  return seconds;
}

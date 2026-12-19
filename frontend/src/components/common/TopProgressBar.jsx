import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { loadingProgress } from '../../services/loadingProgress';
import { checkConnection } from '../../services/connection';

const SHOW_DELAY_MS = 150; // quick requests finish before the bar would even appear
const CHECK_AFTER_MS = 8000; // a long wait: measure the connection to see whether it is the cause
const CHECK_EVERY_MS = 10000; // and keep measuring while the wait goes on

const NOTES = {
  slow: 'Still loading. Your connection may be slow.',
  offline: 'You are offline. Check your internet connection.',
};
const TRICKLE_MS = 400;

/**
 * Thin bar across the top of the window while anything loads. It creeps toward 90% while work
 * is pending (slower the closer it gets), then completes and fades when everything is done.
 *
 * A long wait is not blamed on the connection by itself (the server may just have a lot to do):
 * the connection is measured, and the note appears only when it really is slow or gone.
 */
export default function TopProgressBar() {
  const active = useSyncExternalStore(loadingProgress.subscribe, loadingProgress.getActive, () => 0);
  const busy = active > 0;
  const [width, setWidth] = useState(0);
  const [visible, setVisible] = useState(false);
  const [connection, setConnection] = useState('ok');
  const shown = useRef(false);

  useEffect(() => {
    if (busy) {
      const timers = [];
      let trickle;
      timers.push(setTimeout(() => {
        shown.current = true;
        setVisible(true);
        setWidth((w) => Math.max(w, 8));
        trickle = setInterval(() => setWidth((w) => (w < 90 ? w + (90 - w) * (w < 50 ? 0.12 : 0.05) : w)), TRICKLE_MS);
      }, shown.current ? 0 : SHOW_DELAY_MS));
      let stopped = false;
      const measure = async () => {
        const result = await checkConnection();
        if (stopped) return;
        setConnection(result);
        timers.push(setTimeout(measure, CHECK_EVERY_MS));
      };
      timers.push(setTimeout(measure, CHECK_AFTER_MS));
      return () => {
        stopped = true;
        timers.forEach(clearTimeout);
        clearInterval(trickle);
      };
    }
    setConnection('ok');
    if (!shown.current) return undefined;
    // Finish: fill, fade out, reset.
    setWidth(100);
    const fade = setTimeout(() => setVisible(false), 250);
    const reset = setTimeout(() => {
      shown.current = false;
      setWidth(0);
    }, 650);
    return () => {
      clearTimeout(fade);
      clearTimeout(reset);
    };
  }, [busy]);

  return (
    <>
      <div className={`evsu-progress ${visible ? 'is-visible' : ''}`} aria-hidden="true">
        <div className="evsu-progress__bar" style={{ width: `${width}%` }} />
      </div>
      <div className="evsu-progress__slow" role="status" aria-live="polite">
        {busy && NOTES[connection] ? <span>{NOTES[connection]}</span> : null}
      </div>
    </>
  );
}

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

interface LivePollingOptions<T> {
  key: string;
  enabled?: boolean;
  paused?: boolean;
  intervalMs?: number;
  load: (signal: AbortSignal) => Promise<T>;
  onData: (data: T) => void;
  onError?: (error: unknown) => void;
}

/** One request per active scope; aborted or superseded responses are never applied. */
export function useLivePolling<T>(options: LivePollingOptions<T>) {
  const { key, enabled = true, paused = false, intervalMs = 3500 } = options;
  const callbacks = useRef(options);
  const controls = useRef<{ refresh: () => void; invalidate: () => void } | null>(null);
  useLayoutEffect(() => { callbacks.current = options; });

  useEffect(() => {
    if (!enabled || paused) return;
    let active = true;
    let pending = false;
    let controller: AbortController | undefined;
    let timer: number | undefined;
    const visible = () => document.visibilityState !== 'hidden';
    const clearTimer = () => window.clearTimeout(timer);

    const run = () => {
      clearTimer();
      if (!active || !visible() || !navigator.onLine || callbacks.current.key !== key ||
        callbacks.current.enabled === false || callbacks.current.paused) return;
      if (controller) {
        pending = true;
        return;
      }
      pending = false;
      const request = new AbortController();
      controller = request;
      const usable = () => active && !request.signal.aborted && callbacks.current.key === key &&
        callbacks.current.enabled !== false && !callbacks.current.paused;
      void (async () => {
        try {
          const data = await callbacks.current.load(request.signal);
          if (usable()) callbacks.current.onData(data);
        } catch (error) {
          if (usable()) callbacks.current.onError?.(error);
        } finally {
          controller = undefined;
          if (active && visible()) {
            if (pending) run();
            else timer = window.setTimeout(run, intervalMs);
          }
        }
      })();
    };
    const invalidate = () => {
      pending = false;
      controller?.abort();
    };
    const wake = () => {
      // Some browsers dispatch focus and visibilitychange together.
      if (!controller || controller.signal.aborted) run();
    };
    const changeVisibility = () => {
      if (visible()) wake();
      else {
        clearTimer();
        invalidate();
      }
    };
    const current = { refresh: run, invalidate };
    controls.current = current;
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    window.addEventListener('offline', invalidate);
    document.addEventListener('visibilitychange', changeVisibility);
    run();
    return () => {
      active = false;
      clearTimer();
      invalidate();
      if (controls.current === current) controls.current = null;
      window.removeEventListener('focus', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('offline', invalidate);
      document.removeEventListener('visibilitychange', changeVisibility);
    };
  }, [key, enabled, paused, intervalMs]);

  const refresh = useCallback(() => controls.current?.refresh(), []);
  const invalidate = useCallback(() => controls.current?.invalidate(), []);
  return { refresh, invalidate };
}

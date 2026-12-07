import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

const listeners = new Set();

export function emitRealtimeEvent(msg) {
  if (!msg || !msg.type) return;
  listeners.forEach((fn) => {
    try {
      fn(msg);
    } catch (_) {
      // Ignore individual listener failures
    }
  });
}

export function useRealtimeRefresh(resources = [], onRefresh) {
  const cbRef = useRef(onRefresh);
  cbRef.current = onRefresh;
  const lastFocusRef = useRef(0);
  const resourceKey = Array.isArray(resources) ? resources.join(',') : String(resources || '');

  useEffect(() => {
    const resList = resourceKey ? resourceKey.split(',') : [];

    const handleMsg = (msg) => {
      if (msg.type === 'DATA_UPDATED') {
        if (resList.length === 0 || resList.includes(msg.resource)) {
          cbRef.current?.();
        }
      } else if (msg.type === 'NEW_NOTIFICATION') {
        const evt = String(msg.notification?.event_type || '').toUpperCase();
        const matches =
          resList.length === 0 ||
          (resList.includes('homework') && evt.includes('HOMEWORK')) ||
          (resList.includes('gate_passes') && evt.includes('GATE_PASS')) ||
          (resList.includes('fees') && evt.includes('FEE')) ||
          (resList.includes('parent_links') && (evt.includes('PARENT') || evt.includes('STUDENT_LINK'))) ||
          (resList.includes('timetable') && evt.includes('TIMETABLE')) ||
          (resList.includes('marks') && (evt.includes('MARKS') || evt.includes('RESULT'))) ||
          (resList.includes('leaves') && evt.includes('LEAVE')) ||
          (resList.includes('announcements') && (evt.includes('ANNOUNCEMENT') || evt.includes('BROADCAST') || evt.includes('NOTICE')));
        if (matches) {
          cbRef.current?.();
        }
      }
    };

    listeners.add(handleMsg);
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        const now = Date.now();
        if (now - lastFocusRef.current > 10000) {
          lastFocusRef.current = now;
          cbRef.current?.();
        }
      }
    });

    return () => {
      listeners.delete(handleMsg);
      if (sub?.remove) sub.remove();
    };
  }, [resourceKey]);
}

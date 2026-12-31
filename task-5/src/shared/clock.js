import { useCallback, useSyncExternalStore } from "react";

const SECOND = 1000;
const listeners = new Set();
let timer;
let now = Date.now();

function tick() {
  now = Date.now();
  listeners.forEach((tell) => tell());
}

// The clock moves once a second, and also at each alarm.
export const clock = {
  subscribe(listener) {
    listeners.add(listener);
    if (listeners.size === 1) timer = setInterval(tick, SECOND);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) clearInterval(timer);
    };
  },
  // Kept between ticks: React must get the same value twice in one drawing.
  get() {
    if (Math.abs(Date.now() - now) >= SECOND) now = Date.now();
    return now;
  },
};

// Moves the clock at the exact time, not at the next tick. Returns a function that subscribes.
export const alarmAt = (time) => () => {
  if (!time) return () => {};
  let wait;
  function ring() {
    // A timer can fire a little early.
    if (Date.now() < time) wait = setTimeout(ring, time - Date.now());
    else tick();
  }
  wait = setTimeout(ring, Math.max(0, time - Date.now()));
  return () => clearTimeout(wait);
};

const never = () => () => {};
const nothing = () => 0;

// The time now, in milliseconds. It moves only while isOn is true.
export const useNow = (isOn) => useSyncExternalStore(isOn ? clock.subscribe : never, clock.get);

// Draws the users of useNow again at this time. A null time sets no alarm.
export function useAlarm(time) {
  const subscribe = useCallback(() => alarmAt(time)(), [time]);
  useSyncExternalStore(subscribe, nothing);
}

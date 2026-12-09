import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * False during server render and hydration, true afterwards. Use it to hold back
 * cached client data in a Suspense boundary that hydrates after the cache filled,
 * so the first client render matches the server HTML.
 */
export function useHydrated() {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

// One shared clock, rounded to the minute so the snapshot is stable between renders.
let now = Math.floor(Date.now() / 60_000) * 60_000;
const subscribeMinute = (onChange: () => void) => {
  const id = setInterval(() => {
    now = Math.floor(Date.now() / 60_000) * 60_000;
    onChange();
  }, 60_000);
  return () => clearInterval(id);
};

/** Current time in ms on the client (minute precision); null while prerendering. */
export function useNow(): number | null {
  return useSyncExternalStore(
    subscribeMinute,
    () => now,
    () => null,
  );
}

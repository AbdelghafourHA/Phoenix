import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

// false while the server renders and during the first render in the browser,
// true afterwards. Anything that depends on browser-only data (the cart in
// localStorage) waits for it, so the first render matches the server HTML.
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );
}

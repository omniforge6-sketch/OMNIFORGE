import { useEffect, useState } from "react";

/**
 * Delays updating a rapidly changing search or filter string until
 * the user stops typing for `delayMs` milliseconds.
 */
export function useDebouncedValue<T>(value: T, delayMs = 220): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, Math.max(0, delayMs));
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

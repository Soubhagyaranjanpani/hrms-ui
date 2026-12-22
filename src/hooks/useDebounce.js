import { useEffect, useState } from 'react';

/**
 * Delays updating a rapidly changing value (e.g., search input)
 * to prevent excessive API calls and re-renders.
 */
export default function useDebounce(value, delayMs = 300) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);

  return debounced;
}

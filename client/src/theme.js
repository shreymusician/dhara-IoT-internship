// Light or dark look for the logged-in screens. The choice is kept on this device;
// until someone chooses, the look is light.
import { useSyncExternalStore } from 'react';

const KEY = 'dhara-theme';
const listeners = new Set();

function saved() {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'dark' || value === 'light' ? value : null;
  } catch {
    return null; // private mode or blocked storage: stay light
  }
}

const current = () => saved() ?? 'light';

function apply() {
  const dark = current() === 'dark';
  document.documentElement.classList.toggle('dark', dark);
  listeners.forEach((tell) => tell());
}

export function setTheme(theme) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* the look still changes for this visit */
  }
  apply();
}

// Called once when the app starts, so the right look is there before the first screen.
export function startTheme() {
  apply();
}

export function useTheme() {
  const theme = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    current,
  );
  return { theme, dark: theme === 'dark', setTheme };
}

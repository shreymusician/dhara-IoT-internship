import { useTheme } from '../theme.js';
import RockerSwitch from './RockerSwitch.jsx';

// Light or dark look for the logged-in screens.
export default function ThemeSwitch({ compact = false }) {
  const { dark, setTheme } = useTheme();
  return (
    <RockerSwitch
      label="Dark mode"
      state={compact ? undefined : dark ? 'On, easy on the eyes' : 'Off, bright and clear'}
      compact={compact}
      checked={dark}
      onChange={(on) => setTheme(on ? 'dark' : 'light')}
    />
  );
}

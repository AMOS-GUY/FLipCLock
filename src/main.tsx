import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/oswald';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/fraunces';
import './styles/global.css';
import './components/flip/flip.css';
import { App } from './App';
import { getSettings } from './state/settings';
import { applyTheme } from './themes/themes';

// Apply the theme before the first paint so there is no colour flash.
applyTheme(getSettings());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

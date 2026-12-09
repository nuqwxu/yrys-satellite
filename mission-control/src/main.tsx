import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// основной шрифт — Roboto Condensed: ближайший к D-DIN (шрифт SpaceX) гротеск DIN-типа с кириллицей
import '@fontsource/roboto-condensed/latin-400.css';
import '@fontsource/roboto-condensed/cyrillic-400.css';
import '@fontsource/roboto-condensed/latin-500.css';
import '@fontsource/roboto-condensed/cyrillic-500.css';
import '@fontsource/roboto-condensed/latin-600.css';
import '@fontsource/roboto-condensed/cyrillic-600.css';
import '@fontsource/roboto-condensed/latin-700.css';
import '@fontsource/roboto-condensed/cyrillic-700.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-600.css';
import '@fontsource/jetbrains-mono/cyrillic-500.css';
import '@fontsource/jetbrains-mono/cyrillic-600.css';
import './styles.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

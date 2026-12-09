import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// основной шрифт — системный San Francisco (SF Pro) на устройствах Apple; встраивать его в сайт лицензия Apple не разрешает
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

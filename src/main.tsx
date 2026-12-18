import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { CursorReactiveLayer } from './components/CursorReactiveLayer';
import './styles/tokens.css';
import './styles/app.css';
import './styles/saas.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <CursorReactiveLayer />
  </StrictMode>,
);

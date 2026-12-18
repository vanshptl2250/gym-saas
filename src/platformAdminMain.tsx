import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CursorReactiveLayer } from './components/CursorReactiveLayer';
import { SuperAdminApp } from './components/superadmin/SuperAdminApp';
import './styles/tokens.css';
import './styles/app.css';
import './styles/saas.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SuperAdminApp />
    <CursorReactiveLayer />
  </StrictMode>,
);

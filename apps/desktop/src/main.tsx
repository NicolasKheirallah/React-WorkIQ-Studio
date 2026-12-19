import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/studio/index.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Work IQ Studio could not find its root element.');

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

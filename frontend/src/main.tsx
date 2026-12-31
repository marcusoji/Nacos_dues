import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { NetworkStatus } from './components/NetworkStatus/NetworkStatus';
import { ErrorBoundary } from './components/ErrorBoundary/ErrorBoundary';
import { ToastProvider } from './components/feedback/Toast';
import './styles/variables.css';
import './styles/base.css';
import globalStyles from './styles/Components.module.css';
import './styles/global.css';

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><ToastProvider><div className={globalStyles.appShell}><BrowserRouter><App /><NetworkStatus /></BrowserRouter></div></ToastProvider></ErrorBoundary></StrictMode>);

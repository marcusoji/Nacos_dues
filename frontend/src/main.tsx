import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './styles/variables.css';
import './styles/base.css';
import globalStyles from './styles/Components.module.css';
import './styles/global.css';

createRoot(document.getElementById('root')!).render(<StrictMode><div className={globalStyles.appShell}><BrowserRouter><App /></BrowserRouter></div></StrictMode>);

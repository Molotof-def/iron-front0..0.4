import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { setupTelegram } from './lib/telegram';
import { applySettings } from './lib/settings';
import './index.css';
import './styles/app.css';
import './styles/laboratory.css';
import './styles/front.css';
import './styles/theme.css';
import './styles/motion.css';
import './styles/command.css';
import './styles/inspection.css';
import './styles/outpost.css';
import './styles/winter.css';

applySettings();
setupTelegram();
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);

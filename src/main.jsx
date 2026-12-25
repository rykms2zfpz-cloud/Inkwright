import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import { report } from './report.js';

window.addEventListener('error', ev => report(ev.error || ev.message));
window.addEventListener('unhandledrejection', ev => report(ev.reason));

createRoot(document.getElementById('root')).render(<App />);

import { createRoot } from 'react-dom/client';
import App, { Splash } from './App.jsx';
import './style.css';
createRoot(document.getElementById('root')).render(<><App /><Splash /></>);

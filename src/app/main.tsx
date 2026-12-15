import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

const theme = new URLSearchParams(location.search).get('theme');
if (theme) document.documentElement.dataset.theme = theme;
if (!(window as any).__TAURI_INTERNALS__) document.documentElement.classList.add('browser');
createRoot(document.getElementById('root')!).render(<App />);

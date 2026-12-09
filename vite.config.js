import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// En dev, le front appelle /api et Vite le relaie vers le serveur Node local.
const proxyTarget = process.env.VITE_PROXY_TARGET || 'http://localhost:3000';

export default defineConfig({ plugins: [react()], server: { proxy: { '/api': proxyTarget } } });

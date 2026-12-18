import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const isCloudflarePages = process.env.CF_PAGES === '1' || process.env.CF_PAGES === 'true';
  const isPreviewDeployment = isCloudflarePages && process.env.CF_PAGES_BRANCH !== 'main';
  const firebasePreviewKeys = [
    'VITE_FIREBASE_API_KEY',
    'VITE_FIREBASE_APP_ID',
    'VITE_FIREBASE_AUTH_DOMAIN',
    'VITE_FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_STORAGE_BUCKET',
    'VITE_FIREBASE_MESSAGING_SENDER_ID'
  ];
  const missingPreviewFirebaseKeys = isPreviewDeployment
    ? firebasePreviewKeys.filter((key) => !process.env[key]?.trim())
    : [];
  if (missingPreviewFirebaseKeys.length) {
    throw new Error(`Preview builds require an isolated Firebase project. Missing build variables: ${missingPreviewFirebaseKeys.join(', ')}`);
  }
  return {
    base: './',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname || process.cwd(), '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});

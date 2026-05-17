import { defineConfig } from '@apps-in-toss/web-framework/config';

export default defineConfig({
  appName: 'coin-tower',
  brand: {
    displayName: '동전탑',
    primaryColor: '#4E5968',
    icon: '',
  },
  web: {
    host: 'localhost',
    port: 5174,
    commands: {
      dev: 'vite --host 0.0.0.0 --port 5174',
      build: 'vite build',
    },
  },
  permissions: [],
  outdir: 'dist',
});

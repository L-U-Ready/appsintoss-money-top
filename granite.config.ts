import { defineConfig } from '@apps-in-toss/web-framework/config';

export default defineConfig({
  appName: 'coin-tower',
  brand: {
    displayName: '동전쌓기',
    primaryColor: '#4E5968',
    icon: 'https://static.toss.im/appsintoss/30535/f289da41-226d-4d17-b91a-4e1e312f2adb.png',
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
  webViewProps: {
    type: 'partner',
  },
});

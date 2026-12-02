import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    target: 'es2022',
    outDir: 'dist',
    rollupOptions: {
      input: {
        tv: resolve(__dirname, 'tv.html'),
        play: resolve(__dirname, 'play.html'),
        dev: resolve(__dirname, 'dev.html')
      }
    }
  },
  server: {
    port: 3001,
    host: '0.0.0.0',
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:3000', ws: true },
      '/api': { target: 'http://127.0.0.1:3000' }
    }
  }
});

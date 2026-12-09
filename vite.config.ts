import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        diff: fileURLToPath(new URL('./diff-window.html', import.meta.url)),
      },
    },
  },
});

import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// A local showcase of every @karyl-chan/ui component on the built CSS (`pnpm dev` builds dist/ first).
export default defineConfig({
    root: fileURLToPath(new URL('.', import.meta.url)),
    plugins: [vue()],
    server: { port: 5180, strictPort: true }
});

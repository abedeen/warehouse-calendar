import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ command }) => ({
  plugins: command === 'build' ? [viteSingleFile()] : [],
  build: {
    outDir: '/run/media/abed/35e89f30-90e0-48c9-ae1f-a07fb32dc094/Acalanche38/viewer',
    cssCodeSplit: false,
  },
}));
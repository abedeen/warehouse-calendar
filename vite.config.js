import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ command }) => ({
  plugins: command === 'build' ? [viteSingleFile()] : [],
  build: {
    outDir: '/dec-data/Acalanche38/Viewer',
    cssCodeSplit: false,
  },
}));

import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ command }) => ({
  plugins: command === 'build' ? [viteSingleFile()] : [],
  build: {
    outDir: '/dev-data/Acalanche38/Viewer',
    cssCodeSplit: false,
  },
}));

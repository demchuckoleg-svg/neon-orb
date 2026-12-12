import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The build inlines all JS and CSS into dist/index.html, so that one file also runs when opened
// straight from disk. base './' keeps every path relative, which GitHub Pages needs (/neon-orb/).
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { outDir: 'dist', target: 'es2020' }
});

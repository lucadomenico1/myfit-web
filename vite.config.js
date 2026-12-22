import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'

// Pubblicata su GitHub Pages in /myfit-web/
export default defineConfig({
  base: '/myfit-web/',
  plugins: [preact()],
  build: { outDir: 'docs', emptyOutDir: true }
})

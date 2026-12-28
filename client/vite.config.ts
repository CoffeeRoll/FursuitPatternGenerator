import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { buildInfo, openSource } from './build/openSource.ts'

const root = fileURLToPath(new URL('.', import.meta.url))
const info = buildInfo(root)
// the About box's list of open-source packages, from the app's bundle and its workers'
const licences = openSource(root)

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), licences.app],
  // Relative asset paths, so the built site works from any folder (e.g. GitHub Pages' /<repo>/).
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(info.version),
    __APP_COMMIT__: JSON.stringify(info.commit),
    __APP_BUILT__: JSON.stringify(info.date),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
  },
  worker: { format: 'es', plugins: () => [licences.worker()] },
})

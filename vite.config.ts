import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import mathjax from 'mathjax-full/package.json' with { type: 'json' }
export default defineConfig({
  define: { PACKAGE_VERSION: JSON.stringify(mathjax.version) },
  plugins: [react(), viteSingleFile()],
  build: { target: 'es2022', chunkSizeWarningLimit: 3000 },
})

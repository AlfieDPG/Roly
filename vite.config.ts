import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' para que funcione igual en GitHub Pages (alfiedpg.github.io/Roly/) que en un dominio propio.
export default defineConfig({
  plugins: [react()],
  base: './',
})

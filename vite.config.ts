import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base: die App liegt später unter https://lexsteffes.github.io/taktiktafel/
export default defineConfig({
  base: '/taktiktafel/',
  plugins: [react()],
})

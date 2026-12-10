import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base: die App liegt später unter https://lexsteffes.github.io/Taktiktafel/
export default defineConfig({
  base: '/Taktiktafel/',
  plugins: [react()],
})

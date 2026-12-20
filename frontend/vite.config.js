import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Dev: the backend serves images saved by the local storage driver.
    proxy: { "/uploads": "http://localhost:3000" },
  },
})

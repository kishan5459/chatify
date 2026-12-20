import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // In development, images saved by the local storage driver are served by the backend
    proxy: { "/uploads": "http://localhost:3000" },
  },
})

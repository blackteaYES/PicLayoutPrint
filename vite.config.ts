import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('pdf-lib') || id.includes('jszip')) return 'pdf';
          if (id.includes('framer-motion')) return 'motion';
          if (id.includes('exifr')) return 'exif';
        },
      },
    },
  },
});

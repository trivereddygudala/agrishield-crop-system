import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'

// https://vitejs.dev/config/
export default defineConfig(() => {
  const isHttps = process.env.HTTPS === 'true' ||
    process.env.VITE_HTTPS === 'true' ||
    process.argv.includes('--https');

  return {
    plugins: [
      react(),
      ...(isHttps ? [basicSsl()] : [])
    ],
    resolve: {
      dedupe: ['react', 'react-dom', 'react-router-dom', 'framer-motion']
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-router-dom',
        'framer-motion',
        'lucide-react',
        'axios',
        'recharts',
        'i18next',
        'react-i18next'
      ]
    },
    server: {
      port: 3000,
      host: true, // Listen on all network interfaces
      allowedHosts: true, // Allow all external tunnel domain hosts
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8000',
          changeOrigin: true,
          ws: true,
        },
        '/uploads': {
          target: 'http://127.0.0.1:8000',
          changeOrigin: true,
        },
        '/models': {
          target: 'http://127.0.0.1:8000',
          changeOrigin: true,
        }
      }
    },
    preview: {
      port: 3000,
      host: '127.0.0.1',
      allowedHosts: true,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8000',
          changeOrigin: true,
        },
        '/uploads': {
          target: 'http://127.0.0.1:8000',
          changeOrigin: true,
        },
        '/models': {
          target: 'http://127.0.0.1:8000',
          changeOrigin: true,
        }
      }
    },
    build: {
      target: 'es2020',
      cssCodeSplit: true,
      sourcemap: false,
      chunkSizeWarningLimit: 1200,
      modulePreload: {
        resolveDependencies: (_filename, deps) => {
          return deps.filter(
            (dep) =>
              !dep.includes('vendor-pdf') &&
              !dep.includes('vendor-charts') &&
              !dep.includes('vendor-maps') &&
              !dep.includes('vendor-onnx') &&
              !dep.includes('vendor-firebase')
          );
        }
      },
      rollupOptions: {
        output: {
          manualChunks(id) {
            // Keep Rollup/Vite virtual helpers in core runtime instead of heavy optional vendor chunks
            if (id.includes('vite/preload-helper') || id.includes('commonjsHelpers')) {
              return 'vendor-react';
            }
            if (!id.includes('node_modules')) return undefined;
            if (
              id.includes('/react/') ||
              id.includes('\\react\\') ||
              id.includes('/react-dom/') ||
              id.includes('\\react-dom\\') ||
              id.includes('/react-router') ||
              id.includes('\\react-router') ||
              id.includes('/scheduler/') ||
              id.includes('\\scheduler\\') ||
              id.includes('use-sync-external-store')
            ) {
              return 'vendor-react';
            }
            if (
              id.includes('framer-motion') ||
              id.includes('/clsx/') ||
              id.includes('\\clsx\\') ||
              id.includes('tailwind-merge') ||
              id.includes('class-variance-authority')
            ) {
              return 'vendor-ui';
            }
            if (id.includes('recharts') || id.includes('victory-vendor')) {
              return 'vendor-charts';
            }
            if (id.includes('jspdf') || id.includes('html2canvas') || id.includes('canvg')) {
              return 'vendor-pdf';
            }
            if (id.includes('leaflet') || id.includes('react-simple-maps') || id.includes('d3-geo')) {
              return 'vendor-maps';
            }
            if (id.includes('firebase') || id.includes('@firebase')) {
              return 'vendor-firebase';
            }
            if (id.includes('onnxruntime-web')) {
              return 'vendor-onnx';
            }
            if (id.includes('i18next') || id.includes('react-i18next')) {
              return 'vendor-i18n';
            }
            return undefined;
          }
        }
      }
    }
  }
})

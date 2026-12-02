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
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-router-dom'],
            'vendor-ui': ['framer-motion', 'lucide-react'],
            'vendor-charts': ['recharts'],
            'vendor-pdf': ['jspdf', 'jspdf-autotable'],
            'vendor-maps': ['leaflet', 'react-simple-maps', 'd3-geo'],
            'vendor-firebase': ['firebase/app', 'firebase/auth', 'firebase/analytics', 'firebase/messaging'],
            'vendor-onnx': ['onnxruntime-web'],
            'vendor-i18n': ['i18next', 'react-i18next', 'i18next-browser-languagedetector']
          }
        }
      }
    }
  }
})

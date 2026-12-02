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
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('react-dom') || id.includes('react-router') || /[/\\]react[/\\]/.test(id)) return 'vendor-react';
              if (id.includes('framer-motion') || id.includes('lucide-react')) return 'vendor-ui';
              if (id.includes('recharts')) return 'vendor-charts';
              if (id.includes('jspdf')) return 'vendor-pdf';
              if (id.includes('leaflet') || id.includes('react-simple-maps') || id.includes('d3-geo')) return 'vendor-maps';
              if (id.includes('firebase')) return 'vendor-firebase';
              if (id.includes('onnxruntime-web')) return 'vendor-onnx';
              if (id.includes('i18next')) return 'vendor-i18n';
            }
            if (id.includes('/src/i18n/') || id.includes('\\src\\i18n\\')) {
              if (id.includes('complete8LangParity')) return 'i18n-parity';
              return 'i18n-core';
            }
            return undefined;
          }
        }
      }
    }
  }
})

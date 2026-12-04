import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [
      react(),
      tailwindcss(),
      // VitePWA disabled temporarily to fix "rolling" issue
      /*
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'mask-icon.svg'],
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
        manifest: {
          name: 'Kesia College of Nursing Sciences CBT',
          short_name: 'Kesia Nursing CBT',
          description: 'A production-ready Computer Based Testing (CBT) environment',
          theme_color: '#0EA5E9',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png'
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png'
            }
          ]
        }
      })
      */
    ],
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      sourcemap: false,
      minify: 'lightningcss',
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-router-dom'],
            'vendor-firebase': ['firebase/app', 'firebase/auth', 'firebase/firestore'],
            'vendor-ui': ['framer-motion', 'lucide-react', 'recharts']
          }
        }
      }
    },
    server: {
      proxy: {
        '/api': {
          target: 'http://localhost:10000',
          changeOrigin: true,
        },
        '/auth': {
          target: 'http://localhost:10000',
          changeOrigin: true,
        },
        '/exams': {
          target: 'http://localhost:10000',
          changeOrigin: true,
        },
        '/analytics': {
          target: 'http://localhost:10000',
          changeOrigin: true,
        },
        '/center': {
          target: 'http://localhost:10000',
          changeOrigin: true,
        },
        '/candidates': {
          target: 'http://localhost:10000',
          changeOrigin: true,
        },
        '/subjects': {
          target: 'http://localhost:10000',
          changeOrigin: true,
        },
        '/socket.io': {
          target: 'http://localhost:10000',
          ws: true,
        },
      },
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});

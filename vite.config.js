import { resolve } from 'path';
import { defineConfig } from 'vite';

function prioritizeStylesheetsInHead() {
  return {
    name: 'prioritize-stylesheets-in-head',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const cssLinks = [];
        const stripped = html.replace(/<link rel="stylesheet"[^>]*>\s*/gi, (m) => {
          cssLinks.push(m.trim());
          return '';
        });
        if (!cssLinks.length) return html;
        return stripped.replace(/(<script type="module"[^>]*>)/i, `${cssLinks.join('\n    ')}\n    $1`);
      }
    }
  };
}

export default defineConfig({
  plugins: [prioritizeStylesheetsInHead()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        admin: resolve(__dirname, 'admin.html')
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('chart.js')) return 'vendor-chart';
            if (id.includes('quill')) return 'vendor-quill';
            if (id.includes('tabulator-tables')) return 'vendor-tabulator';
            if (id.includes('sweetalert2')) return 'vendor-swal';
            return 'vendor-core';
          }
        }
      }
    }
  },
  server: {
    port: 3000,
    open: false
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.js'],
    include: ['tests/**/*.{test,spec}.js'],
    exclude: ['tests/e2e/**', 'node_modules/**']
  }
});

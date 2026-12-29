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

function devVietQrProxy() {
  const mount = (middlewares) => {
    middlewares.use('/api/vietqr-image', async (req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      try {
        const u = new URL(req.url || '/', 'http://127.0.0.1');
        const amount = parseInt(u.searchParams.get('amount') || '0', 10);
        const addInfo = (u.searchParams.get('addInfo') || u.searchParams.get('memo') || '').trim().slice(0, 50);
        const isAllowedMemo = /^(?:DH[A-Za-z0-9_-]{4,25}|[A-Za-z0-9][A-Za-z0-9 ]{0,38}[A-Za-z0-9])$/i.test(addInfo);
        if (!amount || amount < 1000 || !addInfo || !isAllowedMemo) {
          res.statusCode = 400;
          res.end('Invalid transaction parameters');
          return;
        }
        const candidateUrls = [
          `https://img.vietqr.io/image/bidv-963988TOCLYR-compact.png?amount=${amount}&addInfo=${encodeURIComponent(addInfo)}&accountName=${encodeURIComponent('TRINH THI XUAN HUONG')}`,
          `https://api.tino.vn/vietqr/img?bank=BIDV&acc=963988TOCLYR&template=compact&amount=${amount}&des=${encodeURIComponent(addInfo)}&fullacc=true&holder=${encodeURIComponent('TRINH THI XUAN HUONG')}`
        ];
        let upstreamRes = null;
        for (const upstream of candidateUrls) {
          try {
            const r = await fetch(upstream, { headers: { 'User-Agent': 'VPNTrinhHg-LocalDev/1.0' } });
            const ct = (r.headers.get('content-type') || '').toLowerCase();
            if (r.ok && ct.startsWith('image/')) {
              upstreamRes = r;
              break;
            }
          } catch (_) {}
        }
        if (!upstreamRes) {
          res.statusCode = 502;
          res.end('Failed to fetch VietQR');
          return;
        }
        const buf = Buffer.from(await upstreamRes.arrayBuffer());
        res.statusCode = 200;
        res.setHeader('Content-Type', upstreamRes.headers.get('content-type') || 'image/png');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'no-store');
        res.end(buf);
      } catch (err) {
        res.statusCode = 502;
        res.end('VietQR proxy error');
      }
    });
  };
  return {
    name: 'dev-vietqr-proxy',
    configureServer(server) { mount(server.middlewares); },
    configurePreviewServer(server) { mount(server.middlewares); }
  };
}

function stripFontAwesomeTtf() {
  return {
    name: 'strip-fontawesome-ttf',
    generateBundle(_, bundle) {
      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (fileName.endsWith('.css') && chunk.type === 'asset' && typeof chunk.source === 'string') {
          chunk.source = chunk.source.replace(/,\s*url\([^)]*fa-[^)]*\.ttf[^)]*\)\s*format\(["']truetype["']\)/gi, '');
        }
        if (/fa-.*\.ttf$/i.test(fileName)) {
          delete bundle[fileName];
        }
      }
    }
  };
}

export default defineConfig({
  plugins: [prioritizeStylesheetsInHead(), devVietQrProxy(), stripFontAwesomeTtf()],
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

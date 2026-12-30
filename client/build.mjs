import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const remotionModules = path.resolve(__dirname, '../../remotion-video/node_modules');
const esbuildUrl = pathToFileURL(path.join(remotionModules, 'esbuild/lib/main.js')).href;
const esbuild = await import(esbuildUrl);

function readViteEnvFromFiles() {
  const vars = {};
  for (const envPath of [path.resolve(__dirname, '../.env'), path.join(__dirname, '.env')]) {
    if (!fs.existsSync(envPath)) continue;
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim();
      if (k.startsWith('VITE_')) vars[k] = v;
    }
  }
  for (const [k, v] of Object.entries(process.env)) {
    if (k.startsWith('VITE_') && v !== undefined) vars[k] = v;
  }
  return vars;
}

function getLocalDevApiBases(port = '3001') {
  const bases = [`http://127.0.0.1:${port}/api`];
  const nets = os.networkInterfaces();
  for (const [iface, addrs] of Object.entries(nets)) {
    if (/loopback|vethernet|wsl|docker|virtual/i.test(iface)) continue;
    for (const addr of addrs || []) {
      if (addr.family === 'IPv4' && !addr.internal && !addr.address.startsWith('169.254.')) {
        bases.push(`http://${addr.address}:${port}/api`);
      }
    }
  }
  return Array.from(new Set(bases));
}

const fileViteEnv = readViteEnvFromFiles();
const explicitApiBase = String(fileViteEnv.VITE_API_BASE_URL || '').trim().replace(/\/$/, '');
const isProdTarget = process.env.NODE_ENV === 'production' && Boolean(explicitApiBase);
const devApiBases = explicitApiBase || isProdTarget ? '' : getLocalDevApiBases(process.env.PORT || '3001').join(',');

const clientImportMetaEnv = {
  ...fileViteEnv,
  VITE_API_BASE_URL: explicitApiBase,
  VITE_DEV_API_BASES: devApiBases,
  MODE: isProdTarget ? 'production' : 'development',
  PROD: isProdTarget,
  DEV: !isProdTarget
};

const distDir = path.join(__dirname, 'dist');
const assetsDir = path.join(distDir, 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

// 1. Bundle React + TypeScript app
await esbuild.build({
  entryPoints: [path.join(__dirname, 'src/main.tsx')],
  bundle: true,
  minify: true,
  sourcemap: false,
  format: 'esm',
  outfile: path.join(assetsDir, 'app.js'),
  nodePaths: [remotionModules],
  define: {
    'process.env.NODE_ENV': '"production"',
    'import.meta.env': JSON.stringify(clientImportMetaEnv)
  },
  loader: {
    '.css': 'empty'
  }
});

// 2. Copy public/{images,media} -> dist/{images,media}
for (const folder of ['images', 'media']) {
  const srcFolder = path.join(__dirname, 'public', folder);
  if (!fs.existsSync(srcFolder)) continue;
  const dstFolder = path.join(distDir, folder);
  fs.mkdirSync(dstFolder, { recursive: true });
  for (const f of fs.readdirSync(srcFolder)) {
    fs.copyFileSync(path.join(srcFolder, f), path.join(dstFolder, f));
  }
}

// 3. Write fallback + glass CSS
const appCss = `
:root { color-scheme: dark; }
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #08090D; color: #F5F7FB; font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif; }
.no-scrollbar::-webkit-scrollbar { display: none; }
.no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
.glass-primary { background: rgba(255,255,255,0.08); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); border: 1px solid rgba(255,255,255,0.14); }
.glass-elevated { background: rgba(255,255,255,0.11); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); border: 1px solid rgba(255,255,255,0.16); box-shadow: inset 0 1px 0 rgba(255,255,255,0.18), 0 16px 32px rgba(0,0,0,0.35); }
.glass-quiet { background: rgba(255,255,255,0.05); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,0.10); }
.glass-active { background: rgba(40,107,255,0.16); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); border: 1px solid rgba(40,107,255,0.42); }
.material-symbols-outlined { display: inline-block; width: 1em; height: 1em; line-height: 1 !important; overflow: hidden; white-space: nowrap; vertical-align: middle; }

@keyframes imbeEnter {
  from { opacity: 0; transform: translateY(10px) scale(0.988); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes imbeDrawerIn {
  from { opacity: 0; transform: translateX(-20px); }
  to { opacity: 1; transform: translateX(0); }
}
@keyframes imbeModalIn {
  from { opacity: 0; transform: scale(0.96) translateY(8px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}
@keyframes imbeBackdropIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes imbeToastIn {
  from { opacity: 0; transform: translateY(-10px) scale(0.96); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes imbeWordmarkSweep {
  0% { transform: translateX(-140%); }
  65%, 100% { transform: translateX(460%); }
}
@keyframes imbeTrackGlide {
  0% { transform: translateX(-100%) scaleX(0.45); }
  50% { transform: translateX(55%) scaleX(0.95); }
  100% { transform: translateX(220%) scaleX(0.45); }
}
@keyframes imbeCheckPop {
  0% { transform: scale(0.75); }
  60% { transform: scale(1.14); }
  100% { transform: scale(1); }
}
@keyframes imbeSoftPulse {
  0%, 100% { opacity: 0.65; }
  50% { opacity: 1; }
}
@keyframes imbeAuroraFloat {
  0%, 100% { transform: translate3d(0, 0, 0) scale(1); opacity: 0.85; }
  50% { transform: translate3d(8px, -10px, 0) scale(1.06); opacity: 1; }
}
@keyframes imbeShake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-3px); }
  75% { transform: translateX(3px); }
}

.imbe-enter { animation: imbeEnter 300ms cubic-bezier(0.16, 1, 0.3, 1) both; }
.imbe-drawer-in { animation: imbeDrawerIn 240ms cubic-bezier(0.16, 1, 0.3, 1) both; }
.imbe-modal-in { animation: imbeModalIn 220ms cubic-bezier(0.16, 1, 0.3, 1) both; }
.imbe-backdrop-in { animation: imbeBackdropIn 200ms ease-out both; }
.imbe-toast-in { animation: imbeToastIn 240ms cubic-bezier(0.16, 1, 0.3, 1) both; }
.imbe-wordmark-sweep { animation: imbeWordmarkSweep 1.65s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
.imbe-track-glide { animation: imbeTrackGlide 1.35s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
.imbe-check-pop { animation: imbeCheckPop 260ms cubic-bezier(0.175, 0.885, 0.32, 1.275) both; }
.imbe-soft-pulse { animation: imbeSoftPulse 2s ease-in-out infinite; }
.imbe-aurora-float { animation: imbeAuroraFloat 10s ease-in-out infinite; }
.imbe-shake { animation: imbeShake 180ms ease-in-out; }

.imbe-card {
  position: relative;
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), border-color 200ms ease-out, box-shadow 220ms ease-out, background-color 200ms ease-out;
}
.imbe-card:hover {
  transform: translateY(-2px);
  border-color: rgba(255,255,255,0.22);
}
.imbe-press {
  transition: transform 140ms cubic-bezier(0.22, 1, 0.36, 1), filter 160ms ease-out, background-color 180ms ease-out, border-color 180ms ease-out;
}
.imbe-press:active {
  transform: scale(0.975);
}

@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; } }
`;
fs.writeFileSync(path.join(assetsDir, 'app.css'), appCss, 'utf8');

// 4. Write dist/index.html preserving exact Stitch Tailwind config & fonts
const indexHtml = `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>Learn Imbe — Student Super App</title>
    <link rel="icon" type="image/png" href="./images/learn-imbe-logo.png" />
    <script src="https://cdn.tailwindcss.com?plugins=forms,container-queries"></script>
    <script id="tailwind-config">
      globalThis.tailwind = globalThis.tailwind || {};
      globalThis.tailwind.config = {
        darkMode: 'class',
        theme: {
          extend: {
            colors: {
              'void': '#08090D',
              'on-void': '#F5F7FB',
              'surface': '#10121A',
              'on-surface': '#F5F7FB',
              'surface-elevated': '#191B23',
              'on-surface-elevated': '#F5F7FB',
              'surface-container': '#2E3039',
              'on-surface-container': '#F5F7FB',
              'primary': '#286BFF',
              'on-primary': '#FFFFFF',
              'electric-blue': '#286BFF',
              'on-electric-blue': '#FFFFFF',
              'aurora-purple': '#9255FF',
              'on-aurora-purple': '#18003B',
              'cyan': '#43D9FF',
              'on-cyan': '#001F27',
              'pink-accent': '#E58CFF',
              'on-pink-accent': '#330044',
              'primary-text': '#F5F7FB',
              'secondary-text': '#A5A9B8',
              'outline': '#454650',
              'outline-variant': '#2E3039',
              'success': '#34D399',
              'warning': '#FBBF24',
              'error': '#FF5449'
            },
            borderRadius: {
              'control': '12px',
              'card': '16px',
              'hero': '24px',
              'hero-lg': '28px',
              'pill': '9999px'
            },
            spacing: {
              'xs': '4px',
              'sm': '8px',
              'md': '12px',
              'lg': '16px',
              'xl': '20px',
              '2xl': '24px',
              '3xl': '32px',
              '4xl': '40px'
            },
            fontFamily: {
              'headline': ['"Inter"', 'sans-serif'],
              'title': ['"Inter"', 'sans-serif'],
              'body': ['"Inter"', 'sans-serif'],
              'label': ['"Inter"', 'sans-serif']
            },
            fontSize: {
              'headline-lg': ['30px', { lineHeight: '36px', letterSpacing: '-0.02em', fontWeight: '600' }],
              'headline-lg-mobile': ['24px', { lineHeight: '30px', letterSpacing: '-0.02em', fontWeight: '600' }],
              'headline-md': ['20px', { lineHeight: '26px', letterSpacing: '-0.01em', fontWeight: '600' }],
              'headline-md-mobile': ['18px', { lineHeight: '24px', letterSpacing: '-0.01em', fontWeight: '600' }],
              'title-md': ['16px', { lineHeight: '22px', letterSpacing: '-0.005em', fontWeight: '600' }],
              'body-lg': ['16px', { lineHeight: '24px', letterSpacing: '0em', fontWeight: '400' }],
              'body-md': ['14px', { lineHeight: '20px', letterSpacing: '0em', fontWeight: '400' }],
              'label-lg': ['14px', { lineHeight: '20px', letterSpacing: '0em', fontWeight: '500' }],
              'label-md': ['12px', { lineHeight: '16px', letterSpacing: '0.01em', fontWeight: '500' }],
              'label-sm': ['12px', { lineHeight: '14px', letterSpacing: '0.01em', fontWeight: '500' }]
            },
            transitionDuration: {
              'button-press': '140ms',
              'nav-switch': '200ms',
              'panel-enter': '260ms',
              'hover-lift': '200ms',
              'progress-update': '520ms'
            },
            transitionTimingFunction: {
              'spring': 'cubic-bezier(0.22, 1, 0.36, 1)',
              'overshoot': 'cubic-bezier(0.175, 0.885, 0.32, 1.275)'
            }
          }
        }
      };
    </script>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap" rel="stylesheet" />
    <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block" rel="stylesheet" />
    <link rel="stylesheet" href="./assets/app.css?v=${Date.now().toString(36)}" />
  </head>
  <body class="bg-void text-primary-text font-body antialiased selection:bg-electric-blue/30 selection:text-primary-text">
    <div id="root"></div>
    <script type="module" src="./assets/app.js?v=${Date.now().toString(36)}"></script>
  </body>
</html>
`;
fs.writeFileSync(path.join(distDir, 'index.html'), indexHtml, 'utf8');
console.log('Built client/dist successfully!');

const { app, BrowserWindow, ipcMain } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');

// Hardware GPU acceleration flags for Three.js WebGL + Post-Processing
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-webgl');
if (process.env.ASTRA_CDP_PORT) {
  app.commandLine.appendSwitch('remote-debugging-port', process.env.ASTRA_CDP_PORT);
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.bin': 'application/octet-stream',
};

let server = null;
let mainWindow = null;

function listDropInModels() {
  const out = [];
  ['characters', 'structures', 'weapons'].forEach((sub) => {
    const dir = path.join(ROOT_DIR, 'assets', 'models', sub);
    if (!fs.existsSync(dir)) return;
    fs.readdirSync(dir).forEach((f) => {
      if (f.toLowerCase().endsWith('.glb') || f.toLowerCase().endsWith('.gltf')) {
        out.push(`./assets/models/${sub}/${f}`);
      }
    });
  });
  return out;
}

function startStaticServer(preferredPort = 48210) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      if (cleanUrl === '/assets/models/manifest.json') {
        let metadata = {};
        try {
          const diskManifest = path.join(ROOT_DIR, 'assets', 'models', 'manifest.json');
          if (fs.existsSync(diskManifest)) {
            const parsed = JSON.parse(fs.readFileSync(diskManifest, 'utf-8'));
            if (parsed && parsed.metadata) metadata = parsed.metadata;
          }
        } catch {
          // Ignore malformed optional metadata
        }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ files: listDropInModels(), metadata }));
        return;
      }
      const relPath = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
      let fullPath = path.resolve(ROOT_DIR, relPath);

      if (!fullPath.startsWith(ROOT_DIR)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      // Packaged .exe fallback: electron-builder strips node_modules/**/examples/** from app.asar,
      // so we ship three/examples/jsm via extraResources/three-jsm.
      const threeJsmPrefix = 'node_modules/three/examples/jsm/';
      if (app.isPackaged && relPath.startsWith(threeJsmPrefix)) {
        const resPath = path.resolve(process.resourcesPath, 'three-jsm', relPath.slice(threeJsmPrefix.length));
        if (resPath.startsWith(path.resolve(process.resourcesPath, 'three-jsm'))) {
          fullPath = resPath;
        }
      }

      fs.readFile(fullPath, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const ext = path.extname(fullPath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        res.end(data);
      });
    });

    srv.on('error', () => {
      srv.listen(0, '127.0.0.1', () => resolve(srv));
    });
    srv.listen(preferredPort, '127.0.0.1', () => resolve(srv));
  });
}

async function createWindow() {
  server = await startStaticServer();
  const { port } = server.address();

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    title: 'Astra: Chronicles of the Astral Realms',
    autoHideMenuBar: true,
    backgroundColor: '#0c0a12',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.removeMenu();
  mainWindow.loadURL(`http://127.0.0.1:${port}/index.html`);

  // Borderless Fullscreen toggle on F11
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('toggle-fullscreen', () => {
  if (!mainWindow) return false;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});

ipcMain.handle('quit-app', () => {
  app.quit();
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (server) server.close();
  app.quit();
});

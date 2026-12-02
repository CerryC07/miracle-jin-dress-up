const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const root = __dirname;
const host = '127.0.0.1';
let port = 8765;
let address = `http://${host}:${port}/`;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.cjs': 'text/plain; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.md': 'text/plain; charset=utf-8'
};

function openGame() {
  execFile('cmd.exe', ['/c', 'start', '', address], { windowsHide: true });
}

const server = http.createServer((request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, address).pathname);
    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const target = path.resolve(root, relative);
    if (target !== root && !target.startsWith(root + path.sep)) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    fs.stat(target, (statError, stats) => {
      const file = !statError && stats.isDirectory() ? path.join(target, 'index.html') : target;
      fs.readFile(file, (readError, data) => {
        if (readError) {
          response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
          return;
        }
        response.writeHead(200, {
          'Content-Type': types[path.extname(file).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'no-store'
        });
        response.end(data);
      });
    });
  } catch {
    response.writeHead(400).end('Bad request');
  }
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE' && port < 8775) {
    port += 1;
    address = `http://${host}:${port}/`;
    server.listen(port, host);
    return;
  }
  console.error(error.message);
  process.exit(1);
});

server.on('listening', () => {
  console.log(`奇迹珍珍已启动：${address}`);
  console.log('请保持此窗口开启；关闭窗口即可停止本地游戏。');
  openGame();
});

server.listen(port, host);

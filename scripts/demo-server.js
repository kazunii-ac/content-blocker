#!/usr/bin/env node
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const ROOT = path.resolve(__dirname, '..', 'demo');
const PORT = Number(process.env.PORT || 41731);
const HOST = '127.0.0.1';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
};

function safeJoin(root, requestPath) {
  const decoded = decodeURIComponent(requestPath.split('?')[0]);
  const cleaned = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const resolved = path.join(root, cleaned);
  if (!resolved.startsWith(root)) return null;
  return resolved;
}

const server = http.createServer(function (req, res) {
  const url = new URL(req.url, 'http://' + HOST + ':' + PORT);
  let filePath = safeJoin(ROOT, url.pathname === '/' ? '/index.html' : url.pathname);
  if (!filePath) {
    res.writeHead(400);
    res.end('bad request');
    return;
  }
  fs.stat(filePath, function (err, stat) {
    if (!err && stat.isDirectory()) filePath = path.join(filePath, 'index.html');
    fs.readFile(filePath, function (readErr, data) {
      if (readErr) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('not found');
        return;
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream' });
      res.end(data);
    });
  });
});

server.listen(PORT, HOST, function () {
  console.log('デモを起動しました: http://' + HOST + ':' + PORT + '/');
});

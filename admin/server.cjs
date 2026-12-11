const http = require('node:http');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { readLevels, saveLevels, prepareBatch, prepareDeletion, cardNames, maxPaper } = require('./levels.cjs');

const HOST = '127.0.0.1';
const PORT = 4610;
const ROOT = path.join(__dirname, '..');
const MAX_BODY = 2 * 1024 * 1024;
const ADMIN_FILES = { '/': 'index.html', '/admin.css': 'admin.css', '/admin.js': 'admin.js' };
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function reply(response, status, type, body) {
  response.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(body);
}

function json(response, status, data) {
  reply(response, status, 'application/json; charset=utf-8', JSON.stringify(data));
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

async function readJson(request) {
  const type = request.headers['content-type']?.split(';')[0].trim();
  if (type !== 'application/json') throw httpError(415, '请以 application/json 提交批次');
  if (Number(request.headers['content-length']) > MAX_BODY) throw httpError(413, '批次文件超过 2 MiB，请拆分后提交');
  const chunks = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > MAX_BODY) throw httpError(413, '批次文件超过 2 MiB，请拆分后提交');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, ''));
  } catch {
    throw httpError(400, '请求内容不是有效的 JSON');
  }
}

function assetPath(url, levelsFile) {
  if (Object.hasOwn(ADMIN_FILES, url)) return path.join(__dirname, ADMIN_FILES[url]);
  if (url === '/play/' || url === '/play/index.html') return path.join(ROOT, 'index.html');
  if (url === '/play/js/levels.js') return levelsFile;
  const match = /^\/play\/((?:css|js)\/[a-z0-9_./-]+)$/.exec(url);
  if (!match || match[1].split('/').some((part) => !part || part === '.' || part === '..')) return null;
  if (!Object.hasOwn(MIME, path.extname(match[1]))) return null;
  return path.join(ROOT, match[1]);
}

function createServer(levelsFile = path.join(ROOT, 'js', 'levels.js')) {
  return http.createServer(async (request, response) => {
    const authority = HOST + ':' + request.socket.localPort;
    const origin = request.headers.origin;
    const url = request.url.split('?')[0];
    const method = request.method;
    try {
      if (request.headers.host !== authority || (origin && origin !== 'http://' + authority)) {
        throw httpError(403, '请从本机后台地址打开页面');
      }
      if (method === 'GET' && url === '/api/levels') {
        return json(response, 200, { ...readLevels(levelsFile), cardNames, maxPaper });
      }
      const validate = method === 'POST' && url === '/api/levels/validate';
      const save = method === 'PUT' && url === '/api/levels';
      const remove = method === 'DELETE' && url === '/api/levels';
      if (validate || save || remove) {
        const input = await readJson(request);
        // 从读取版本、核对到替换文件均同步完成，避免两个请求同时通过版本检查。
        const snapshot = readLevels(levelsFile);
        if (input?.revision !== snapshot.revision) throw httpError(409, '关卡数据已有更新，请刷新列表后重新核对');
        if (remove) {
          const { levels, deleted, errors } = prepareDeletion(snapshot.levels, input.ids);
          if (errors) return json(response, 422, { errors });
          saveLevels(levelsFile, levels, snapshot.nextLevelId);
          return json(response, 200, { deleted, ...readLevels(levelsFile) });
        }
        const { levels, errors, created, updated, nextLevelId } = prepareBatch(snapshot.levels, input.levels, snapshot.nextLevelId);
        if (errors.length) return json(response, 422, { errors });
        if (save && (created.length || updated.length)) saveLevels(levelsFile, levels, nextLevelId);
        return json(response, 200, { created, updated, ...(save && readLevels(levelsFile)) });
      }
      const file = method === 'GET' && assetPath(url, levelsFile);
      if (file) return reply(response, 200, MIME[path.extname(file)], readFileSync(file));
      throw httpError(404, '页面或接口不存在');
    } catch (error) {
      request.resume();
      if (response.destroyed) return;
      if (error.code === 'ENOENT' && !url.startsWith('/api/')) return json(response, 404, { errors: ['文件不存在'] });
      if (error.status) return json(response, error.status, { errors: [error.message] });
      console.error(error);
      return json(response, 500, { errors: ['无法读取或保存关卡文件，请查看后台窗口中的错误'] });
    }
  });
}

if (require.main === module) {
  const server = createServer();
  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') console.error('端口 ' + PORT + ' 已占用，请检查是否已启动关卡后台。');
    else console.error(error);
    process.exitCode = 1;
  });
  server.listen(PORT, HOST, () => console.log('关卡后台已启动，浏览器访问 http://' + HOST + ':' + PORT + '/'));
}

module.exports = { createServer };

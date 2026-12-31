#!/usr/bin/env node
'use strict';

/**
 * Spada suite — zero-dependency local server.
 * - Serves ./public as a static single-page app
 * - Proxies chat / model-list requests to any OpenAI-compatible or Anthropic-compatible endpoint
 * - Never ships with or hardcodes an API key; keys stay on the user's machine
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const PORT = Number(process.env.PORT || pkg.port || 8781);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY = 24 * 1024 * 1024;

(function loadEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
})();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

function send(res, code, body, headers = {}) {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
  res.end(body);
}

function json(res, code, obj) {
  send(res, code, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8' });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const raw = await readBody(req);
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('请求体不是合法 JSON');
  }
}

/** Accepts https://host, https://host/v1, .../v1/chat/completions and returns a clean base ending in /v1 when the user left the path empty. */
function cleanBase(input) {
  let base = String(input || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) return '';
  base = base.replace(/\/(chat\/completions|completions|messages|models|images\/generations|audio\/speech)$/i, '');
  try {
    const u = new URL(base);
    if (u.pathname === '' || u.pathname === '/') base = u.origin + '/v1';
  } catch {
    return '';
  }
  return base;
}

function assertHttpUrl(url) {
  const u = new URL(url);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('只支持 http/https 接口地址');
  return u.toString();
}

function parseUpstreamError(text, status) {
  try {
    const data = JSON.parse(text);
    const e = data.error;
    if (e && typeof e === 'object' && e.message) return String(e.message);
    if (typeof e === 'string' && e) return e;
    if (data.message) return String(data.message);
    if (data.detail) return typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
  } catch {
    /* not json */
  }
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.slice(0, 300) || `接口返回 ${status}`;
}

function resolveCreds(payload = {}) {
  return {
    baseUrl: cleanBase(payload.baseUrl || process.env.DEFAULT_BASE_URL || ''),
    apiKey: payload.apiKey || process.env.DEFAULT_API_KEY || '',
    apiStyle: payload.apiStyle === 'anthropic' ? 'anthropic' : 'openai',
    model: String(payload.model || process.env.DEFAULT_MODEL || '').trim(),
  };
}

function buildChatRequest(creds, payload) {
  const { baseUrl, apiKey, apiStyle, model } = creds;
  const stream = payload.stream !== false;
  const messages = Array.isArray(payload.messages) ? payload.messages : [];
  const system = String(payload.system || '').trim();
  const temperature = Number(payload.temperature);
  const maxTokens = Number(payload.maxTokens);
  const topP = Number(payload.topP);

  if (apiStyle === 'anthropic') {
    const sys = [system, ...messages.filter((m) => m.role === 'system').map((m) => String(m.content || ''))]
      .filter(Boolean)
      .join('\n\n');
    const body = {
      model,
      max_tokens: maxTokens > 0 ? maxTokens : 4096,
      messages: messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: Array.isArray(m.content) ? m.content : String(m.content ?? ''),
        })),
      stream,
    };
    if (sys) body.system = sys;
    if (Number.isFinite(temperature)) body.temperature = temperature;
    if (topP > 0 && topP <= 1) body.top_p = topP;
    return {
      url: assertHttpUrl(baseUrl + '/messages'),
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': String(payload.anthropicVersion || '2023-06-01'),
      },
      body,
    };
  }

  const msgs = system ? [{ role: 'system', content: system }, ...messages] : messages;
  const body = { model, messages: msgs, stream };
  if (Number.isFinite(temperature)) body.temperature = temperature;
  if (maxTokens > 0) body.max_tokens = maxTokens;
  if (topP > 0 && topP <= 1) body.top_p = topP;
  return {
    url: assertHttpUrl(baseUrl + '/chat/completions'),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body,
  };
}

function extractText(data, apiStyle) {
  if (!data) return '';
  if (apiStyle === 'anthropic') {
    return (data.content || []).map((c) => (typeof c === 'string' ? c : c.text || '')).join('');
  }
  const msg = data.choices && data.choices[0] && data.choices[0].message;
  if (msg) {
    if (typeof msg.content === 'string') return msg.content;
    if (Array.isArray(msg.content)) return msg.content.map((c) => c.text || '').join('');
  }
  return '';
}

async function handleChat(req, res) {
  const payload = await readJson(req);
  const creds = resolveCreds(payload);
  if (!creds.baseUrl) return json(res, 400, { error: '请填写模型接口地址（Base URL）' });
  if (!creds.model) return json(res, 400, { error: '请填写模型名称（Model）' });

  let upstreamReq;
  try {
    upstreamReq = buildChatRequest(creds, payload);
  } catch (e) {
    return json(res, 400, { error: e.message });
  }

  const controller = new AbortController();
  res.on('close', () => controller.abort());

  let upstream;
  try {
    upstream = await fetch(upstreamReq.url, {
      method: 'POST',
      headers: upstreamReq.headers,
      body: JSON.stringify(upstreamReq.body),
      signal: controller.signal,
    });
  } catch (e) {
    const cause = (e.cause && (e.cause.code || e.cause.message)) || e.message;
    return json(res, 502, { error: `无法连接模型接口：${cause}` });
  }

  if (!upstream.ok) {
    const text = await upstream.text().catch(() => '');
    return json(res, upstream.status, { error: parseUpstreamError(text, upstream.status), status: upstream.status });
  }

  const wantsStream = upstreamReq.body.stream === true;
  if (!wantsStream) {
    const data = await upstream.json().catch(() => null);
    if (!data) return json(res, 502, { error: '模型接口返回了非 JSON 响应' });
    return json(res, 200, { content: extractText(data, creds.apiStyle), usage: data.usage || null });
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  try {
    for await (const chunk of upstream.body) {
      res.write(chunk);
    }
  } catch {
    /* client aborted or upstream dropped mid-stream */
  } finally {
    res.end();
  }
}

async function handleModels(req, res) {
  const payload = await readJson(req);
  const creds = resolveCreds(payload);
  if (!creds.baseUrl) return json(res, 400, { error: '请填写模型接口地址（Base URL）' });
  let url;
  try {
    url = assertHttpUrl(creds.baseUrl + '/models');
  } catch (e) {
    return json(res, 400, { error: e.message });
  }
  const headers = creds.apiStyle === 'anthropic'
    ? { 'x-api-key': creds.apiKey, 'anthropic-version': '2023-06-01' }
    : { Authorization: `Bearer ${creds.apiKey}` };
  let upstream;
  try {
    upstream = await fetch(url, { headers });
  } catch (e) {
    const cause = (e.cause && (e.cause.code || e.cause.message)) || e.message;
    return json(res, 502, { error: `无法连接模型接口：${cause}` });
  }
  const text = await upstream.text();
  if (!upstream.ok) return json(res, upstream.status, { error: parseUpstreamError(text, upstream.status) });
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return json(res, 502, { error: '模型列表不是合法 JSON' });
  }
  const list = Array.isArray(data.data) ? data.data : Array.isArray(data.models) ? data.models : [];
  const models = list
    .map((m) => (typeof m === 'string' ? m : m.id || m.name || m.model))
    .filter(Boolean);
  json(res, 200, { models });
}

async function handleImage(req, res) {
  const payload = await readJson(req);
  const creds = resolveCreds(payload);
  if (!creds.baseUrl) return json(res, 400, { error: '请填写模型接口地址（Base URL）' });
  if (!creds.model) return json(res, 400, { error: '请填写图像模型名称' });
  const body = {
    model: creds.model,
    prompt: String(payload.prompt || ''),
    n: Math.min(Math.max(Number(payload.n) || 1, 1), 4),
    size: payload.size || '1024x1024',
  };
  if (payload.quality) body.quality = payload.quality;
  let url;
  try {
    url = assertHttpUrl(creds.baseUrl + '/images/generations');
  } catch (e) {
    return json(res, 400, { error: e.message });
  }
  let upstream;
  try {
    upstream = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${creds.apiKey}` },
      body: JSON.stringify(body),
    });
  } catch (e) {
    const cause = (e.cause && (e.cause.code || e.cause.message)) || e.message;
    return json(res, 502, { error: `无法连接图像接口：${cause}` });
  }
  const text = await upstream.text();
  if (!upstream.ok) return json(res, upstream.status, { error: parseUpstreamError(text, upstream.status) });
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return json(res, 502, { error: '图像接口返回了非 JSON 响应' });
  }
  const items = (data.data || []).map((d) => ({ url: d.url || '', b64: d.b64_json || '' }));
  json(res, 200, { images: items });
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const target = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!target.startsWith(PUBLIC_DIR)) return send(res, 403, 'Forbidden');
  fs.stat(target, (err, stat) => {
    if (err || !stat.isFile()) {
      // SPA fallback for extension-less routes
      if (!path.extname(rel)) {
        const index = path.join(PUBLIC_DIR, 'index.html');
        return fs.readFile(index, (e2, buf) => {
          if (e2) return send(res, 404, 'Not found');
          send(res, 200, buf, { 'Content-Type': MIME['.html'] });
        });
      }
      return send(res, 404, 'Not found');
    }
    const type = MIME[path.extname(target).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    fs.createReadStream(target).pipe(res);
  });
}

let projectRoutes = null;
for (const candidate of ['./api/routes.js', './api/routes.cjs']) {
  const p = path.join(ROOT, candidate.slice(2));
  if (fs.existsSync(p)) {
    projectRoutes = require(p);
    break;
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname === '/api/config' && req.method === 'GET') {
      return json(res, 200, {
        app: pkg.name,
        version: pkg.version,
        defaultBaseUrl: process.env.DEFAULT_BASE_URL || '',
        defaultModel: process.env.DEFAULT_MODEL || '',
        hasServerKey: Boolean(process.env.DEFAULT_API_KEY),
        defaultApiStyle: process.env.DEFAULT_API_STYLE || 'openai',
        defaultImageModel: process.env.DEFAULT_IMAGE_MODEL || '',
      });
    }
    if (url.pathname === '/api/chat' && req.method === 'POST') return await handleChat(req, res);
    if (url.pathname === '/api/models' && req.method === 'POST') return await handleModels(req, res);
    if (url.pathname === '/api/images' && req.method === 'POST') return await handleImage(req, res);
    if (url.pathname.startsWith('/api/') && projectRoutes) {
      const handled = await projectRoutes(req, res, url, { json, readJson, send, ROOT, PUBLIC_DIR });
      if (handled) return;
    }
    if (url.pathname.startsWith('/api/')) return json(res, 404, { error: '接口不存在' });
    return serveStatic(req, res, url.pathname);
  } catch (e) {
    if (!res.headersSent) json(res, 500, { error: e.message || '服务器内部错误' });
    else res.end();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`${pkg.name} v${pkg.version} running at http://${HOST}:${PORT}`);
});

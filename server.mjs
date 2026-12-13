import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { inspectSource } from './lib/inspect.mjs';
import { checkToolchains, languages, runSource } from './lib/toolchains.mjs';

const port = Number(process.env.COMPILER_STUDIO_PORT || process.env.SYNTAX_KILN_PORT || 4737);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('COMPILER_STUDIO_PORT must be a port from 1 to 65535.');
}
const url = `http://127.0.0.1:${port}`;
const origins = new Set([url, `http://localhost:${port}`]);
const maxRequestBytes = 256 * 1024;
const maxSourceLength = 32768;
const maxInputLength = 8192;

// Only these files can be served to the browser.
const siteFiles = [
  ['/', 'index.html', 'text/html'],
  ['/studio.css', 'studio.css', 'text/css'],
  ['/workbench.js', 'workbench.js', 'text/javascript'],
  ['/editor.js', 'editor.js', 'text/javascript'],
  ['/stages.js', 'stages.js', 'text/javascript'],
  ['/starters.js', 'starters.js', 'text/javascript'],
];
const assets = new Map();
for (const [route, file, type] of siteFiles) {
  const data = await readFile(new URL(`./public/${file}`, import.meta.url));
  assets.set(route, { data, type });
}

let activeRun = false;
let toolchainProbe;

function send(response, status, data, type = 'application/json') {
  response.writeHead(status, { 'Content-Type': `${type}; charset=utf-8` });
  response.end(type === 'application/json' ? JSON.stringify(data) : data);
}

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readSubmission(request) {
  const type = request.headers['content-type']?.split(';')[0].toLowerCase();
  if (type !== 'application/json') {
    throw new RequestError(415, 'Send an application/json request.');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes <= maxRequestBytes) chunks.push(chunk);
  }
  if (bytes > maxRequestBytes) throw new RequestError(413, 'This submission is too large.');
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RequestError(400, 'Send a valid JSON submission.');
  }
  if (!body || !languages.includes(body.language) || typeof body.source !== 'string') {
    throw new RequestError(400, 'Select a language and provide source text.');
  }
  const input = body.input ?? '';
  if (typeof input !== 'string' || input.length > maxInputLength || body.source.length > maxSourceLength) {
    throw new RequestError(400, 'Source is limited to 32,768 characters and standard input to 8,192.');
  }
  return { language: body.language, source: body.source, input };
}

async function handleRequest(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  response.setHeader('X-Content-Type-Options', 'nosniff');
  const origin = `http://${request.headers.host}`;
  if (!origins.has(origin)) return send(response, 403, { error: 'Open compiler studio from its local address.' });

  try {
    const route = new URL(request.url, url).pathname;
    const asset = assets.get(route);
    if (request.method === 'GET' && asset) return send(response, 200, asset.data, asset.type);
    if (route === '/favicon.ico' && request.method === 'GET') {
      response.writeHead(204);
      return response.end();
    }
    if (route === '/api/toolchains' && request.method === 'GET') {
      toolchainProbe ??= checkToolchains().finally(() => { toolchainProbe = null; });
      return send(response, 200, await toolchainProbe);
    }
    if (request.method !== 'POST' || !['/api/inspect', '/api/execute'].includes(route)) {
      return send(response, 404, { error: 'Page or endpoint not found.' });
    }
    // Reject browser submissions from other sites.
    if (request.headers.origin !== origin) {
      return send(response, 403, { error: 'This request must come from the local workbench.' });
    }
    const submission = await readSubmission(request);
    if (route === '/api/inspect') {
      return send(response, 200, inspectSource(submission.language, submission.source));
    }
    if (!submission.source.trim()) return send(response, 400, { error: 'Write or load a program before running it.' });
    if (activeRun) return send(response, 429, { error: 'Another program is running. Try again after it finishes.' });
    activeRun = true;
    try {
      return send(response, 200, await runSource(submission));
    } finally {
      activeRun = false;
    }
  } catch (error) {
    if (error instanceof RequestError) return send(response, error.status, { error: error.message });
    console.error(error);
    if (!response.destroyed) {
      send(response, 500, { error: 'The workbench could not complete the request. Check the server terminal.' });
    }
  }
}

const server = createServer(handleRequest);
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${port} is in use. For another port, set COMPILER_STUDIO_PORT before starting.`);
    process.exitCode = 1;
  } else {
    throw error;
  }
});
server.listen(port, '127.0.0.1', () => {
  console.log(`compiler studio is ready at ${url}`);
  if (process.argv.includes('--open') && process.platform === 'win32') {
    const browser = spawn(join(process.env.SystemRoot || 'C:/Windows', 'explorer.exe'), [url], {
      stdio: 'ignore',
      detached: true,
      windowsHide: true,
    });
    browser.on('error', () => console.log(`Open ${url} in your browser.`));
    browser.unref();
  }
});

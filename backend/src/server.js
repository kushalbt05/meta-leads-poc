const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const { LeadStore } = require('./store');
const { fetchMetaLead } = require('./meta');

loadDotEnv(path.join(__dirname, '..', '.env'));

let SocketServer;
try { ({ Server: SocketServer } = require('socket.io')); } catch { /* built-in SSE mode remains available */ }

const PORT = Number(process.env.PORT || 4123);
const VERIFY_TOKEN = process.env.META_VERIFY_TOKEN || 'local-demo-token';
const PAGE_ID = process.env.META_PAGE_ID || '';
const dataPath = process.env.LEADS_FILE || path.join(__dirname, '..', 'data', 'leads.json');
const store = new LeadStore(dataPath);
const clients = new Set();
const io = SocketServer ? new SocketServer({ cors: { origin: '*' } }) : null;
if (io) io.on('connection', (socket) => socket.emit('leads:initial', store.list()));
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.writeHead(204).end();

  if (req.method === 'GET' && url.pathname === '/privacy') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Privacy notice | Meta Leads PoC Test Page</title><main style="max-width:720px;margin:3rem auto;padding:0 1rem;font:16px/1.6 system-ui,sans-serif"><h1>Privacy notice</h1><p>This test form is used only to demonstrate a Meta lead webhook and a React Native lead list.</p><h2>Information collected</h2><p>The form may collect a name, email address, and phone number that you choose to submit. For this demonstration, use synthetic test details only.</p><h2>How information is used</h2><p>Submitted details are sent through Meta's lead form and webhook to the local proof-of-concept backend so the live delivery flow can be demonstrated. The backend stores test leads in a local JSON file and shows them in the demonstration app.</p><h2>Retention</h2><p>Test lead data is retained only long enough to complete the demonstration and can be removed from the local data file afterward. Do not submit real personal information through this test form.</p><h2>Contact</h2><p>This is a demonstration page for Meta Leads PoC Test Page and is not intended for real customer lead collection.</p></main></html>`);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/health') return json(res, 200, { ok: true, service: 'meta-leads-backend' });
  if (req.method === 'GET' && url.pathname === '/api/leads') return json(res, 200, { leads: store.list() });
  if (req.method === 'GET' && url.pathname === '/api/events' && url.searchParams.get('stream') === '1') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(`event: leads:initial\ndata: ${JSON.stringify(store.list())}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  if (url.pathname === '/socket.io/' && !SocketServer) return res.writeHead(501).end('Install backend dependencies to enable Socket.IO.');

  // Meta uses this GET request to verify the webhook URL before subscribing it.
  if (req.method === 'GET' && url.pathname === '/webhooks/meta') {
    if (url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === VERIFY_TOKEN && url.searchParams.has('hub.challenge')) {
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end(url.searchParams.get('hub.challenge'));
    } else res.writeHead(403).end();
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/demo/leads') {
    try {
      const body = await readJson(req);
      const lead = store.add({ name: clean(body.name, 'Demo Lead'), email: clean(body.email, 'demo@example.com'), phone: clean(body.phone, '+1 555 010 1234'), source: 'simulation', createdTime: new Date().toISOString() });
      broadcast('lead:new', lead);
      return json(res, 201, { lead });
    } catch (error) { return json(res, 400, { error: error.message }); }
  }

  if (req.method === 'DELETE' && url.pathname === '/api/demo/leads') {
    const removed = store.removeSimulated();
    const leads = store.list();
    broadcast('leads:replace', leads);
    return json(res, 200, { removed, leads });
  }

  if (req.method === 'POST' && url.pathname === '/webhooks/meta') {
    let rawBody;
    try { rawBody = await readBody(req); } catch (error) { console.error('Invalid webhook body:', error.message); return res.writeHead(400).end(); }
    if (!validMetaSignature(rawBody, req.headers['x-hub-signature-256'])) {
      console.error('Rejected Meta webhook: signature check failed.');
      return res.writeHead(401).end();
    }
    let body;
    try { body = JSON.parse(rawBody.toString('utf8')); } catch { return res.writeHead(400).end(); }
    res.writeHead(200).end(); // Acknowledge quickly; process events asynchronously.
    console.log('Meta webhook notification received.');
    processMetaNotification(body).catch((error) => console.error('Webhook processing failed:', error.message));
    return;
  }

  res.writeHead(404).end('Not found');
});
if (io) io.attach(server);

function broadcast(event, payload) {
  if (io) io.emit(event, payload);
  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const response of clients) response.write(frame);
}

function loadDotEnv(file) {
  try {
    for (const line of require('node:fs').readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch { /* .env is optional */ }
}

async function processMetaNotification(body) {
  for (const entry of Array.isArray(body?.entry) ? body.entry : []) {
    for (const change of entry.changes || []) {
      if (change.field !== 'leadgen') continue;
      const leadId = change.value?.leadgen_id;
      const pageId = String(change.value?.page_id || entry.id || '');
      if (!leadId) {
        console.warn('Ignored Meta leadgen notification without a lead ID.');
        continue;
      }
      if (PAGE_ID && pageId !== PAGE_ID) {
        console.warn('Ignored Meta leadgen notification: Page ID does not match META_PAGE_ID.');
        continue;
      }
      try {
        const fields = await fetchMetaLead(leadId);
        const webhookTime = Number(change.value?.created_time);
        const createdTime = fields.createdTime || (Number.isFinite(webhookTime) && webhookTime > 0 ? new Date(webhookTime * 1000).toISOString() : undefined);
        const lead = store.add({ ...fields, source: 'meta', leadId, pageId, createdTime });
        broadcast('lead:new', lead);
        console.log('Meta lead retrieved, stored, and broadcast to connected apps.');
      } catch (error) { console.error(`Could not retrieve Meta lead ${leadId}:`, error.message); }
    }
  }
}

function clean(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 200) : fallback;
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
}

function readJson(req) {
  return readBody(req).then((raw) => JSON.parse(raw.toString('utf8')));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let length = 0;
    req.on('data', (chunk) => { length += chunk.length; if (length > 1024 * 1024) { reject(new Error('Request body too large')); req.destroy(); return; } chunks.push(chunk); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function validMetaSignature(rawBody, supplied) {
  const secret = process.env.META_APP_SECRET;
  if (!secret) return true; // Local demo; configure the App Secret for a live webhook.
  if (typeof supplied !== 'string' || !/^sha256=[a-f0-9]{64}$/i.test(supplied)) return false;
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(supplied));
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Meta Leads backend listening on http://localhost:${PORT}`);
  console.log(`Webhook callback: http://localhost:${PORT}/webhooks/meta`);
  console.log(`Meta verify token: ${VERIFY_TOKEN === 'local-demo-token' ? 'local-demo-token (change before Meta setup)' : 'configured'}`);
  console.log(`Realtime: ${io ? 'Socket.IO and ' : ''}GET /api/events?stream=1 (SSE)`);
});

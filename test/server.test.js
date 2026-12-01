const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const test = require('node:test');

process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';

const supabaseRequests = [];
const originalFetch = global.fetch;
const jsonResponse = (value, status = 200) => new Response(JSON.stringify(value), {
  status,
  headers: { 'Content-Type': 'application/json' }
});

global.fetch = async (input, options = {}) => {
  const url = new URL(input);
  supabaseRequests.push({ url, options });

  if (url.pathname === '/rest/v1/cordel_booklets' && options.method === 'POST') {
    const body = JSON.parse(options.body);
    return jsonResponse([{
      id: '123e4567-e89b-42d3-a456-426614174000',
      name: body.name,
      description: body.description,
      cover_image_url: body.cover_image_url || null
    }], 201);
  }
  if (url.pathname.startsWith('/storage/v1/object/cordel-pages/')) {
    return new Response(null, { status: 200 });
  }
  return jsonResponse([]);
};

const app = require('../server');
const server = app.listen(0);

test.before(async () => {
  await once(server, 'listening');
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  global.fetch = originalFetch;
});

function request(path, { method = 'GET', body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const outgoing = http.request({
      host: '127.0.0.1',
      port: server.address().port,
      path,
      method,
      headers
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          status: response.statusCode,
          body: text
            ? response.headers['content-type'].includes('application/json') ? JSON.parse(text) : text
            : null
        });
      });
    });
    outgoing.on('error', reject);
    if (body) outgoing.write(body);
    outgoing.end();
  });
}

function imageForm(mimeType, bytes) {
  const boundary = 'cordel-test-boundary';
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="page.jpg"\r\nContent-Type: ${mimeType}\r\n\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`)
  ]);
  return {
    body,
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': body.length
    }
  };
}

test('serves the public application and health check', async () => {
  const page = await request('/');
  const health = await request('/api/health');

  assert.equal(page.status, 200);
  assert.match(page.body, /Cordel 2026/);
  assert.equal(health.status, 200);
  assert.deepEqual(health.body, { status: 'ok' });
});

test('allows public booklet creation through the server API', async () => {
  const response = await request('/api/booklets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Livreto de teste',
      description: '',
      cover_image_url: 'https://images.example.test/capa.jpg'
    })
  });

  assert.equal(response.status, 201);
  assert.equal(response.body.name, 'Livreto de teste');
  assert.equal(response.body.cover_image_url, 'https://images.example.test/capa.jpg');
  assert.equal(JSON.parse(supabaseRequests.at(-1).options.body).cover_image_url, 'https://images.example.test/capa.jpg');
  assert.equal(supabaseRequests.at(-1).options.method, 'POST');
  assert.equal(supabaseRequests.at(-1).options.headers.apikey, 'sb_secret_test');
  assert.equal(supabaseRequests.at(-1).options.headers.Authorization, undefined);
});

test('rejects invalid booklet cover URLs before writing to the database', async () => {
  const callsBefore = supabaseRequests.length;
  const response = await request('/api/booklets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Livreto inválido',
      description: '',
      cover_image_url: 'javascript:alert(1)'
    })
  });

  assert.equal(response.status, 400);
  assert.equal(supabaseRequests.length, callsBefore);
});

test('supports the legacy service-role environment variable', async () => {
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_SECRET_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'legacy-service-role-key';
  let response;
  let headers;
  try {
    response = await request('/api/booklets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Livreto legado', description: '' })
    });
    headers = supabaseRequests.at(-1).options.headers;
  } finally {
    if (secretKey === undefined) delete process.env.SUPABASE_SECRET_KEY;
    else process.env.SUPABASE_SECRET_KEY = secretKey;
    if (serviceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = serviceRoleKey;
  }

  assert.equal(response.status, 201);
  assert.equal(headers.apikey, 'legacy-service-role-key');
  assert.equal(headers.Authorization, 'Bearer legacy-service-role-key');
});

test('rejects invalid page image URLs before writing to the database', async () => {
  const callsBefore = supabaseRequests.length;
  const response = await request('/api/pages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      booklet_id: '123e4567-e89b-42d3-a456-426614174000',
      page_number: 1,
      page_type: 'frente',
      image_url: 'javascript:alert(1)'
    })
  });

  assert.equal(response.status, 400);
  assert.equal(supabaseRequests.length, callsBefore);
});

test('uploads valid images to the public storage bucket', async () => {
  const form = imageForm('image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0x00]));
  const response = await request('/api/uploads', { method: 'POST', ...form });
  const headers = supabaseRequests.at(-1).options.headers;

  assert.equal(response.status, 201);
  assert.match(response.body.image_url, /^https:\/\/supabase\.test\/storage\/v1\/object\/public\/cordel-pages\/uploads\//);
  assert.equal(headers.apikey, 'sb_secret_test');
  assert.equal(headers.Authorization, undefined);
});

test('rejects invalid image content before sending it to storage', async () => {
  const callsBefore = supabaseRequests.length;
  const form = imageForm('image/jpeg', Buffer.from('not an image'));
  const response = await request('/api/uploads', { method: 'POST', ...form });

  assert.equal(response.status, 400);
  assert.equal(supabaseRequests.length, callsBefore);
});

const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const multer = require('multer');

require('dotenv').config();

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STORAGE_BUCKET = 'cordel-pages';
const IMAGE_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp']
]);

const app = express();
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024, files: 1 },
  fileFilter(request, file, callback) {
    if (!IMAGE_TYPES.has(file.mimetype)) {
      return callback(new Error('Use uma imagem JPG, PNG ou WebP.'));
    }
    callback(null, true);
  }
});
app.disable('x-powered-by');
if (process.env.VERCEL || process.env.RENDER) app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use('/api', (request, response, next) => {
  response.setHeader('Cache-Control', 'no-store');
  next();
});

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    const error = new Error('Configure SUPABASE_URL e SUPABASE_SECRET_KEY no servidor.');
    error.status = 503;
    throw error;
  }
  return { url: url.replace(/\/+$/, ''), key };
}

function supabaseAuthHeaders(key) {
  const headers = { apikey: key };
  if (!key.startsWith('sb_secret_')) headers.Authorization = `Bearer ${key}`;
  return headers;
}

async function supabaseRequest(tableOrRpc, query = '', options = {}) {
  const { url, key } = getSupabaseConfig();
  const endpoint = tableOrRpc.startsWith('rpc/')
    ? `${url}/rest/v1/${tableOrRpc}`
    : `${url}/rest/v1/${tableOrRpc}${query ? `?${query}` : ''}`;
  const headers = {
    ...supabaseAuthHeaders(key),
    Accept: 'application/json'
  };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.prefer) headers.Prefer = options.prefer;

  const result = await fetch(endpoint, {
    method: options.method || 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const text = await result.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error('O banco retornou uma resposta inválida.');
  }
  if (!result.ok) {
    const error = new Error(data && data.message ? data.message : 'Não foi possível acessar o banco de dados.');
    error.status = result.status >= 500 ? 502 : result.status;
    throw error;
  }
  return data;
}

function asyncRoute(handler) {
  return (request, response, next) => Promise.resolve(handler(request, response, next)).catch(next);
}

function validId(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function validateBooklet(body) {
  body = body && typeof body === 'object' ? body : {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const hasCoverImage = Object.prototype.hasOwnProperty.call(body, 'cover_image_url');
  const coverImageUrl = typeof body.cover_image_url === 'string'
    ? body.cover_image_url.trim() || null
    : body.cover_image_url === null ? null : undefined;
  let validCoverImageUrl = coverImageUrl === null;
  if (coverImageUrl !== null && coverImageUrl !== undefined) {
    try {
      validCoverImageUrl = new URL(coverImageUrl).protocol === 'https:';
    } catch {
      validCoverImageUrl = false;
    }
  }
  if (!name || name.length > 200 || description.length > 2000 ||
      hasCoverImage && (coverImageUrl === undefined || !validCoverImageUrl || coverImageUrl !== null && coverImageUrl.length > 2048)) {
    return { error: 'Confira o nome, a descrição e a URL HTTPS da capa.' };
  }
  const value = { name, description };
  if (hasCoverImage) value.cover_image_url = coverImageUrl;
  return { value };
}

function validatePage(body) {
  body = body && typeof body === 'object' ? body : {};
  const pageNumber = Number(body.page_number);
  const imageUrl = typeof body.image_url === 'string' ? body.image_url.trim() : '';
  let isHttpsUrl = false;
  try {
    isHttpsUrl = new URL(imageUrl).protocol === 'https:';
  } catch {
    isHttpsUrl = false;
  }
  if (!validId(body.booklet_id) || !Number.isSafeInteger(pageNumber) || pageNumber < 1 ||
      !['frente', 'verso'].includes(body.page_type) ||
      !imageUrl || imageUrl.length > 2048 || (!imageUrl.startsWith('/') || imageUrl.startsWith('//')) && !isHttpsUrl) {
    return { error: 'Confira o livreto, o número, o tipo e o endereço da imagem.' };
  }
  return {
    value: {
      booklet_id: body.booklet_id,
      page_number: pageNumber,
      page_type: body.page_type,
      image_url: imageUrl
    }
  };
}

function hasValidImageSignature(buffer, mimeType) {
  if (mimeType === 'image/jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mimeType === 'image/webp') {
    return buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP';
  }
  return false;
}

app.get('/api/health', (request, response) => {
  response.json({ status: 'ok' });
});

app.get('/api/booklets', asyncRoute(async (request, response) => {
  const data = await supabaseRequest('cordel_booklets', 'select=*&order=created_at.desc');
  response.json(data);
}));

app.get('/api/booklets/:id/pages', asyncRoute(async (request, response) => {
  if (!validId(request.params.id)) return response.status(400).json({ error: 'Identificador de livreto inválido.' });
  const data = await supabaseRequest(
    'cordel_pages',
    `select=*&booklet_id=eq.${request.params.id}&order=page_number.asc`
  );
  response.json(data);
}));

app.get('/api/pages/:id', asyncRoute(async (request, response) => {
  if (!validId(request.params.id)) return response.status(400).json({ error: 'Identificador de página inválido.' });
  const data = await supabaseRequest('cordel_pages', `id=eq.${request.params.id}&select=*`);
  if (!data.length) return response.status(404).json({ error: 'Página não encontrada.' });
  response.json(data[0]);
}));

app.post('/api/uploads', (request, response, next) => {
  imageUpload.single('image')(request, response, error => {
    if (!error) return next();
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    return response.status(tooLarge ? 413 : 400).json({
      error: tooLarge ? 'A imagem deve ter no máximo 4 MB.' : error.message
    });
  });
}, asyncRoute(async (request, response) => {
  if (!request.file) return response.status(400).json({ error: 'Selecione uma imagem para enviar.' });
  if (!hasValidImageSignature(request.file.buffer, request.file.mimetype)) {
    return response.status(400).json({ error: 'O arquivo selecionado não corresponde a uma imagem JPG, PNG ou WebP válida.' });
  }

  const { url, key } = getSupabaseConfig();
  const extension = IMAGE_TYPES.get(request.file.mimetype);
  const objectPath = `uploads/${crypto.randomUUID()}.${extension}`;
  const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
  const result = await fetch(`${url}/storage/v1/object/${STORAGE_BUCKET}/${encodedPath}`, {
    method: 'POST',
    headers: {
      ...supabaseAuthHeaders(key),
      'Content-Type': request.file.mimetype
    },
    body: request.file.buffer
  });

  if (!result.ok) {
    const error = new Error('Não foi possível enviar a imagem para o armazenamento.');
    error.status = result.status >= 500 ? 502 : result.status;
    throw error;
  }

  response.status(201).json({
    image_url: `${url}/storage/v1/object/public/${STORAGE_BUCKET}/${encodedPath}`
  });
}));

app.post('/api/booklets', asyncRoute(async (request, response) => {
  const parsed = validateBooklet(request.body);
  if (parsed.error) return response.status(400).json({ error: parsed.error });
  const data = await supabaseRequest('cordel_booklets', 'select=*', {
    method: 'POST',
    body: parsed.value,
    prefer: 'return=representation'
  });
  response.status(201).json(data[0]);
}));

app.patch('/api/booklets/:id', asyncRoute(async (request, response) => {
  if (!validId(request.params.id)) return response.status(400).json({ error: 'Identificador de livreto inválido.' });
  const parsed = validateBooklet(request.body);
  if (parsed.error) return response.status(400).json({ error: parsed.error });
  const data = await supabaseRequest('cordel_booklets', `id=eq.${request.params.id}&select=*`, {
    method: 'PATCH',
    body: parsed.value,
    prefer: 'return=representation'
  });
  if (!data.length) return response.status(404).json({ error: 'Livreto não encontrado.' });
  response.json(data[0]);
}));

app.delete('/api/booklets/:id', asyncRoute(async (request, response) => {
  if (!validId(request.params.id)) return response.status(400).json({ error: 'Identificador de livreto inválido.' });
  await supabaseRequest('cordel_booklets', `id=eq.${request.params.id}`, {
    method: 'DELETE',
    prefer: 'return=minimal'
  });
  response.status(204).end();
}));

app.post('/api/pages', asyncRoute(async (request, response) => {
  const parsed = validatePage(request.body);
  if (parsed.error) return response.status(400).json({ error: parsed.error });
  const data = await supabaseRequest('cordel_pages', 'select=*', {
    method: 'POST',
    body: parsed.value,
    prefer: 'return=representation'
  });
  response.status(201).json(data[0]);
}));

app.patch('/api/pages/:id', asyncRoute(async (request, response) => {
  if (!validId(request.params.id)) return response.status(400).json({ error: 'Identificador de página inválido.' });
  const parsed = validatePage(request.body);
  if (parsed.error) return response.status(400).json({ error: parsed.error });
  const data = await supabaseRequest('cordel_pages', `id=eq.${request.params.id}&select=*`, {
    method: 'PATCH',
    body: parsed.value,
    prefer: 'return=representation'
  });
  if (!data.length) return response.status(404).json({ error: 'Página não encontrada.' });
  response.json(data[0]);
}));

app.delete('/api/pages/:id', asyncRoute(async (request, response) => {
  if (!validId(request.params.id)) return response.status(400).json({ error: 'Identificador de página inválido.' });
  await supabaseRequest('cordel_pages', `id=eq.${request.params.id}`, {
    method: 'DELETE',
    prefer: 'return=minimal'
  });
  response.status(204).end();
}));

app.post('/api/booklets/:id/reorder', asyncRoute(async (request, response) => {
  const bookletId = request.params.id;
  const pageIds = request.body && request.body.page_ids;
  if (!validId(bookletId) || !Array.isArray(pageIds) || pageIds.some(id => !validId(id)) ||
      new Set(pageIds).size !== pageIds.length) {
    return response.status(400).json({ error: 'A lista de páginas para reordenar é inválida.' });
  }
  await supabaseRequest('rpc/reorder_cordel_pages', '', {
    method: 'POST',
    body: { p_booklet_id: bookletId, p_page_ids: pageIds }
  });
  response.json({ saved: true });
}));

app.get('/', (request, response) => {
  response.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.use(express.static(PUBLIC_DIR, { index: false }));

app.use('/api', (request, response) => {
  response.status(404).json({ error: 'Rota da API não encontrada.' });
});

app.use((error, request, response, next) => {
  if (response.headersSent) return next(error);
  const status = Number.isInteger(error.status) ? error.status : 500;
  if (status >= 500) console.error(error);
  response.status(status).json({
    error: status >= 500 ? 'Ocorreu um erro no servidor. Tente novamente.' : error.message
  });
});

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log(`Cordel 2026 disponível em http://localhost:${port}`));
}

module.exports = app;

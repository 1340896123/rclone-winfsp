import { PAGE } from './page.mjs';

const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER = 'application/vnd.google-apps.folder';
const FIELDS = 'id,name,mimeType,size,modifiedTime,parents,trashed,webViewLink';
const CHUNK = 32 * 1024 * 1024,
  MAX_DAV = 95 * 1024 * 1024;
const enc = new TextEncoder(),
  dec = new TextDecoder();
const HOST = 'https://drive.example.com';
const CALLBACK = HOST + '/oauth/callback';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, msg) => {
  throw new HttpError(status, msg);
};
const headers = (x = {}) => ({
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  ...x,
});
const json = (v, status = 200, h = {}) =>
  new Response(JSON.stringify(v), {
    status,
    headers: headers({ 'Content-Type': 'application/json; charset=utf-8', ...h }),
  });
const empty = (status = 204, h = {}) => new Response(null, { status, headers: headers(h) });
const redirect = (url, h = {}) => empty(302, { Location: url, ...h });
function b64(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}
function unb64(s) {
  return Uint8Array.from(
    atob(
      s
        .replaceAll('-', '+')
        .replaceAll('_', '/')
        .padEnd(Math.ceil(s.length / 4) * 4, '='),
    ),
    (c) => c.charCodeAt(0),
  );
}
const rand = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const digest = async (s) => b64(await crypto.subtle.digest('SHA-256', enc.encode(s)));
async function aes(env) {
  return crypto.subtle.importKey('raw', unb64(env.APP_KEY), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function seal(env, v) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return (
    b64(iv) +
    '.' +
    b64(
      await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        await aes(env),
        enc.encode(JSON.stringify(v)),
      ),
    )
  );
}
async function unseal(env, v) {
  const [iv, data] = v.split('.');
  return JSON.parse(
    dec.decode(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aes(env), unb64(data)),
    ),
  );
}
const cookie = (req, k) =>
  req.headers
    .get('Cookie')
    ?.split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith(k + '='))
    ?.slice(k.length + 1);
const setcookie = (k, v, max) =>
  k + '=' + v + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + max;
const allowed = (env, email) =>
  typeof email === 'string' &&
  env.ALLOWED_EMAILS?.split(',')
    .map((x) => x.trim().toLowerCase())
    .includes(email.toLowerCase());
const ready = (env) =>
  Boolean(
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.APP_KEY && env.DB && env.ALLOWED_EMAILS,
  );
const stmt = (env, sql, ...args) => env.DB.prepare(sql).bind(...args);
async function get(env, sql, ...args) {
  return stmt(env, sql, ...args).first();
}
async function run(env, sql, ...args) {
  return stmt(env, sql, ...args).run();
}
function guardOrigin(req) {
  if (req.headers.get('Origin') !== HOST) fail(403, '请求来源无效');
}
function nameCheck(n) {
  if (typeof n !== 'string' || !n.trim() || n.length > 255 || /[\x00-\x1f]/.test(n))
    fail(400, '文件名无效');
  return n;
}
function idCheck(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(id)) fail(400, '文件 ID 无效');
  return id;
}
const quote = (s) => "'" + s.replaceAll('\\', '\\\\').replaceAll("'", "\\'") + "'";
function apiUrl(base, path, params = {}) {
  let u = new URL(base + path);
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
  return u;
}
async function google(token, base, path, params = {}, init = {}) {
  const h = new Headers(init.headers);
  h.set('Authorization', 'Bearer ' + token);
  return fetch(apiUrl(base, path, params), { ...init, headers: h, redirect: 'manual' });
}
async function checked(r) {
  if (r.ok) return r;
  let msg = 'Google Drive 返回 HTTP ' + r.status;
  try {
    const j = await r.json();
    if (j.error?.message) msg += ': ' + String(j.error.message).slice(0, 300);
  } catch {}
  fail(r.status === 401 ? 401 : r.status, msg);
}
async function gj(token, path, params = {}, method = 'GET', body) {
  const init = { method };
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  return (await checked(await google(token, DRIVE, path, params, init))).json();
}
async function exchange(env, params) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      ...params,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
    }),
  });
  if (!r.ok) fail(401, 'Google OAuth 授权失败，请重新登录');
  return r.json();
}
async function login(req, env) {
  if (!ready(env))
    fail(503, '尚未配置 Google OAuth，请在 Worker Secrets 中设置 Client ID 和 Client Secret');
  const state = rand(),
    verifier = rand();
  const value = await seal(env, { state, verifier, exp: Date.now() + 600000 });
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: CALLBACK,
    response_type: 'code',
    scope: 'openid email https://www.googleapis.com/auth/drive',
    access_type: 'offline',
    prompt: 'consent',
    state,
    code_challenge: await digest(verifier),
    code_challenge_method: 'S256',
  }).toString();
  return redirect(u.toString(), { 'Set-Cookie': setcookie('oauth', value, 600) });
}
async function callback(req, env, u) {
  if (!ready(env)) fail(503, 'OAuth 未配置');
  let state;
  try {
    state = await unseal(env, cookie(req, 'oauth') || '');
  } catch {
    fail(403, 'OAuth 会话无效');
  }
  if (
    state.exp < Date.now() ||
    state.state !== u.searchParams.get('state') ||
    !u.searchParams.get('code')
  )
    fail(403, 'OAuth 回调无效或授权已取消');
  const t = await exchange(env, {
    code: u.searchParams.get('code'),
    grant_type: 'authorization_code',
    redirect_uri: CALLBACK,
    code_verifier: state.verifier,
  });
  const p = await (
    await checked(
      await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: 'Bearer ' + t.access_token },
      }),
    )
  ).json();
  if (p.email_verified !== true || !allowed(env, p.email)) fail(403, '该 Google 账号不在允许列表内');
  const email = p.email.toLowerCase(),
    old = await get(env, 'SELECT refresh FROM accounts WHERE email=?', email);
  if (!t.refresh_token && !old?.refresh) fail(401, '没有获得 Google Refresh Token，请重新授权');
  const refresh = t.refresh_token ? await seal(env, t.refresh_token) : old.refresh;
  await run(
    env,
    'INSERT INTO accounts(email,refresh,access,expiry) VALUES(?,?,?,?) ON CONFLICT(email) DO UPDATE SET refresh=excluded.refresh,access=excluded.access,expiry=excluded.expiry',
    email,
    refresh,
    await seal(env, t.access_token),
    Date.now() + t.expires_in * 1000,
  );
  const sid = rand();
  await run(
    env,
    'INSERT INTO sessions(hash,email,expiry) VALUES(?,?,?)',
    await digest(sid),
    email,
    Date.now() + 7 * 86400000,
  );
  let h = new Headers(headers({ Location: HOST + '/' }));
  h.append('Set-Cookie', setcookie('session', sid, 604800));
  h.append('Set-Cookie', setcookie('oauth', '', 0));
  return new Response(null, { status: 302, headers: h });
}
async function session(req, env) {
  let sid = cookie(req, 'session');
  if (!sid || !ready(env)) return null;
  let row = await get(
    env,
    'SELECT email FROM sessions WHERE hash=? AND expiry>?',
    await digest(sid),
    Date.now(),
  );
  return row && allowed(env, row.email) ? row.email : null;
}
async function token(env, email) {
  const a = await get(env, 'SELECT refresh,access,expiry FROM accounts WHERE email=?', email);
  if (!a) fail(401, '请通过网页重新登录 Google');
  if (a.expiry > Date.now() + 60000 && a.access) return unseal(env, a.access);
  const t = await exchange(env, {
    grant_type: 'refresh_token',
    refresh_token: await unseal(env, a.refresh),
  });
  await run(
    env,
    'UPDATE accounts SET access=?,expiry=?,refresh=? WHERE email=?',
    await seal(env, t.access_token),
    Date.now() + t.expires_in * 1000,
    t.refresh_token ? await seal(env, t.refresh_token) : a.refresh,
    email,
  );
  return t.access_token;
}
async function davAuth(req, env) {
  if (!ready(env)) return null;
  const h = req.headers.get('Authorization') || '';
  if (!h.startsWith('Basic ')) return null;
  try {
    const raw = atob(h.slice(6)),
      i = raw.indexOf(':'),
      email = raw.slice(0, i).toLowerCase(),
      password = raw.slice(i + 1);
    if (!allowed(env, email) || !password || i < 0) return null;
    const row = await get(
      env,
      'SELECT email FROM app_passwords WHERE hash=? AND email=?',
      await digest(password),
      email,
    );
    return row?.email || null;
  } catch {
    return null;
  }
}
async function list(t, parent, extra = '', pageToken) {
  return gj(t, '/files', {
    q: quote(idCheck(parent)) + ' in parents and trashed = false' + (extra ? ' and ' + extra : ''),
    fields: 'nextPageToken,files(' + FIELDS + ')',
    pageSize: 100,
    orderBy: 'folder,name_natural',
    pageToken,
  });
}
async function all(t, parent, extra = '') {
  let files = [],
    p;
  do {
    const x = await list(t, parent, extra, p);
    files.push(...x.files);
    p = x.nextPageToken;
    if (files.length > 3000) fail(507, '目录文件太多，无法一次列举');
  } while (p);
  return files;
}
async function meta(t, id) {
  return gj(t, '/files/' + idCheck(id), { fields: FIELDS });
}
async function makeFolder(t, parent, name) {
  return gj(t, '/files', { fields: FIELDS }, 'POST', {
    name: nameCheck(name),
    mimeType: FOLDER,
    parents: [idCheck(parent)],
  });
}
async function update(t, id, body, params = {}) {
  return gj(t, '/files/' + idCheck(id), { fields: FIELDS, ...params }, 'PATCH', body);
}
const exportTypes = {
  'application/vnd.google-apps.document': [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.docx',
  ],
  'application/vnd.google-apps.spreadsheet': [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.xlsx',
  ],
  'application/vnd.google-apps.presentation': [
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.pptx',
  ],
  'application/vnd.google-apps.drawing': ['application/pdf', '.pdf'],
};
function disposition(name) {
  return "attachment; filename*=UTF-8''" + encodeURIComponent(name).replaceAll("'", '%27');
}
async function download(req, t, m, head = false) {
  if (m.trashed || m.mimeType === FOLDER) fail(404, '文件不存在');
  let exp = exportTypes[m.mimeType],
    name = m.name + (exp?.[1] || '');
  if (m.mimeType.startsWith('application/vnd.google-apps.') && !exp)
    fail(415, '此 Google 原生文件类型不能直接下载');
  if (head)
    return empty(200, {
      'Content-Type': exp?.[0] || m.mimeType,
      'Content-Disposition': disposition(name),
      ...(m.size !== undefined ? { 'Content-Length': m.size, 'Accept-Ranges': 'bytes' } : {}),
    });
  const h = new Headers();
  if (req.headers.has('Range') && !exp) h.set('Range', req.headers.get('Range'));
  const r = await google(
    t,
    DRIVE,
    '/files/' + idCheck(m.id) + (exp ? '/export' : ''),
    exp ? { mimeType: exp[0] } : { alt: 'media' },
    { headers: h },
  );
  if (!r.ok && r.status !== 416) await checked(r);
  const out = new Headers(
    headers({ 'Content-Type': exp?.[0] || m.mimeType, 'Content-Disposition': disposition(name) }),
  );
  for (const x of ['Content-Length', 'Content-Range', 'Accept-Ranges', 'ETag', 'Last-Modified'])
    if (r.headers.has(x)) out.set(x, r.headers.get(x));
  return new Response(r.body, { status: r.status, headers: out });
}
async function openUpload(t, parent, name, mime, size, existing) {
  const fields = FIELDS,
    metadata = { name: nameCheck(name), mimeType: mime || 'application/octet-stream' };
  if (!existing) metadata.parents = [idCheck(parent)];
  const r = await checked(
    await google(
      t,
      UPLOAD,
      '/files' + (existing ? '/' + idCheck(existing) : ''),
      { uploadType: 'resumable', fields },
      {
        method: existing ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Upload-Content-Type': metadata.mimeType,
          'X-Upload-Content-Length': String(size),
        },
        body: JSON.stringify(metadata),
      },
    ),
  );
  const loc = r.headers.get('Location');
  if (!loc) fail(502, 'Google 未返回上传会话');
  return validateLocation(loc);
}
function validateLocation(loc) {
  const u = new URL(loc);
  if (
    u.protocol !== 'https:' ||
    u.hostname !== 'www.googleapis.com' ||
    !u.pathname.startsWith('/upload/drive/')
  )
    fail(502, 'Google 上传会话地址无效');
  return u.toString();
}
async function putStream(url, headers, body, length) {
  if (!length)
    return fetch(url, { method: 'PUT', headers, body: new Uint8Array(0), redirect: 'manual' });
  if (!body) fail(400, 'Request body required');
  const { readable, writable } = new FixedLengthStream(length);
  const pumping = body.pipeTo(writable);
  const response = fetch(url, { method: 'PUT', headers, body: readable, redirect: 'manual' });
  const [r] = await Promise.all([response, pumping]);
  return r;
}
function rangeOffset(r) {
  const m = /^bytes=0-(\d+)$/.exec(r || '');
  return m ? Number(m[1]) + 1 : 0;
}
function safeSize(n) {
  if (!Number.isSafeInteger(n) || n < 0) fail(400, '文件大小无效');
  return n;
}
async function uploadResult(env, email, id, row, r) {
  if (r.status === 308) return { offset: rangeOffset(r.headers.get('Range')), done: false };
  if (r.ok) {
    let file = await r.json();
    await run(
      env,
      'UPDATE uploads SET finished=? WHERE id=? AND email=?',
      JSON.stringify(file),
      id,
      email,
    );
    return { offset: row.size, done: true, file };
  }
  if (r.status === 404 || r.status === 410) fail(410, '上传会话已过期，请重新开始');
  await checked(r);
}
async function zeroUpload(t, parent, name, mime, existing) {
  const boundary = 'drive_' + crypto.randomUUID();
  const meta = { name: nameCheck(name), mimeType: mime };
  if (!existing) meta.parents = [idCheck(parent)];
  const body =
    '--' +
    boundary +
    '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(meta) +
    '\r\n--' +
    boundary +
    '\r\nContent-Type: ' +
    mime +
    '\r\n\r\n\r\n--' +
    boundary +
    '--\r\n';
  return (
    await checked(
      await google(
        t,
        UPLOAD,
        '/files' + (existing ? '/' + idCheck(existing) : ''),
        { uploadType: 'multipart', fields: FIELDS },
        {
          method: existing ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
          body,
        },
      ),
    )
  ).json();
}
function checkMime(v) {
  return typeof v === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(v) ? v : 'application/octet-stream';
}
async function api(req, env, u, email) {
  const p = u.pathname,
    m = req.method;
  if (!['GET', 'HEAD'].includes(m)) guardOrigin(req);
  if (p === '/api/logout' && m === 'POST') {
    const sid = cookie(req, 'session');
    if (sid) await run(env, 'DELETE FROM sessions WHERE hash=?', await digest(sid));
    return empty(204, { 'Set-Cookie': setcookie('session', '', 0) });
  }
  if (p === '/api/password' && m === 'GET') {
    const result = await stmt(
      env,
      'SELECT id,label,created FROM app_passwords WHERE email=? ORDER BY created DESC',
      email,
    ).all();
    return json(result.results);
  }
  if (p === '/api/password' && m === 'POST') {
    let data = await req.json();
    const password = rand(),
      id = crypto.randomUUID();
    await run(
      env,
      'INSERT INTO app_passwords(id,email,hash,label,created) VALUES(?,?,?,?,?)',
      id,
      email,
      await digest(password),
      nameCheck(data.label || 'WebDAV'),
      Date.now(),
    );
    return json({ email, password, id });
  }
  if (p === '/api/password' && m === 'DELETE') {
    await run(env, 'DELETE FROM app_passwords WHERE email=? AND id=?', email, u.searchParams.get('id'));
    return empty();
  }
  const t = await token(env, email);
  if (p === '/api/files' && m === 'GET') {
    const search = u.searchParams.get('q');
    return json(
      await list(
        t,
        u.searchParams.get('parent') || 'root',
        search ? 'name contains ' + quote(search) : '',
        u.searchParams.get('pageToken') || undefined,
      ),
    );
  }
  if (p === '/api/quota' && m === 'GET')
    return json(await gj(t, '/about', { fields: 'storageQuota,user(displayName,emailAddress)' }));
  if (p === '/api/download' && (m === 'GET' || m === 'HEAD'))
    return download(req, t, await meta(t, u.searchParams.get('id')), m === 'HEAD');
  if (p === '/api/folder' && m === 'POST') {
    const j = await req.json();
    return json(await makeFolder(t, j.parent, j.name), 201);
  }
  if (p === '/api/rename' && m === 'POST') {
    const j = await req.json();
    return json(await update(t, j.id, { name: nameCheck(j.name) }));
  }
  if (p === '/api/trash' && m === 'POST') {
    const j = await req.json();
    return json(await update(t, j.id, { trashed: true }));
  }
  if (p === '/api/move' && m === 'POST') {
    const j = await req.json(),
      item = await meta(t, j.id);
    if (item.mimeType === FOLDER && j.parent === j.id) fail(400, '不能移动到自身');
    return json(
      await update(
        t,
        j.id,
        {},
        { addParents: idCheck(j.parent), removeParents: (item.parents || []).join(',') },
      ),
    );
  }
  if (p === '/api/uploads' && m === 'POST') {
    const j = await req.json(),
      size = safeSize(j.size),
      mime = checkMime(j.mimeType),
      id = crypto.randomUUID();
    if (size === 0)
      return json({ done: true, offset: 0, file: await zeroUpload(t, j.parent, j.name, mime) });
    const loc = await openUpload(t, j.parent, j.name, mime, size);
    await run(
      env,
      'INSERT INTO uploads(id,email,location,size,created) VALUES(?,?,?,?,?)',
      id,
      email,
      await seal(env, loc),
      size,
      Date.now(),
    );
    return json({ id, offset: 0, done: false }, 201);
  }
  const match = /^\/api\/uploads\/([a-f0-9-]+)(\/status)?$/.exec(p);
  if (match && (m === 'PUT' || m === 'POST')) {
    const id = match[1],
      row = await get(
        env,
        'SELECT location,size,finished FROM uploads WHERE id=? AND email=?',
        id,
        email,
      );
    if (!row) fail(410, '上传会话不存在');
    if (row.finished) return json({ offset: row.size, done: true, file: JSON.parse(row.finished) });
    const loc = validateLocation(await unseal(env, row.location));
    const h = new Headers({ Authorization: 'Bearer ' + t });
    let body,
      length = 0;
    if (match[2] && m === 'POST') {
      h.set('Content-Range', 'bytes */' + row.size);
      h.set('Content-Length', '0');
    } else if (!match[2] && m === 'PUT') {
      let cr = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(req.headers.get('Content-Range') || '');
      if (!cr) fail(400, 'Content-Range 无效');
      const [start, end, total] = cr.slice(1).map(Number);
      length = end - start + 1;
      if (
        ![start, end, total].every(Number.isSafeInteger) ||
        total !== row.size ||
        start < 0 ||
        end >= total ||
        length <= 0 ||
        length > CHUNK ||
        Number(req.headers.get('Content-Length')) !== length ||
        (end + 1 < total && length % 262144 !== 0)
      )
        fail(400, '分片范围无效');
      h.set('Content-Range', cr[0]);
      h.set('Content-Length', String(length));
      body = req.body;
    } else fail(405, '请求方法无效');
    const r = await putStream(loc, h, body, length);
    return json(await uploadResult(env, email, id, row, r));
  }
  fail(404, '接口不存在');
}
const xml = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
function davParts(url) {
  let pathname = url.pathname;
  if (pathname !== '/dav' && !pathname.startsWith('/dav/')) fail(400, '无效 WebDAV 地址');
  let parts = pathname
    .slice(4)
    .split('/')
    .filter(Boolean)
    .map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        fail(400, '无效路径编码');
      }
    });
  if (
    parts.length > 12 ||
    parts.some((x) => x === '.' || x === '..' || x.includes('/') || x.includes('\0'))
  )
    fail(400, '无效 WebDAV 路径');
  return parts;
}
function davHref(parts, folder) {
  return '/dav/' + parts.map(encodeURIComponent).join('/') + (folder && parts.length ? '/' : '');
}
async function child(t, parent, name) {
  const x = await list(t, parent.id, 'name = ' + quote(name));
  if (x.files.length > 1 || x.nextPageToken) fail(409, '同名文件冲突，请使用网页处理');
  return x.files[0] || null;
}
async function resolve(t, parts) {
  let item = { id: 'root', name: '', mimeType: FOLDER };
  for (const p of parts) {
    if (item.mimeType !== FOLDER) return null;
    item = await child(t, item, p);
    if (!item) return null;
  }
  return item;
}
function propResponse(m, parts) {
  const isFolder = m.mimeType === FOLDER;
  return (
    '<D:response><D:href>' +
    xml(davHref(parts, isFolder)) +
    '</D:href><D:propstat><D:prop><D:displayname>' +
    xml(m.name) +
    '</D:displayname><D:resourcetype>' +
    (isFolder ? '<D:collection/>' : '') +
    '</D:resourcetype>' +
    (isFolder
      ? ''
      : '<D:getcontentlength>' +
        xml(m.size || '0') +
        '</D:getcontentlength><D:getcontenttype>' +
        xml(m.mimeType) +
        '</D:getcontenttype>') +
    (m.modifiedTime
      ? '<D:getlastmodified>' + new Date(m.modifiedTime).toUTCString() + '</D:getlastmodified>'
      : '') +
    '<D:getetag>' +
    xml('"' + m.id + '-' + (m.modifiedTime || '') + '"') +
    '</D:getetag></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>'
  );
}
const DAV_ALLOW = 'OPTIONS, GET, HEAD, PROPFIND, MKCOL, PUT, DELETE, MOVE, COPY';
async function dav(req, env, u) {
  if (req.method === 'OPTIONS')
    return empty(200, {
      DAV: '1',
      Allow: DAV_ALLOW + ', POST',
      'MS-Author-Via': 'DAV',
      'Tus-Version': '1.0.0',
      'Tus-Extension': 'creation',
      'Tus-Resumable': '1.0.0',
    });
  const email = await davAuth(req, env);
  if (!email) return empty(401, { 'WWW-Authenticate': 'Basic realm="Private Drive", charset="UTF-8"' });
  const t = await token(env, email),
    parts = davParts(u),
    m = req.method;
  let item = await resolve(t, parts);
  if (m === 'PROPFIND') {
    if (!item) fail(404, 'File not found');
    let depth = req.headers.get('Depth') || 'infinity';
    if (depth !== '0' && depth !== '1') fail(403, 'Depth infinity not supported');
    let rows = [propResponse(item, parts)];
    if (depth === '1' && item.mimeType === FOLDER) {
      for (const f of await all(t, item.id)) rows.push(propResponse(f, [...parts, f.name]));
    }
    return new Response(
      '<?xml version="1.0" encoding="UTF-8"?><D:multistatus xmlns:D="DAV:">' +
        rows.join('') +
        '</D:multistatus>',
      { status: 207, headers: headers({ 'Content-Type': 'application/xml; charset=utf-8', DAV: '1' }) },
    );
  }
  if (m === 'GET' || m === 'HEAD') {
    if (!item) fail(404, 'File not found');
    if (item.mimeType === FOLDER) fail(405, 'Use PROPFIND for collections');
    return download(req, t, item, m === 'HEAD');
  }
  if (!parts.length) fail(403, 'Cannot modify root');
  const parent = await resolve(t, parts.slice(0, -1)),
    name = nameCheck(parts.at(-1));
  if (!parent || parent.mimeType !== FOLDER) fail(409, 'Parent collection not found');
  if (m === 'MKCOL') {
    if (item) fail(405, 'Resource already exists');
    if (Number(req.headers.get('Content-Length') || 0) > 0) fail(415, 'MKCOL body not supported');
    await makeFolder(t, parent.id, name);
    return empty(201);
  }
  if (m === 'DELETE') {
    if (!item) fail(404, 'File not found');
    await update(t, item.id, { trashed: true });
    return empty();
  }
  if (m === 'PUT') {
    let len = req.headers.get('Content-Length');
    if (len === null) fail(411, 'Content-Length required');
    const size = safeSize(Number(len));
    if (size > MAX_DAV)
      fail(413, '单次 PUT 超过了 95 MiB。请使用本项目的 Windows 挂载程序或网页分块上传。');
    if (item && (item.mimeType === FOLDER || item.mimeType.startsWith('application/vnd.google-apps.')))
      fail(409, 'Cannot overwrite this type');
    let mime = checkMime(req.headers.get('Content-Type')?.split(';')[0]);
    if (size === 0) await zeroUpload(t, parent.id, name, mime, item?.id);
    else {
      const loc = await openUpload(t, parent.id, name, mime, size, item?.id);
      const r = await putStream(
        loc,
        {
          Authorization: 'Bearer ' + t,
          'Content-Type': mime,
          'Content-Range': 'bytes 0-' + (size - 1) + '/' + size,
        },
        req.body,
        size,
      );
      if (r.status === 308) fail(502, 'Upload incomplete');
      await checked(r);
    }
    return empty(item ? 204 : 201);
  }
  if (m === 'MOVE' || m === 'COPY') {
    if (!item) fail(404, 'File not found');
    const dest = req.headers.get('Destination');
    if (!dest) fail(400, 'Destination required');
    const d = new URL(dest, HOST);
    if (d.origin !== HOST) fail(403, 'Cross-origin destination forbidden');
    const dp = davParts(d);
    if (!dp.length) fail(403, 'Cannot overwrite root');
    if (m === 'MOVE' && dp.length >= parts.length && parts.every((v, i) => dp[i] === v))
      fail(403, 'Cannot move into itself');
    const targetParent = await resolve(t, dp.slice(0, -1));
    if (!targetParent || targetParent.mimeType !== FOLDER) fail(409, 'Destination parent missing');
    const targetName = nameCheck(dp.at(-1)),
      target = await child(t, targetParent, targetName);
    if (target?.id === item.id) fail(403, 'Source equals destination');
    if (target) fail(412, 'Destination exists; remove it first');
    if (m === 'COPY') {
      if (item.mimeType === FOLDER) fail(501, 'Recursive collection COPY not supported');
      await gj(t, '/files/' + idCheck(item.id) + '/copy', { fields: FIELDS }, 'POST', {
        name: targetName,
        parents: [targetParent.id],
      });
    } else {
      let params = {};
      if (parent.id !== targetParent.id) {
        params.addParents = targetParent.id;
        params.removeParents = (item.parents || []).join(',');
      }
      await update(t, item.id, { name: targetName }, params);
    }
    return empty(201);
  }
  return empty(405, { Allow: DAV_ALLOW });
}
// tus 1.0 只使用 WebDAV 应用密码。Google 会话地址保存在现有的加密存储中。
const TUS_VERSION = '1.0.0';
const TUS_PREFIX = '/tus/';
const tusHeaders = { 'Tus-Resumable': TUS_VERSION };
function tusMetadata(value) {
  const result = new Map();
  for (const pair of (value || '').split(',')) {
    const [key, encoded] = pair.trim().split(' ');
    if (!key || result.has(key)) fail(400, '上传元数据重复或缺少名称');
    try {
      const bytes = Uint8Array.from(atob(encoded || ''), (c) => c.charCodeAt(0));
      result.set(key, new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      fail(400, '文件名或文件类型不是有效的 UTF-8 数据');
    }
  }
  return result;
}
async function tus(req, env, u, sessionId) {
  const method = req.method;
  if (method === 'OPTIONS')
    return empty(204, {
      ...tusHeaders,
      'Tus-Version': TUS_VERSION,
      'Tus-Extension': 'creation',
      Allow: 'OPTIONS, HEAD, PATCH',
    });
  if (req.headers.get('Tus-Resumable') !== TUS_VERSION)
    return empty(412, { ...tusHeaders, 'Tus-Version': TUS_VERSION });
  if (req.headers.has('Origin')) guardOrigin(req);
  const email = await davAuth(req, env);
  if (!email)
    return empty(401, {
      ...tusHeaders,
      'WWW-Authenticate': 'Basic realm="Private Drive", charset="UTF-8"',
    });
  const t = await token(env, email);
  if (!sessionId) {
    if (method !== 'POST') fail(405, '请使用 POST 初始化上传');
    const raw = req.headers.get('Upload-Length');
    if (!/^[0-9]+$/.test(raw || '')) fail(400, '缺少有效的文件长度');
    const size = safeSize(Number(raw));
    if (Number(req.headers.get('Content-Length') || 0) !== 0 || req.headers.has('Transfer-Encoding'))
      fail(400, '请在创建会话后通过 PATCH 提交文件内容');
    const metadata = tusMetadata(req.headers.get('Upload-Metadata'));
    const name = nameCheck(metadata.get('filename'));
    if (name.includes('/') || name.includes('\\') || name === '.' || name === '..')
      fail(400, '文件名不能包含路径');
    const mime = checkMime(metadata.get('filetype'));
    const parts = davParts(u);
    if (parts.length >= 12) fail(400, '目标文件的目录层数超出 WebDAV 限制');
    const parent = await resolve(t, parts);
    if (!parent || parent.mimeType !== FOLDER) fail(409, '找不到目标文件夹');
    const item = await child(t, parent, name);
    if (item?.mimeType?.startsWith('application/vnd.google-apps.'))
      fail(409, '不能覆盖文件夹或 Google 在线文档');
    const id = 'tus-' + crypto.randomUUID(); // 单独标记，避免网页会话与 WebDAV 会话混用
    const loc = size ? await openUpload(t, parent.id, name, mime, size, item?.id) : '';
    const finished = size ? null : JSON.stringify(await zeroUpload(t, parent.id, name, mime, item?.id));
    await run(
      env,
      'INSERT INTO uploads(id,email,location,size,created,finished) VALUES(?,?,?,?,?,?)',
      id,
      email,
      await seal(env, loc),
      size,
      Date.now(),
      finished,
    );
    return empty(201, { ...tusHeaders, Location: HOST + TUS_PREFIX + id, 'Upload-Offset': '0' });
  }
  if (method !== 'HEAD' && method !== 'PATCH')
    return empty(405, { ...tusHeaders, Allow: 'HEAD, PATCH, OPTIONS' });
  const row = await get(
    env,
    'SELECT location,size,finished FROM uploads WHERE id=? AND email=?',
    sessionId,
    email,
  );
  if (!row) return empty(404, tusHeaders);
  const h = { ...tusHeaders, 'Upload-Length': String(row.size) };
  if (row.finished)
    return empty(method === 'HEAD' ? 200 : 409, { ...h, 'Upload-Offset': String(row.size) });
  const loc = validateLocation(await unseal(env, row.location));
  const auth = { Authorization: 'Bearer ' + t };
  // 以 Google 确认的字节数为准，网络中断后不会跳过未收到的部分。
  const query = await putStream(
    loc,
    { ...auth, 'Content-Range': 'bytes */' + row.size, 'Content-Length': '0' },
    null,
    0,
  );
  const status = await uploadResult(env, email, sessionId, row, query);
  const offset = status.offset;
  h['Upload-Offset'] = String(offset);
  if (method === 'HEAD') return empty(200, h);
  if (status.done || req.headers.get('Upload-Offset') !== String(offset)) return empty(409, h);
  if (req.headers.get('Content-Type') !== 'application/offset+octet-stream') return empty(415, h);
  const length = Number(req.headers.get('Content-Length'));
  if (!Number.isSafeInteger(length) || length <= 0 || length > CHUNK || offset + length > row.size)
    return empty(413, h);
  if (offset + length < row.size && length % 262144 !== 0)
    fail(400, '非末块的大小必须是 256 KiB 的整数倍');
  const range = 'bytes ' + offset + '-' + (offset + length - 1) + '/' + row.size;
  const r = await putStream(
    loc,
    { ...auth, 'Content-Range': range, 'Content-Length': String(length) },
    req.body,
    length,
  );
  const result = await uploadResult(env, email, sessionId, row, r);
  if (result.offset !== offset + length || (result.offset === row.size && !result.done))
    fail(502, 'Google 未确认完整分块，请查询进度后重试');
  return empty(204, { ...h, 'Upload-Offset': String(result.offset) });
}

export default {
  async fetch(req, env) {
    try {
      const u = new URL(req.url);
      if (u.origin !== HOST) fail(421, 'Please access the configured private domain');
      if (u.pathname === '/' && req.method === 'GET')
        return new Response(PAGE, {
          headers: headers({
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy':
              "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
          }),
        });
      if (u.pathname === '/health') return json({ status: 'ok', configured: ready(env) });
      if (u.pathname === '/oauth/login' && req.method === 'GET') return await login(req, env);
      if (u.pathname === '/oauth/callback' && req.method === 'GET') return await callback(req, env, u);
      if (/^\/tus\/tus-[0-9a-f-]{36}$/.test(u.pathname))
        return await tus(req, env, u, u.pathname.slice(TUS_PREFIX.length));
      if (u.pathname === '/dav' || u.pathname.startsWith('/dav/')) {
        if (req.method === 'POST' && req.headers.has('Tus-Resumable'))
          return await tus(req, env, u, null);
        return await dav(req, env, u);
      }
      if (u.pathname === '/api/me') {
        const email = await session(req, env);
        return json({ configured: ready(env), authenticated: !!email, email });
      }
      if (u.pathname.startsWith('/api/')) {
        const email = await session(req, env);
        if (!email) fail(401, '请登录');
        return await api(req, env, u, email);
      }
      return empty(404);
    } catch (e) {
      let status = e instanceof HttpError ? e.status : 500;
      return json(
        { error: status === 500 ? '服务器请求失败' : e.message },
        status,
        req.headers.has('Tus-Resumable') ? tusHeaders : {},
      );
    }
  },
};
export {
  rangeOffset,
  davParts,
  davHref,
  quote,
  nameCheck,
  idCheck,
  validateLocation,
  safeSize,
  xml,
  checkMime,
};

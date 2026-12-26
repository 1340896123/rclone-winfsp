import { strict as a } from 'node:assert';
import worker from './worker.mjs';
const base = 'https://drive.example.com';
const email = 'local@example.invalid';
const app = 'test-only';
const version = { 'Tus-Resumable': '1.0.0', Authorization: 'Basic ' + btoa(email + ':' + app) };
const saved = new Map();
const key = crypto.getRandomValues(new Uint8Array(32));
const secret = Buffer.from(key).toString('base64url');
const iv = crypto.getRandomValues(new Uint8Array(12));
const k = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
const sample =
  Buffer.from(iv).toString('base64url') +
  '.' +
  Buffer.from(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, Buffer.from('"test-token"')),
  ).toString('base64url');
const env = {
  APP_KEY: secret,
  GOOGLE_CLIENT_ID: 'test',
  GOOGLE_CLIENT_SECRET: 'test',
  ALLOWED_EMAILS: email,
  DB: {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            first() {
              if (sql.includes('app_passwords')) return { email };
              if (sql.includes('FROM accounts')) return { access: sample, expiry: Date.now() + 7200000 };
              if (sql.includes('FROM uploads')) return saved.get(args[0]);
              throw Error(sql);
            },
            run() {
              if (sql.startsWith('INSERT INTO uploads'))
                saved.set(args[0], { location: args[2], size: args[3], finished: args[5] });
              else if (sql.startsWith('UPDATE uploads')) saved.get(args[1]).finished = args[0];
              else throw Error(sql);
            },
          };
        },
      };
    },
  },
};
globalThis.FixedLengthStream = class extends TransformStream {
  constructor() {
    super();
  }
};
let received = 0;
const total = 262144 + 39;
const filename = '中文 空格+测试.zip';
globalThis.fetch = async (url, init) => {
  const u = new URL(url);
  a.equal(u.hostname, 'www.googleapis.com');
  if (u.pathname === '/drive/v3/files') return Response.json({ files: [] });
  if (init.method === 'POST') {
    a.equal(JSON.parse(init.body).name, filename);
    return new Response('', {
      headers: { Location: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=test' },
    });
  }
  const headers = new Headers(init.headers);
  const count = Number(headers.get('Content-Length'));
  if (count) {
    const b = await new Response(init.body).arrayBuffer();
    a.equal(b.byteLength, count);
    a.equal(
      headers.get('Content-Range'),
      'bytes ' + received + '-' + (received + count - 1) + '/' + total,
    );
    received += count;
  } else a.equal(headers.get('Content-Range'), 'bytes */' + total);
  if (received === total) return Response.json({ name: filename, size: String(total) });
  return new Response('', {
    status: 308,
    headers: received ? { Range: 'bytes=0-' + (received - 1) } : {},
  });
};
const call = (path, method, h = {}, body) =>
  worker.fetch(new Request(new URL(path, base), { method, headers: { ...version, ...h }, body }), env);
const create = {
  'Upload-Length': String(total),
  'Upload-Metadata':
    'filename ' + Buffer.from(filename).toString('base64') + ',filetype YXBwbGljYXRpb24vemlw',
};
a.equal((await call('/dav/', 'POST', { ...create, Authorization: '' })).status, 401);
a.equal((await call('/dav/', 'POST', { ...create, 'Tus-Resumable': '2' })).status, 412);
a.equal(
  (await call('/dav/', 'POST', { ...create, 'Upload-Metadata': 'filename Li4vYQ==' })).status,
  400,
);
a.equal((await call('/dav/', 'POST', { ...create, Origin: 'https://example.org' })).status, 403);
const made = await call('/dav/', 'POST', create);
a.equal(made.status, 201, await made.text());
const url = made.headers.get('Location');
a.ok(url.startsWith(base + '/tus/tus-'));
const status = async () => Number((await call(url, 'HEAD')).headers.get('Upload-Offset'));
const patch = (at, size) =>
  call(
    url,
    'PATCH',
    {
      'Content-Type': 'application/offset+octet-stream',
      'Content-Length': String(size),
      'Upload-Offset': String(at),
    },
    new Uint8Array(size),
  );
a.equal(await status(), 0);
a.equal((await patch(0, 100)).status, 400);
a.equal((await patch(0, 262144)).status, 204);
a.equal(await status(), 262144);
a.equal((await patch(0, 262144)).status, 409);
a.equal((await patch(262144, 39)).status, 204);
a.equal(await status(), total);
a.equal((await patch(262144, 39)).status, 409);
a.equal(received, total);
console.log(
  'Passed auth, metadata, path, origin, version, offsets, alignment, final bytes, replay and completion checks',
);

export const PAGE = String.raw`<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>私人云盘</title>
    <style>
      :root {
        font-family: Inter, 'Segoe UI', 'Microsoft YaHei', sans-serif;
        color: #182637;
        background: #f5f7fb;
        font-size: 14px;
      }
      * {
        box-sizing: border-box;
      }
      body {
        margin: 0;
      }
      button,
      input {
        font: inherit;
      }
      button {
        cursor: pointer;
        border: 1px solid #d9e1ed;
        border-radius: 8px;
        padding: 9px 13px;
        background: white;
        color: #28374d;
      }
      button:hover {
        background: #edf3fe;
      }
      button:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
      button.primary {
        background: #215de9;
        color: white;
        border-color: #215de9;
      }
      button.danger {
        color: #bd3030;
      }
      a {
        color: #205cdd;
        text-decoration: none;
      }
      .layout {
        display: grid;
        grid-template-columns: 230px 1fr;
        min-height: 100vh;
      }
      .nav {
        background: #fff;
        border-right: 1px solid #e0e6ee;
        padding: 25px 18px;
        display: flex;
        flex-direction: column;
        gap: 20px;
      }
      .brand {
        font-weight: 750;
        font-size: 21px;
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .logo {
        display: inline-grid;
        place-items: center;
        background: #215de9;
        color: white;
        border-radius: 11px;
        width: 36px;
        height: 36px;
        font-size: 20px;
      }
      .subtitle {
        color: #718095;
        font-size: 12px;
      }
      .nav button {
        text-align: left;
      }
      .nav button.active {
        background: #eaf0ff;
        color: #1e55d0;
        border-color: #eaf0ff;
        font-weight: 700;
      }
      .nav-bottom {
        margin-top: auto;
        overflow-wrap: anywhere;
      }
      .main {
        padding: 30px;
        min-width: 0;
      }
      .toolbar {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
      }
      .actions {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }
      .card {
        background: white;
        border: 1px solid #e0e6ee;
        border-radius: 12px;
        padding: 18px;
        margin-top: 20px;
      }
      .bar {
        width: 100%;
        height: 7px;
        background: #e8edf5;
        border-radius: 7px;
        overflow: hidden;
      }
      .fill {
        background: #2d65ee;
        height: 100%;
        width: 0;
      }
      .line {
        display: flex;
        justify-content: space-between;
        gap: 10px;
      }
      .crumb {
        display: flex;
        gap: 6px;
        align-items: center;
        flex-wrap: wrap;
        margin: 20px 0;
      }
      .crumb button {
        background: none;
        border: 0;
        padding: 4px 6px;
        color: #2260da;
      }
      .search {
        min-width: 120px;
        width: 240px;
        border: 1px solid #d9e1ed;
        border-radius: 8px;
        padding: 10px 12px;
      }
      .tableWrap {
        overflow: auto;
      }
      .files {
        width: 100%;
        border-collapse: collapse;
        text-align: left;
        min-width: 600px;
      }
      .files th,
      .files td {
        padding: 14px 12px;
        border-bottom: 1px solid #edf0f5;
        white-space: nowrap;
      }
      .files th {
        font-size: 12px;
        color: #778398;
        font-weight: 600;
      }
      .files td:first-child {
        max-width: 340px;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .fileName {
        border: 0;
        padding: 0;
        background: none;
        text-align: left;
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .fileIcon {
        margin-right: 10px;
        color: #4669b6;
        font-size: 17px;
      }
      .muted {
        color: #718095;
      }
      .small {
        font-size: 12px;
      }
      .notice {
        padding: 12px;
        background: #fff5e6;
        border-radius: 8px;
        color: #8a5617;
        overflow-wrap: anywhere;
      }
      .center {
        text-align: center;
        margin: 55px 0;
        color: #718095;
      }
      .signin {
        max-width: 440px;
        margin: 15vh auto;
        padding: 34px;
        background: #fff;
        border: 1px solid #e0e6ee;
        border-radius: 15px;
      }
      .signin h1 {
        font-size: 26px;
      }
      .signin a {
        display: block;
        padding: 13px;
        text-align: center;
        color: white;
        background: #215de9;
        border-radius: 8px;
        margin-top: 20px;
      }
      .uploadRow {
        padding: 10px 0;
        border-bottom: 1px solid #edf0f5;
        display: grid;
        gap: 7px;
      }
      .uploadRow:last-child {
        border: 0;
      }
      .modal {
        position: fixed;
        inset: 0;
        background: #18263780;
        display: grid;
        place-items: center;
        padding: 16px;
        z-index: 10;
      }
      .modalBox {
        width: min(540px, 100%);
        max-height: 90vh;
        overflow: auto;
        background: white;
        padding: 24px;
        border-radius: 12px;
      }
      .modalBox input {
        width: 100%;
        padding: 10px;
        border: 1px solid #d9e1ed;
        border-radius: 8px;
        margin: 8px 0;
      }
      .modalBox h2 {
        margin-top: 0;
      }
      .modalBox pre {
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        padding: 10px;
        background: #f5f7fb;
        border-radius: 8px;
      }
      .hidden {
        display: none !important;
      }
      h1 {
        margin: 0 0 6px;
        font-size: 27px;
      }
      h2 {
        font-size: 18px;
      }
      .dropActive {
        outline: 3px dashed #3572ed;
      }
      #toast {
        position: fixed;
        bottom: 22px;
        right: 22px;
        max-width: calc(100% - 44px);
        background: #253548;
        color: white;
        padding: 12px 18px;
        border-radius: 9px;
        z-index: 20;
        box-shadow: 0 5px 20px #0002;
        overflow-wrap: anywhere;
      }
      @media (max-width: 700px) {
        .layout {
          grid-template-columns: 1fr;
        }
        .nav {
          border-right: 0;
          border-bottom: 1px solid #e0e6ee;
          padding: 14px;
          display: flex;
          flex-direction: row;
          align-items: center;
          flex-wrap: wrap;
          gap: 9px;
        }
        .nav-bottom {
          margin-left: auto;
        }
        .main {
          padding: 18px;
        }
        .nav .subtitle {
          display: none;
        }
        .card {
          padding: 12px;
        }
        .search {
          width: 100%;
        }
        .toolbar {
          align-items: stretch;
        }
        .signin {
          margin: 50px 16px;
        }
      }
    </style>
  </head>
  <body>
    <div id="signin" class="signin">
      <div class="brand">
        <span class="logo">D</span>
        私人云盘
      </div>
      <h1>访问你的文件</h1>
      <p class="muted">通过 Google 账号安全连接你的 Google Drive。</p>
      <div id="loginNotice" class="muted">正在检查服务状态…</div>
      <a href="/oauth/login" id="loginBtn" class="hidden">使用 Google 登录</a>
    </div>
    <div id="app" class="layout hidden">
      <aside class="nav">
        <div class="brand">
          <span class="logo">D</span>
          <div>
            私人云盘
            <div class="subtitle">Google Drive</div>
          </div>
        </div>
        <button id="filesNav" class="active">文件管理</button>
        <button id="transferNav">上传任务</button>
        <button id="clientsNav">WebDAV / Rclone</button>
        <div class="nav-bottom">
          <div class="small muted" id="quotaLabel">正在获取存储空间…</div>
          <div class="bar" style="margin: 8px 0"><div id="quotaBar" class="fill"></div></div>
          <div class="small muted" id="email"></div>
          <button id="logout" style="margin-top: 10px">退出登录</button>
        </div>
      </aside>
      <main class="main" id="main">
        <div class="toolbar">
          <div>
            <h1 id="heading">我的云盘</h1>
            <div class="muted" id="subtitle">浏览和管理你的文件</div>
          </div>
          <div class="actions">
            <button id="newFolder">新建文件夹</button>
            <button id="chooseFiles" class="primary">上传文件</button>
            <input type="file" multiple id="fileInput" class="hidden" />
          </div>
        </div>
        <section id="filesView">
          <div class="crumb" id="crumb"></div>
          <div class="toolbar">
            <input class="search" type="search" id="search" placeholder="搜索当前目录" />
            <button id="refresh">刷新</button>
          </div>
          <div class="card tableWrap" id="dropZone">
            <table class="files">
              <thead>
                <tr>
                  <th>名称</th>
                  <th>大小</th>
                  <th>修改时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody id="rows"></tbody>
            </table>
            <div class="center" id="empty">正在加载…</div>
            <button id="more" class="hidden">加载更多</button>
          </div>
        </section>
        <section id="transfersView" class="hidden">
          <div class="card">
            <h2>上传任务</h2>
            <p class="muted small">
              每次上传 32 MiB，网络中断后自动重试。关闭页面后重新选择相同文件可继续上传。
            </p>
            <div id="transfers"><p class="muted">暂无上传任务</p></div>
          </div>
        </section>
        <section id="clientsView" class="hidden">
          <div class="card">
            <h2>WebDAV 与 Rclone</h2>
            <p>
              服务器地址：
              <strong>https://drive.example.com/dav/</strong>
            </p>
            <p class="muted">使用登录邮箱和独立应用密码访问，无需向客户端提供 Google 密码。</p>
            <button id="createPassword" class="primary">创建应用密码</button>
            <div id="passwords"></div>
            <h3>Rclone</h3>
            <pre>
rclone config
# Storage: webdav
# URL: https://drive.example.com/dav/
# Vendor: other
# User: 当前登录邮箱
# Pass: 刚生成的应用密码</pre>
            <p class="muted small">
              普通 WebDAV 单次上传限制为 95 MiB。使用本项目的 Windows 客户端或网页上传时，超过 32 MiB
              的文件会自动分块，Google Drive 中只保留一个完整文件。
            </p>
          </div>
        </section>
      </main>
    </div>
    <div id="modal" class="modal hidden"><div class="modalBox" id="modalBody"></div></div>
    <div id="toast" class="hidden"></div>
    <script>
      const $ = (id) => document.getElementById(id);
      const show = (id, b = true) => $(id).classList.toggle('hidden', !b);
      const make = (tag, text, cls) => {
        const e = document.createElement(tag);
        if (text !== undefined) e.textContent = text;
        if (cls) e.className = cls;
        return e;
      };
      const FOLDER = 'application/vnd.google-apps.folder',
        CHUNK = 32 * 1024 * 1024;
      let session = null,
        trail = [{ id: 'root', name: '我的云盘' }],
        pageToken = null,
        currentView = 'files',
        listing = 0,
        timer;
      const current = () => trail[trail.length - 1].id;
      const size = (n) => {
        if (n === undefined || n === null) return '—';
        n = Number(n);
        for (let u of ['B', 'KiB', 'MiB', 'GiB', 'TiB']) {
          if (n < 1024 || u === 'TiB') return n.toFixed(u === 'B' ? 0 : 1) + ' ' + u;
          n /= 1024;
        }
      };
      function toast(text) {
        $('toast').textContent = text;
        show('toast');
        clearTimeout(timer);
        timer = setTimeout(() => show('toast', false), 5000);
      }
      async function api(path, method = 'GET', payload) {
        let opt = { method };
        if (payload !== undefined) {
          opt.headers = { 'Content-Type': 'application/json' };
          opt.body = JSON.stringify(payload);
        }
        let r = await fetch('/api/' + path, opt);
        if (r.status === 204) return null;
        let data = await r.json();
        if (!r.ok) {
          let e = new Error(data.error || '请求失败 ' + r.status);
          e.status = r.status;
          throw e;
        }
        return data;
      }
      function action(fn) {
        return async (...args) => {
          try {
            await fn(...args);
          } catch (e) {
            toast(e.message);
          }
        };
      }
      function view(v) {
        currentView = v;
        for (let x of ['files', 'transfers', 'clients']) {
          show(x + 'View', x === v);
        }
        $('filesNav').classList.toggle('active', v === 'files');
        $('transferNav').classList.toggle('active', v === 'transfers');
        $('clientsNav').classList.toggle('active', v === 'clients');
        $('heading').textContent = { files: '我的云盘', transfers: '传输任务', clients: '客户端连接' }[v];
        $('subtitle').textContent = {
          files: '浏览和管理你的文件',
          transfers: '跟踪上传和续传进度',
          clients: '管理应用密码与访问方式',
        }[v];
      }
      function breadcrumbs() {
        let c = $('crumb');
        c.replaceChildren();
        trail.forEach((x, i) => {
          if (i) c.append(make('span', '/', 'muted'));
          let b = make('button', x.name);
          b.onclick = () => {
            trail = trail.slice(0, i + 1);
            $('search').value = '';
            refresh();
          };
          c.append(b);
        });
      }
      function button(label, fn, cls) {
        let b = make('button', label, cls);
        b.onclick = action(fn);
        return b;
      }
      function fileRow(f) {
        let tr = make('tr'),
          name = make('td'),
          isFolder = f.mimeType === FOLDER;
        name.append(make('span', isFolder ? '▰' : '▤', 'fileIcon'));
        let title = make('button', f.name, 'fileName');
        title.title = f.name;
        title.onclick = isFolder
          ? () => {
              trail.push({ id: f.id, name: f.name });
              $('search').value = '';
              refresh();
            }
          : () => location.assign('/api/download?id=' + encodeURIComponent(f.id));
        name.append(title);
        tr.append(
          name,
          make('td', size(f.size)),
          make('td', f.modifiedTime ? new Date(f.modifiedTime).toLocaleString() : '—'),
        );
        let ops = make('td');
        if (!isFolder)
          ops.append(button('下载', () => location.assign('/api/download?id=' + encodeURIComponent(f.id))));
        ops.append(
          button('重命名', async () => {
            let n = prompt('新文件名', f.name);
            if (n && n !== f.name) {
              await api('rename', 'POST', { id: f.id, name: n });
              await refresh();
            }
          }),
          button('移动', async () => {
            let path = prompt('输入目标文件夹 ID（root 表示云盘根目录）', 'root');
            if (path) {
              await api('move', 'POST', { id: f.id, parent: path });
              await refresh();
            }
          }),
          button(
            '移入回收站',
            async () => {
              if (confirm('将 ' + f.name + ' 移入回收站？')) {
                await api('trash', 'POST', { id: f.id });
                await refresh();
              }
            },
            'danger',
          ),
        );
        tr.append(ops);
        return tr;
      }
      async function refresh(append = false) {
        const number = ++listing;
        if (!append) {
          $('rows').replaceChildren();
          $('empty').textContent = '正在加载…';
          show('empty');
          pageToken = null;
        }
        breadcrumbs();
        try {
          let qs = new URLSearchParams({ parent: current(), q: $('search').value });
          if (pageToken && append) qs.set('pageToken', pageToken);
          const data = await api('files?' + qs);
          if (number !== listing) return;
          for (let f of data.files) $('rows').append(fileRow(f));
          pageToken = data.nextPageToken;
          show('more', !!pageToken);
          show('empty', !$('rows').children.length);
          $('empty').textContent = '此文件夹为空，可将文件拖入此处上传';
        } catch (e) {
          if (number !== listing) return;
          $('empty').textContent = e.message;
          show('empty');
          toast(e.message);
        }
      }
      async function quota() {
        try {
          let q = (await api('quota')).storageQuota || {};
          $('quotaLabel').textContent = size(q.usage || 0) + (q.limit ? ' / ' + size(q.limit) : ' 已使用');
          $('quotaBar').style.width = q.limit
            ? Math.min(100, (100 * Number(q.usage)) / Number(q.limit)) + '%'
            : '0';
        } catch {}
      }
      function modal(title, content) {
        $('modalBody').replaceChildren(
          make('h2', title),
          content,
          button('关闭', () => show('modal', false)),
        );
        show('modal');
      }
      async function loadPasswords() {
        let items = await api('password');
        let el = $('passwords');
        el.replaceChildren();
        for (let p of items) {
          let row = make('div', undefined, 'line');
          row.style.marginTop = '12px';
          row.append(
            make('span', p.label + ' · ' + new Date(p.created).toLocaleDateString()),
            button(
              '撤销',
              async () => {
                if (confirm('撤销应用密码？')) {
                  await api('password?id=' + encodeURIComponent(p.id), 'DELETE');
                  await loadPasswords();
                }
              },
              'danger',
            ),
          );
          el.append(row);
        }
      }
      function savedKey(file, parent) {
        return (
          'drive-upload:' +
          session.email +
          ':' +
          parent +
          ':' +
          file.name +
          ':' +
          file.size +
          ':' +
          file.lastModified
        );
      }
      function savedGet(key) {
        try {
          return localStorage.getItem(key);
        } catch {
          return null;
        }
      }
      function savedSet(key, v) {
        try {
          if (v) localStorage.setItem(key, v);
          else localStorage.removeItem(key);
        } catch {}
      }
      const tasks = [];
      let active = false;
      function xhrChunk(path, blob, range, onProgress, task) {
        return new Promise((resolve, reject) => {
          let x = new XMLHttpRequest();
          task.xhr = x;
          x.open('PUT', '/api/' + path);
          x.setRequestHeader('Content-Range', range);
          x.upload.onprogress = (e) => onProgress(e.loaded);
          x.onload = () => {
            try {
              let j = JSON.parse(x.responseText);
              if (x.status >= 200 && x.status < 300) resolve(j);
              else {
                let er = new Error(j.error || 'HTTP ' + x.status);
                er.status = x.status;
                reject(er);
              }
            } catch (e) {
              reject(e);
            }
          };
          x.onerror = () => reject(new Error('网络连接中断'));
          x.onabort = () => reject(new Error('任务已暂停'));
          x.send(blob);
        });
      }
      function renderTasks() {
        let c = $('transfers');
        c.replaceChildren();
        if (!tasks.length) {
          c.append(make('p', '暂无上传任务', 'muted'));
          return;
        }
        for (let task of tasks) {
          let row = make('div', undefined, 'uploadRow'),
            top = make('div', undefined, 'line');
          top.append(make('strong', task.file.name), make('span', task.state, 'muted'));
          let bar = make('div', undefined, 'bar'),
            fill = make('div', undefined, 'fill');
          fill.style.width =
            (task.file.size
              ? Math.min(100, ((task.offset + task.partial) / task.file.size) * 100)
              : task.state === '已完成'
                ? 100
                : 0) + '%';
          bar.append(fill);
          let bottom = make('div', undefined, 'line');
          bottom.append(
            make('span', size(task.offset + task.partial) + ' / ' + size(task.file.size), 'small muted'),
          );
          if (task.state !== '已完成') {
            bottom.append(
              button(task.paused ? '继续' : '暂停', () => {
                task.paused = !task.paused;
                if (task.paused) {
                  task.state = '已暂停';
                  task.xhr?.abort();
                } else {
                  task.state = '等待上传';
                  pump();
                }
                renderTasks();
              }),
            );
            if (task.error) bottom.append(make('span', task.error, 'small'));
          }
          row.append(top, bar, bottom);
          c.append(row);
        }
      }
      const delay = (ms) => new Promise((r) => setTimeout(r, ms));
      async function status(task) {
        let s = await api('uploads/' + task.id + '/status', 'POST');
        task.offset = s.offset;
        task.partial = 0;
        if (s.done) {
          task.state = '已完成';
          savedSet(task.key, null);
          task.done = true;
        }
        renderTasks();
        return s;
      }
      async function upload(task) {
        const f = task.file;
        task.state = '上传中';
        task.error = '';
        renderTasks();
        try {
          if (task.id) {
            try {
              await status(task);
            } catch (e) {
              if (e.status === 410) {
                task.id = null;
                savedSet(task.key, null);
                task.offset = 0;
              } else throw e;
            }
          }
          if (!task.id && !task.done) {
            let s = await api('uploads', 'POST', {
              parent: task.parent,
              name: f.name,
              size: f.size,
              mimeType: f.type,
            });
            task.id = s.id;
            task.offset = s.offset;
            if (s.done) {
              task.done = true;
              task.state = '已完成';
            } else savedSet(task.key, task.id);
          }
          let retries = 0;
          while (!task.done && !task.paused) {
            let start = task.offset,
              end = Math.min(start + CHUNK, f.size);
            try {
              let s = await xhrChunk(
                'uploads/' + task.id,
                f.slice(start, end),
                'bytes ' + start + '-' + (end - 1) + '/' + f.size,
                (n) => {
                  task.partial = n;
                  renderTasks();
                },
                task,
              );
              if (!s.done && s.offset <= start) throw new Error('服务器尚未确认已上传分片');
              task.offset = s.offset;
              task.partial = 0;
              task.done = s.done;
              retries = 0;
              if (s.done) {
                task.state = '已完成';
                savedSet(task.key, null);
              }
              renderTasks();
            } catch (e) {
              task.partial = 0;
              if (task.paused) break;
              if (e.status === 410) {
                savedSet(task.key, null);
                task.id = null;
                throw e;
              }
              if (++retries > 6) throw e;
              task.state = '重试 ' + retries + '/6';
              renderTasks();
              await delay(Math.min(20000, 750 * 2 ** retries));
              await status(task);
              if (!task.done) task.state = '上传中';
            }
          }
          if (task.done) {
            task.state = '已完成';
            savedSet(task.key, null);
            quota();
            if (current() === task.parent) refresh();
          } else if (task.paused) task.state = '已暂停';
        } catch (e) {
          task.state = '上传失败';
          task.error = e.message;
          task.paused = true;
        } finally {
          task.partial = 0;
          task.xhr = null;
          renderTasks();
        }
      }
      async function pump() {
        if (active) return;
        active = true;
        try {
          while (true) {
            let task = tasks.find((t) => !t.done && !t.paused && t.state === '等待上传');
            if (!task) break;
            await upload(task);
          }
        } finally {
          active = false;
        }
      }
      function queue(files) {
        for (let f of files) {
          const parent = current(),
            key = savedKey(f, parent);
          if (tasks.some((t) => t.key === key && !t.done)) continue;
          tasks.push({
            file: f,
            parent,
            key,
            id: savedGet(key),
            offset: 0,
            partial: 0,
            state: '等待上传',
            done: false,
            paused: false,
          });
        }
        view('transfers');
        renderTasks();
        pump();
      }
      $('filesNav').onclick = () => {
        view('files');
        refresh();
      };
      $('transferNav').onclick = () => {
        view('transfers');
        renderTasks();
      };
      $('clientsNav').onclick = action(async () => {
        view('clients');
        await loadPasswords();
      });
      $('refresh').onclick = () => refresh();
      $('more').onclick = () => refresh(true);
      let st;
      $('search').oninput = () => {
        clearTimeout(st);
        st = setTimeout(refresh, 300);
      };
      $('chooseFiles').onclick = () => $('fileInput').click();
      $('fileInput').onchange = () => {
        queue($('fileInput').files);
        $('fileInput').value = '';
      };
      $('newFolder').onclick = action(async () => {
        let n = prompt('文件夹名称');
        if (n) {
          await api('folder', 'POST', { parent: current(), name: n });
          view('files');
          await refresh();
        }
      });
      $('logout').onclick = action(async () => {
        await api('logout', 'POST');
        location.reload();
      });
      $('createPassword').onclick = action(async () => {
        let label = prompt('应用密码备注', 'Rclone');
        if (!label) return;
        let p = await api('password', 'POST', { label });
        let content = make('div');
        content.append(
          make('p', '请立即保存此密码，仅显示一次。'),
          make('pre', p.email + '\n' + p.password),
          button('复制密码', async () => {
            await navigator.clipboard.writeText(p.password);
            toast('已复制');
          }),
        );
        modal('应用密码已生成', content);
        await loadPasswords();
      });
      for (const type of ['dragover', 'dragenter'])
        $('dropZone').addEventListener(type, (e) => {
          e.preventDefault();
          $('dropZone').classList.add('dropActive');
        });
      $('dropZone').addEventListener('dragleave', () => $('dropZone').classList.remove('dropActive'));
      $('dropZone').addEventListener('drop', (e) => {
        e.preventDefault();
        $('dropZone').classList.remove('dropActive');
        queue(e.dataTransfer.files);
      });
      (async () => {
        try {
          session = await api('me');
          if (!session.configured) {
            $('loginNotice').textContent =
              '服务尚未配置 Google OAuth。请在 Cloudflare Worker Secrets 中设置 GOOGLE_CLIENT_ID、GOOGLE_CLIENT_SECRET。';
            $('loginNotice').className = 'notice';
            return;
          }
          if (!session.authenticated) {
            $('loginNotice').textContent = '此服务仅允许已授权账号访问。';
            show('loginBtn');
            return;
          }
          show('signin', false);
          show('app');
          $('email').textContent = session.email;
          refresh();
          quota();
        } catch (e) {
          $('loginNotice').textContent = e.message;
        }
      })();
    </script>
  </body>
</html>
`;

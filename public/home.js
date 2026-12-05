const $ = (id) => document.getElementById(id);
const fmtDate = (s, opts) => (s ? new Date(s).toLocaleString('th-TH', opts) : '–');

async function api(url, opts = {}) {
  const r = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
  if (r.status === 401) { location.href = '/'; throw new Error('unauthorized'); }
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด');
  return data;
}

function tick() {
  const now = new Date();
  $('clock').textContent = now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
  $('today').textContent = now.toLocaleDateString('th-TH', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const h = now.getHours();
  const part = h < 12 ? 'สวัสดีตอนเช้า' : h < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
  $('greeting').textContent = `${part}, ${$('uName').textContent || ''}`;
}

async function loadMe() {
  const me = await api('/api/me');
  $('who').textContent = me.username;
  $('uName').textContent = me.username;
  $('uLast').textContent = fmtDate(me.last_login_at, { dateStyle: 'medium', timeStyle: 'short' });
  $('sSince').textContent = fmtDate(me.created_at, { dateStyle: 'medium' });
  $('sTotal').textContent = me.stats.total;
  $('sDone').textContent = me.stats.done;
  $('bar').style.width = me.stats.total ? `${(me.stats.done / me.stats.total) * 100}%` : '0';
  tick();
}

async function loadTodos() {
  const list = await api('/api/notes');
  const ul = $('todos');
  ul.replaceChildren();
  $('empty').hidden = list.length > 0;
  for (const n of list) {
    const li = document.createElement('li');
    if (n.done) li.className = 'done';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !!n.done;
    cb.setAttribute('aria-label', 'ทำเสร็จแล้ว');
    cb.addEventListener('change', async () => { await api(`/api/notes/${n.id}`, { method: 'PATCH', body: JSON.stringify({ done: cb.checked }) }); refresh(); });
    const span = document.createElement('span');
    span.textContent = n.text;
    const del = document.createElement('button');
    del.textContent = 'ลบ';
    del.addEventListener('click', async () => { await api(`/api/notes/${n.id}`, { method: 'DELETE' }); refresh(); });
    li.append(cb, span, del);
    ul.append(li);
  }
}

const refresh = () => Promise.all([loadMe(), loadTodos()]);

$('addForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('newTodo').value.trim();
  if (!text) return;
  await api('/api/notes', { method: 'POST', body: JSON.stringify({ text }) });
  $('newTodo').value = '';
  refresh();
});

$('pwForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('pwMsg');
  msg.style.color = '';
  try {
    await api('/api/password', { method: 'POST', body: JSON.stringify({ current: $('cur').value, next: $('nw').value }) });
    msg.style.color = 'var(--ok)';
    msg.textContent = 'เปลี่ยน Password แล้ว';
    $('cur').value = $('nw').value = '';
  } catch (err) { msg.textContent = err.message; }
});

$('logout').addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
  location.href = '/';
});

refresh();
setInterval(tick, 10000);

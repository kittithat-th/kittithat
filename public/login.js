let mode = 'login';
const $ = (id) => document.getElementById(id);

function setMode(m) {
  mode = m;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
  const signup = m === 'signup';
  $('confirmWrap').hidden = !signup;
  $('pwHint').hidden = !signup;
  $('password').autocomplete = signup ? 'new-password' : 'current-password';
  $('submit').textContent = signup ? 'สร้างบัญชี' : 'เข้าสู่ระบบ';
  $('msg').textContent = '';
}

document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

fetch('/api/config').then((r) => r.json()).then((c) => {
  if (!c.allowSignup) document.querySelector('#tabs [data-mode=signup]').remove();
});

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = $('username').value.trim();
  const password = $('password').value;
  if (!username || !password) return ($('msg').textContent = 'กรุณากรอก Username และ Password');
  if (mode === 'signup' && password !== $('confirm').value) return ($('msg').textContent = 'Password ทั้งสองช่องไม่ตรงกัน');
  $('submit').disabled = true;
  $('msg').textContent = '';
  try {
    const r = await fetch(mode === 'signup' ? '/api/signup' : '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด');
    location.href = '/home';
  } catch (err) {
    $('msg').textContent = err.message;
    $('submit').disabled = false;
  }
});

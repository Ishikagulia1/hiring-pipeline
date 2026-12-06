// Wraps fetch: sends/receives JSON, redirects to login on 401, throws readable errors.
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }

  if (res.status === 401 && !location.pathname.endsWith('login.html') && path !== '/auth/login') {
    location.href = '/login.html';
    throw new Error('Not logged in');
  }
  if (!res.ok) throw new Error((data && data.error) || 'Something went wrong.');
  return data;
}

// Escape text before putting it into innerHTML (prevents XSS from user-entered data).
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

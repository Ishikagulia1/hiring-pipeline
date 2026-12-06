// Builds the sidebar and checks who is logged in. Call at the top of every protected page.
const NAV = {
  recruiter: [
    { href: '/', label: 'Dashboard' },
    { href: '/jobs.html', label: 'Job openings' },
  ],
  interviewer: [
    { href: '/', label: 'My applications' },
  ],
};

async function initPage({ roles } = {}) {
  const { user } = await api('/auth/me');
  if (roles && !roles.includes(user.role)) {
    location.href = '/';
    return null;
  }

  const links = NAV[user.role]
    .map((n) => `<a href="${n.href}" class="${location.pathname === n.href ? 'active' : ''}">${n.label}</a>`)
    .join('');

  document.getElementById('sidebar').innerHTML = `
    <div class="brand">HirePipe</div>
    <nav>${links}</nav>
    <div class="user">
      <div>${esc(user.name)}<br><span class="muted" style="color:#9aa3bd">${esc(user.role)}</span></div>
      <button class="btn btn-sm" id="logout-btn">Log out</button>
    </div>`;

  document.getElementById('logout-btn').addEventListener('click', async () => {
    await api('/auth/logout', { method: 'POST' });
    location.href = '/login.html';
  });
  return user;
}

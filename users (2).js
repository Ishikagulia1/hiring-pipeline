const listEl = document.getElementById('list');
const dialog = document.getElementById('user-dialog');

async function load() {
  document.getElementById('page-error').textContent = '';
  listEl.innerHTML = '<div class="state">Loading...</div>';
  try {
    const { users } = await api('/users');
    listEl.innerHTML = `
      <table>
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Created</th></tr></thead>
        <tbody>${users.map((u) => `
          <tr><td><strong>${esc(u.name)}</strong></td><td>${esc(u.email)}</td>
              <td><span class="badge ${u.role === 'recruiter' ? 'stage-screening' : 'stage-applied'}">${esc(u.role)}</span></td>
              <td>${fmtDate(u.created_at)}</td></tr>`).join('')}
        </tbody>
      </table>`;
  } catch (err) {
    listEl.innerHTML = '';
    document.getElementById('page-error').textContent = err.message;
  }
}

document.getElementById('new-btn').addEventListener('click', () => {
  document.getElementById('user-form').reset();
  document.getElementById('form-error').textContent = '';
  dialog.showModal();
});
document.getElementById('cancel-btn').addEventListener('click', () => dialog.close());
document.getElementById('user-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/users', {
      method: 'POST',
      body: {
        name: document.getElementById('u-name').value,
        email: document.getElementById('u-email').value,
        password: document.getElementById('u-password').value,
        role: document.getElementById('u-role').value,
      },
    });
    dialog.close();
    toast('Account created', 'success');
    load();
  } catch (err) {
    document.getElementById('form-error').textContent = err.message;
  }
});

initPage({ roles: ['recruiter'] }).then((user) => { if (user) load(); });

let showArchived = false;
let editingId = null; // null = creating a new job

const listEl = document.getElementById('list');
const pageError = document.getElementById('page-error');
const dialog = document.getElementById('job-dialog');

function fmtDate(iso) { return new Date(iso).toLocaleDateString(); }

async function loadJobs() {
  pageError.textContent = '';
  listEl.innerHTML = '<div class="state">Loading...</div>';
  try {
    const { jobs } = await api('/jobs?archived=' + showArchived);
    if (jobs.length === 0) {
      listEl.innerHTML = `<div class="state">${showArchived ? 'No archived openings.' : 'No job openings yet. Create your first one.'}</div>`;
      return;
    }
    listEl.innerHTML = `
      <table>
        <thead><tr><th>Title</th><th>Department</th><th>Status</th><th>Created</th><th>Actions</th></tr></thead>
        <tbody>${jobs.map(rowHtml).join('')}</tbody>
      </table>`;
  } catch (err) {
    listEl.innerHTML = '';
    pageError.textContent = err.message;
  }
}

function rowHtml(j) {
  const badge = j.archived_at
    ? '<span class="badge badge-archived">Archived</span>'
    : `<span class="badge badge-${j.status}">${j.status === 'open' ? 'Open' : 'Closed'}</span>`;
  const archiveBtn = j.archived_at
    ? `<button class="btn btn-sm" data-action="restore" data-id="${j.id}">Restore</button>`
    : `<button class="btn btn-sm btn-danger" data-action="archive" data-id="${j.id}">Archive</button>`;
  const toggleBtn = j.archived_at ? '' : (j.status === 'open'
    ? `<button class="btn btn-sm" data-action="close" data-id="${j.id}">Close</button>`
    : `<button class="btn btn-sm" data-action="reopen" data-id="${j.id}">Reopen</button>`);
  return `
    <tr>
      <td><strong>${esc(j.title)}</strong></td>
      <td>${esc(j.department)}</td>
      <td>${badge}</td>
      <td>${fmtDate(j.created_at)}</td>
      <td class="actions">
        <button class="btn btn-sm" data-action="edit" data-id="${j.id}">Edit</button>
        ${toggleBtn}${archiveBtn}
      </td>
    </tr>`;
}

// One click handler for all row buttons (event delegation).
listEl.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const id = btn.dataset.id;
  const action = btn.dataset.action;
  try {
    if (action === 'edit') {
      const { job } = await api('/jobs/' + id);
      openDialog(job);
      return;
    }
    if (action === 'close') await api(`/jobs/${id}/status`, { method: 'PATCH', body: { status: 'closed' } });
    if (action === 'reopen') await api(`/jobs/${id}/status`, { method: 'PATCH', body: { status: 'open' } });
    if (action === 'archive') {
      if (!confirm('Archive this opening? It will be hidden from the default views. Its applications are kept.')) return;
      await api(`/jobs/${id}/archive`, { method: 'POST' });
    }
    if (action === 'restore') await api(`/jobs/${id}/restore`, { method: 'POST' });
    loadJobs();
  } catch (err) {
    pageError.textContent = err.message;
  }
});

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    showArchived = tab.dataset.archived === 'true';
    loadJobs();
  });
});

function openDialog(job) {
  editingId = job ? job.id : null;
  document.getElementById('dialog-title').textContent = job ? 'Edit job opening' : 'New job opening';
  document.getElementById('f-title').value = job ? job.title : '';
  document.getElementById('f-department').value = job ? job.department : '';
  document.getElementById('f-status').value = job ? job.status : 'open';
  document.getElementById('f-description').value = job ? job.description : '';
  document.getElementById('form-error').textContent = '';
  dialog.showModal();
}

document.getElementById('new-btn').addEventListener('click', () => openDialog(null));
document.getElementById('cancel-btn').addEventListener('click', () => dialog.close());

document.getElementById('job-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const saveBtn = document.getElementById('save-btn');
  const body = {
    title: document.getElementById('f-title').value,
    department: document.getElementById('f-department').value,
    status: document.getElementById('f-status').value,
    description: document.getElementById('f-description').value,
  };
  saveBtn.disabled = true;
  try {
    if (editingId) await api('/jobs/' + editingId, { method: 'PUT', body });
    else await api('/jobs', { method: 'POST', body });
    dialog.close();
    loadJobs();
  } catch (err) {
    document.getElementById('form-error').textContent = err.message;
  } finally {
    saveBtn.disabled = false;
  }
});

initPage({ roles: ['recruiter'] }).then((user) => { if (user) loadJobs(); });

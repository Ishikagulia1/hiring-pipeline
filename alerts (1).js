const listEl = document.getElementById('list');

async function load() {
  document.getElementById('page-error').textContent = '';
  listEl.innerHTML = '<div class="state">Loading...</div>';
  try {
    const { alerts, threshold_days } = await api('/alerts');
    document.getElementById('sub').textContent = `Applications sitting in one stage for more than ${threshold_days} days`;
    if (alerts.length === 0) {
      listEl.innerHTML = '<div class="state">No stalled applications. Nice work.</div>';
      return;
    }
    listEl.innerHTML = `
      <table>
        <thead><tr><th>Candidate</th><th>Opening</th><th>Stage</th><th>Days in stage</th><th>Actions</th></tr></thead>
        <tbody>${alerts.map((a) => `
          <tr>
            <td><strong>${esc(a.candidate_name)}</strong><br><span class="muted">${esc(a.email)}</span></td>
            <td>${esc(a.job_title)}</td>
            <td>${stageBadge(a.stage)}</td>
            <td><strong>${a.days_in_stage}</strong> days (since ${fmtDate(a.stage_entered_at)})</td>
            <td class="actions">
              <a class="btn btn-sm" href="/application.html?id=${a.application_id}" style="text-decoration:none">Open</a>
              <button class="btn btn-sm" data-dismiss="${a.application_id}">Dismiss</button>
            </td>
          </tr>`).join('')}
        </tbody>
      </table>`;
  } catch (err) {
    listEl.innerHTML = '';
    document.getElementById('page-error').textContent = err.message;
  }
}

listEl.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-dismiss]');
  if (!btn) return;
  btn.disabled = true;
  try {
    await api(`/alerts/${btn.dataset.dismiss}/dismiss`, { method: 'POST' });
    toast('Alert dismissed. It returns if the application advances and stalls again.', 'success');
    await load();
    refreshAlertBadge();
  } catch (err) {
    toast(err.message, 'error');
    btn.disabled = false;
  }
});

initPage({ roles: ['recruiter'] }).then((user) => { if (user) load(); });

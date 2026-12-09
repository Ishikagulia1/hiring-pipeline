async function load() {
  const content = document.getElementById('content');
  try {
    const { interviewers } = await api('/assignments');
    if (interviewers.length === 0) {
      content.innerHTML = '<div class="card state">No interviewer accounts yet. Add one on the Users page.</div>';
      return;
    }
    content.innerHTML = '<div class="stack">' + interviewers.map((i) => `
      <div class="card">
        <h2>${esc(i.name)} <span class="muted">· ${esc(i.email)} · ${i.applications.length} application${i.applications.length === 1 ? '' : 's'}</span></h2>
        ${i.applications.length === 0
          ? '<div class="muted">Not assigned to any application yet.</div>'
          : `<ul class="plain-list">${i.applications.map((a) => `
              <li><span><a href="/application.html?id=${a.id}">${esc(a.candidate_name)}</a> <span class="muted">· ${esc(a.job_title)}</span></span>${stageBadge(a.stage)}</li>`).join('')}</ul>`}
      </div>`).join('') + '</div>';
  } catch (err) {
    content.innerHTML = '';
    document.getElementById('page-error').textContent = err.message;
  }
}
initPage({ roles: ['recruiter'] }).then((user) => { if (user) load(); });

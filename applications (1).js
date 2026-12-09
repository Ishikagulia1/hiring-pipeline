// The searchable list of applications. Every filter, sort and page change asks the SERVER
// for just that page of results; nothing is filtered in the browser.
const $ = (id) => document.getElementById(id);
let me = null;
let page = 1;
let dir = 'desc';
let totalPages = 1;
const selected = new Set(); // application ids ticked for bulk actions (kept across pages)

function currentQuery() {
  const p = new URLSearchParams({ page, page_size: 20, sort: $('f-sort').value, dir });
  if ($('f-q').value.trim()) p.set('q', $('f-q').value.trim());
  if ($('f-job').value) p.set('job_id', $('f-job').value);
  if ($('f-stage').value) p.set('stage', $('f-stage').value);
  if ($('f-source').value) p.set('source', $('f-source').value);
  return p.toString();
}

async function load() {
  $('page-error').textContent = '';
  $('list').innerHTML = '<div class="state">Loading...</div>';
  try {
    const data = await api('/applications?' + currentQuery());
    totalPages = data.total_pages;
    if (page > totalPages) { page = totalPages; return load(); } // e.g. filters removed the last page
    renderTable(data);
    renderPager(data);
    renderBulkBar();
  } catch (err) {
    $('list').innerHTML = '';
    $('pager').innerHTML = '';
    $('page-error').textContent = err.message;
  }
}

function renderTable(data) {
  const isRecruiter = me.role === 'recruiter';
  if (data.applications.length === 0) {
    $('list').innerHTML = '<div class="state">No applications match these filters.</div>';
    return;
  }
  const allTicked = data.applications.every((a) => selected.has(a.id));
  $('list').innerHTML = `
    <table>
      <thead><tr>
        ${isRecruiter ? `<th><input type="checkbox" id="tick-all" ${allTicked ? 'checked' : ''} aria-label="Select all on this page"></th>` : ''}
        <th>Candidate</th><th>Opening</th><th>Source</th><th>Stage</th><th>In stage since</th><th>Updated</th><th></th>
      </tr></thead>
      <tbody>${data.applications.map((a) => `
        <tr>
          ${isRecruiter ? `<td><input type="checkbox" class="tick" data-id="${a.id}" ${selected.has(a.id) ? 'checked' : ''} aria-label="Select ${esc(a.candidate_name)}"></td>` : ''}
          <td><strong>${esc(a.candidate_name)}</strong><br><span class="muted">${esc(a.email)}</span></td>
          <td>${esc(a.job_title)}</td>
          <td>${esc(a.source)}</td>
          <td>${stageBadge(a.stage)}</td>
          <td>${fmtDate(a.stage_entered_at)}</td>
          <td>${fmtDate(a.updated_at)}</td>
          <td><a class="btn btn-sm" href="/application.html?id=${a.id}" style="text-decoration:none">Open</a></td>
        </tr>`).join('')}
      </tbody>
    </table>`;
  const tickAll = $('tick-all');
  if (tickAll) {
    tickAll.addEventListener('change', () => {
      data.applications.forEach((a) => (tickAll.checked ? selected.add(a.id) : selected.delete(a.id)));
      load();
    });
  }
}

function renderPager(data) {
  const from = data.total === 0 ? 0 : (data.page - 1) * data.page_size + 1;
  const to = Math.min(data.total, data.page * data.page_size);
  $('pager').innerHTML = `
    <div class="muted">Showing ${from}–${to} of <strong>${data.total}</strong> matching application${data.total === 1 ? '' : 's'}</div>
    <div class="row">
      <button class="btn btn-sm" id="prev" ${data.page <= 1 ? 'disabled' : ''}>Previous</button>
      <span class="muted">Page ${data.page} of ${data.total_pages}</span>
      <button class="btn btn-sm" id="next" ${data.page >= data.total_pages ? 'disabled' : ''}>Next</button>
    </div>`;
  $('prev').addEventListener('click', () => { page -= 1; load(); });
  $('next').addEventListener('click', () => { page += 1; load(); });
}

function renderBulkBar() {
  $('bulk-bar').hidden = selected.size === 0;
  $('bulk-count').textContent = selected.size + ' selected';
}

// Tick/untick one row.
$('list').addEventListener('change', (e) => {
  if (!e.target.classList.contains('tick')) return;
  const id = Number(e.target.dataset.id);
  if (e.target.checked) selected.add(id); else selected.delete(id);
  renderBulkBar();
});

// Any filter change goes back to page 1 and reloads from the server.
let debounce;
function filtersChanged() { page = 1; load(); }
$('f-q').addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(filtersChanged, 300); });
['f-job', 'f-stage', 'f-source', 'f-sort'].forEach((id) => $(id).addEventListener('change', filtersChanged));
$('dir-btn').addEventListener('click', () => {
  dir = dir === 'desc' ? 'asc' : 'desc';
  $('dir-btn').textContent = dir === 'desc' ? 'Newest first' : 'Oldest first';
  filtersChanged();
});

// ---------- bulk actions ----------

async function runBulk(action, reason) {
  const ids = [...selected];
  try {
    const out = await api('/applications/bulk', { method: 'POST', body: { action, ids, reason } });
    showResults(out);
    toast(`${out.succeeded} succeeded, ${out.failed} failed`, out.failed ? 'error' : 'success');
    selected.clear();
    load();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function showResults(out) {
  const card = $('results-card');
  card.hidden = false;
  card.innerHTML = `
    <h2>Bulk ${esc(out.action)} results: ${out.succeeded} succeeded, ${out.failed} refused</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>Candidate</th><th>Result</th><th>Details</th></tr></thead>
      <tbody>${out.results.map((r) => `
        <tr>
          <td>${esc(r.candidate_name || 'Application #' + r.id)}</td>
          <td class="${r.ok ? 'result-ok' : 'result-fail'}">${r.ok ? 'Succeeded' : 'Refused'}</td>
          <td>${esc(r.message)}</td>
        </tr>`).join('')}
      </tbody></table></div>`;
  card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

$('bulk-advance').addEventListener('click', () => {
  if (confirm(`Advance ${selected.size} application(s) to their next stage? Ineligible ones will be skipped and explained.`)) runBulk('advance');
});
$('bulk-reject').addEventListener('click', () => { $('r-reason').value = ''; $('reject-dialog').showModal(); });
$('bulk-clear').addEventListener('click', () => { selected.clear(); load(); });
$('reject-cancel').addEventListener('click', () => $('reject-dialog').close());
$('reject-form').addEventListener('submit', (e) => {
  e.preventDefault();
  $('reject-dialog').close();
  runBulk('reject', $('r-reason').value);
});

// ---------- start ----------

async function start() {
  me = await initPage();
  if (!me) return;
  const isRecruiter = me.role === 'recruiter';

  $('f-stage').innerHTML = '<option value="">All stages</option>' +
    [...PIPELINE, 'rejected'].map((s) => `<option value="${s}">${STAGE_LABELS[s]}</option>`).join('');
  $('f-source').innerHTML = '<option value="">All sources</option>' + sourceOptions('');

  if (isRecruiter) {
    $('export-btn').hidden = false;
    $('page-sub').textContent = 'Search and manage candidates across all active openings';
    try {
      const { jobs } = await api('/jobs');
      $('f-job').innerHTML += jobs.map((j) => `<option value="${j.id}">${esc(j.title)}</option>`).join('');
    } catch (err) { $('page-error').textContent = err.message; }
  } else {
    // Interviewers only ever see their own panel, so there is no job filter or bulk action.
    $('page-title').textContent = 'My applications';
    $('page-sub').textContent = 'Candidates you are on the interview panel for';
    $('job-filter').hidden = true;
  }
  load();
}
start();

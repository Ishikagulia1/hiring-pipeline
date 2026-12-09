const STAGE_COLORS = {
  applied: '#1c7ed6', screening: '#7048e8', interview: '#f76707',
  offer: '#f59f00', hired: '#2b8a3e', rejected: '#d6336c',
};

async function loadDashboard() {
  const content = document.getElementById('content');
  try {
    const d = await api('/dashboard');
    content.innerHTML = `
      <div class="stat-grid">
        <div class="stat"><div class="label">Open positions</div><div class="value">${d.open_positions}</div></div>
        <div class="stat"><div class="label">Active applications</div><div class="value">${d.active_applications}</div></div>
        <div class="stat"><div class="label">Interviews this week</div><div class="value">${d.interviews_this_week}</div></div>
        <div class="stat"><div class="label">Hires this month</div><div class="value">${d.hires_this_month}</div></div>
      </div>
      <div class="chart-grid">
        <div class="card"><h2>Applications by job opening</h2>
          <div class="muted" style="margin-bottom:6px">Active applications per opening</div>
          ${hBarChart(d.by_job.map((j) => ({ label: j.title, value: j.active })))}
        </div>
        <div class="card"><h2>Applications by stage</h2>
          <div class="muted" style="margin-bottom:6px">All applications in non-archived openings</div>
          ${hBarChart(d.by_stage.map((s) => ({ label: STAGE_LABELS[s.stage], value: s.count, color: STAGE_COLORS[s.stage] })))}
        </div>
      </div>
      <div class="card"><h2>Applications received per week</h2>
        <div class="muted">Last 13 weeks (weeks start on Monday)</div>
        ${vBarChart(d.weekly.map((w) => ({ label: w.week.slice(5), value: w.n })))}
      </div>`;
  } catch (err) {
    content.innerHTML = '';
    document.getElementById('page-error').textContent = err.message;
  }
}

initPage({ roles: ['recruiter'] }).then((user) => { if (user) loadDashboard(); });

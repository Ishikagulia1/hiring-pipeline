// Dependency-free charts built from plain HTML + CSS (no chart library to load or break).

// Horizontal bars: items = [{ label, value, color? }]
function hBarChart(items) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (items.length === 0) return '<div class="state">No data yet.</div>';
  return items.map((i) => `
    <div class="hbar-row">
      <div class="name" title="${esc(i.label)}">${esc(i.label)}</div>
      <div class="hbar-track"><div class="hbar-fill" style="width:${(i.value / max) * 100}%;${i.color ? 'background:' + i.color : ''}"></div></div>
      <div><strong>${i.value}</strong></div>
    </div>`).join('');
}

// Vertical bars: items = [{ label, value }]
function vBarChart(items) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return `<div class="vbars">${items.map((i) => `
    <div class="vbar-col" title="${esc(i.label)}: ${i.value}">
      <div class="vbar-val">${i.value}</div>
      <div class="vbar" style="height:${(i.value / max) * 78}%"></div>
      <div class="vbar-label">${esc(i.label)}</div>
    </div>`).join('')}</div>`;
}

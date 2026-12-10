import { Link } from 'react-router-dom';
import { EmptyState, StageBadge } from './ui';
import { SOURCE_LABELS, fmtDate } from '../utils/format';

export default function ApplicationsTable({ items, selectable, selected, onToggle, onToggleAll, showJob = true, empty }) {
  if (!items.length) return empty || <EmptyState title="No applications found" hint="Try changing your search or filters." />;
  const allSelected = items.every((a) => selected?.has(a.id));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px]">
        <thead className="border-b border-slate-200 bg-slate-50">
          <tr>
            {selectable && <th className="th w-10"><input type="checkbox" aria-label="Select all on this page" checked={allSelected} onChange={() => onToggleAll(!allSelected)} /></th>}
            <th className="th">Candidate</th>
            {showJob && <th className="th">Opening</th>}
            <th className="th">Stage</th>
            <th className="th">Source</th>
            <th className="th">Panel</th>
            <th className="th">Applied</th>
            <th className="th">Updated</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((a) => (
            <tr key={a.id} className={`hover:bg-slate-50 ${selected?.has(a.id) ? 'bg-pine-50' : ''}`}>
              {selectable && <td className="td"><input type="checkbox" aria-label={`Select ${a.candidate_name}`} checked={selected.has(a.id)} onChange={() => onToggle(a.id)} /></td>}
              <td className="td">
                <Link to={`/applications/${a.id}`} className="font-semibold text-pine-700 hover:underline">{a.candidate_name}</Link>
                <div className="text-xs text-slate-500">{a.email}</div>
              </td>
              {showJob && <td className="td"><div>{a.job_title}</div><div className="text-xs text-slate-500">{a.department}</div></td>}
              <td className="td">
                <StageBadge stage={a.stage} rejected={!!a.rejected_at} previous={a.stage} />
                {a.is_stalled && <span className="ml-2 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800" title="More than 10 days in this stage">{a.days_in_stage}d</span>}
              </td>
              <td className="td">{SOURCE_LABELS[a.source]}</td>
              <td className="td text-xs text-slate-600">{a.panel.length ? a.panel.map((p) => p.name).join(', ') : <span className="text-slate-400">None</span>}</td>
              <td className="td whitespace-nowrap">{fmtDate(a.created_at)}</td>
              <td className="td whitespace-nowrap">{fmtDate(a.updated_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

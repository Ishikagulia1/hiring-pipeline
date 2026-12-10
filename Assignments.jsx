import { useState } from 'react';
import useFetch from '../hooks/useFetch';
import ApplicationsTable from '../components/ApplicationsTable';
import { EmptyState, ErrorBox, PageHeader, Pagination, Spinner } from '../components/ui';

export default function Assignments() {
  const { data, loading, error, reload } = useFetch('/interviewers');
  const [sel, setSel] = useState('unassigned'); // interviewer id or 'unassigned'
  const [page, setPage] = useState(1);
  const params = sel === 'unassigned' ? { unassigned: 'true', stage: 'active' } : { interviewer_id: sel };
  const list = useFetch('/applications', { ...params, page, page_size: 10, sort: 'updated', order: 'desc' });

  const pick = (v) => { setSel(v); setPage(1); };
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (loading && !data) return <Spinner />;

  return (
    <>
      <PageHeader title="Interviewer assignments" subtitle="See each interviewer's load and find candidates that still need a panel. Manage a panel from the candidate's page." />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <button onClick={() => pick('unassigned')} className={`card p-4 text-left transition ${sel === 'unassigned' ? 'border-pine-600 ring-1 ring-pine-600' : 'hover:border-slate-400'}`}>
          <p className="font-semibold">Needs a panel</p><p className="text-sm text-slate-500">Active applications with no interviewer</p>
        </button>
        {data.items.map((i) => (
          <button key={i.id} onClick={() => pick(i.id)} className={`card p-4 text-left transition ${sel === i.id ? 'border-pine-600 ring-1 ring-pine-600' : 'hover:border-slate-400'}`}>
            <p className="font-semibold">{i.name}{!i.is_active && <span className="ml-2 text-xs font-normal text-slate-500">(deactivated)</span>}</p>
            <p className="text-sm text-slate-500">{i.assigned_count} active assignments · {i.upcoming_interviews} upcoming interviews</p>
          </button>
        ))}
      </div>
      <div className="card overflow-hidden">
        {list.error ? <div className="p-4"><ErrorBox message={list.error} onRetry={list.reload} /></div> : list.loading && !list.data ? <Spinner /> : (<>
          <ApplicationsTable items={list.data.items} empty={<EmptyState title={sel === 'unassigned' ? 'Every active application has a panel' : 'No assignments'} />} />
          <Pagination page={list.data.page} totalPages={list.data.total_pages} total={list.data.total} pageSize={list.data.page_size} onPage={setPage} />
        </>)}
      </div>
    </>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { downloadFile, errorMessage } from '../services/api';
import useFetch from '../hooks/useFetch';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import ApplicationsTable from '../components/ApplicationsTable';
import ApplicationFormModal from '../components/ApplicationFormModal';
import { ConfirmDialog, ErrorBox, Modal, PageHeader, Pagination, Spinner } from '../components/ui';
import { SOURCES, SOURCE_LABELS, STAGES, STAGE_LABELS } from '../utils/format';

const PAGE_SIZE = 10;

function BulkResultModal({ result, onClose }) {
  const { summary, results, action } = result;
  return (
    <Modal title={`Bulk ${action} results`} onClose={onClose} wide>
      <p className="mb-4 text-sm"><strong className="text-pine-700">{summary.succeeded} succeeded</strong>, <strong className={summary.failed ? 'text-red-700' : ''}>{summary.failed} failed</strong> of {summary.requested} selected.</p>
      <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200">
        {results.map((r) => (
          <li key={r.id} className="flex gap-3 px-4 py-2.5 text-sm">
            <span className={`mt-0.5 font-bold ${r.ok ? 'text-pine-600' : 'text-red-600'}`} aria-label={r.ok ? 'Succeeded' : 'Failed'}>{r.ok ? '✓' : '✕'}</span>
            <div><p className="font-semibold">{r.candidate_name || `Application #${r.id}`}</p><p className={r.ok ? 'text-slate-600' : 'text-red-700'}>{r.message}</p></div>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex justify-end"><button className="btn-primary" onClick={onClose}>Done</button></div>
    </Modal>
  );
}

export default function Applications() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const isRecruiter = user.role === 'recruiter';
  const [qInput, setQInput] = useState('');
  const [filters, setFilters] = useState({ q: '', job_id: '', stage: '', source: '', sort: 'updated', order: 'desc' });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(new Set());
  const [dialog, setDialog] = useState(null); // 'create' | 'advance' | 'reject'
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => { // debounce search so we do not query on every keystroke
    const t = setTimeout(() => { setFilters((f) => (f.q === qInput.trim() ? f : { ...f, q: qInput.trim() })); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [qInput]);

  const params = useMemo(() => ({ ...filters, page, page_size: PAGE_SIZE }), [filters, page]);
  const { data, loading, error, reload } = useFetch('/applications', params);
  const { data: jobData } = useFetch('/jobs/options');
  const jobs = jobData?.items || [];

  const change = (k) => (e) => { setFilters((f) => ({ ...f, [k]: e.target.value })); setPage(1); setSelected(new Set()); };
  const toggle = (id) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleAll = (on) => setSelected(on ? new Set(data.items.map((a) => a.id)) : new Set());
  const goPage = (p) => { setPage(p); setSelected(new Set()); };

  const runBulk = async (action) => {
    setBusy(true);
    try {
      const { data: res } = await api.post('/applications/bulk', { action, ids: [...selected], reason: action === 'reject' ? reason : undefined });
      setDialog(null); setReason(''); setSelected(new Set()); setResult(res); reload();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };

  const exportCsv = async () => {
    setExporting(true);
    try { await downloadFile('/applications/export.csv', 'pipeline-snapshot.csv'); toast.success('Pipeline snapshot downloaded'); }
    catch (e) { toast.error('Export failed. Please try again.'); } finally { setExporting(false); }
  };

  return (
    <>
      <PageHeader
        title={isRecruiter ? 'Applications' : 'My assignments'}
        subtitle={isRecruiter ? 'Search and act on candidates across every opening.' : 'Candidates you are on the interview panel for.'}
        actions={isRecruiter && (<>
          <button className="btn-secondary" onClick={exportCsv} disabled={exporting}>{exporting ? 'Exporting…' : 'Export pipeline CSV'}</button>
          <button className="btn-primary" onClick={() => setDialog('create')}>New application</button>
        </>)}
      />

      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="lg:col-span-2">
          <label className="label" htmlFor="search">Search</label>
          <input id="search" className="input" placeholder="Name or email" value={qInput} onChange={(e) => setQInput(e.target.value)} />
        </div>
        <div><label className="label" htmlFor="f-job">Opening</label>
          <select id="f-job" className="input" value={filters.job_id} onChange={change('job_id')}><option value="">All openings</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}</select></div>
        <div><label className="label" htmlFor="f-stage">Stage</label>
          <select id="f-stage" className="input" value={filters.stage} onChange={change('stage')}>
            <option value="">All stages</option><option value="active">Active (not hired)</option>
            {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}<option value="rejected">Rejected</option>
          </select></div>
        <div><label className="label" htmlFor="f-source">Source</label>
          <select id="f-source" className="input" value={filters.source} onChange={change('source')}><option value="">All sources</option>{SOURCES.map((s) => <option key={s} value={s}>{SOURCE_LABELS[s]}</option>)}</select></div>
        <div className="flex gap-2">
          <div className="flex-1"><label className="label" htmlFor="f-sort">Sort by</label>
            <select id="f-sort" className="input" value={filters.sort} onChange={change('sort')}>
              <option value="updated">Last update</option><option value="applied">Applied date</option><option value="stage">Stage</option><option value="name">Name</option>
            </select></div>
          <div><label className="label" htmlFor="f-order">Order</label>
            <select id="f-order" className="input" value={filters.order} onChange={change('order')}><option value="desc">Desc</option><option value="asc">Asc</option></select></div>
        </div>
      </div>

      {isRecruiter && selected.size > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-pine-200 bg-pine-50 px-4 py-3 text-sm">
          <strong>{selected.size} selected</strong>
          <button className="btn-primary btn-sm" onClick={() => setDialog('advance')}>Advance to next stage</button>
          <button className="btn-danger btn-sm" onClick={() => setDialog('reject')}>Reject</button>
          <button className="btn-ghost btn-sm" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      )}

      <div className="card overflow-hidden">
        {error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div>
          : loading && !data ? <Spinner />
          : (<>
            <div className={loading ? 'opacity-60 transition' : ''}>
              <ApplicationsTable items={data.items} selectable={isRecruiter} selected={selected} onToggle={toggle} onToggleAll={toggleAll} />
            </div>
            <Pagination page={data.page} totalPages={data.total_pages} total={data.total} pageSize={data.page_size} onPage={goPage} />
          </>)}
      </div>

      {dialog === 'create' && <ApplicationFormModal jobs={jobs} onClose={() => setDialog(null)} onSaved={(a) => navigate(`/applications/${a.id}`)} />}
      {dialog === 'advance' && (
        <ConfirmDialog title="Advance selected applications?" confirmLabel="Advance" busy={busy} onClose={() => setDialog(null)} onConfirm={() => runBulk('advance')}
          message={`${selected.size} application(s) will each move forward one stage. Any that cannot move (rejected, already hired, archived opening) will be skipped and explained.`} />
      )}
      {dialog === 'reject' && (
        <ConfirmDialog title="Reject selected applications?" danger confirmLabel="Reject" busy={busy} onClose={() => setDialog(null)} onConfirm={() => runBulk('reject')}
          message={`${selected.size} application(s) will be marked rejected. They stay in the system and can be reinstated to the same stage.`}>
          <label className="label mt-4" htmlFor="bulk-reason">Reason (optional, recorded in each history)</label>
          <textarea id="bulk-reason" className="input" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
        </ConfirmDialog>
      )}
      {result && <BulkResultModal result={result} onClose={() => setResult(null)} />}
    </>
  );
}

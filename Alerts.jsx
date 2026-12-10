import { useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../services/api';
import useFetch from '../hooks/useFetch';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ConfirmDialog, EmptyState, ErrorBox, PageHeader, Spinner, StageBadge } from '../components/ui';
import { fmtDate } from '../utils/format';

export default function Alerts() {
  const toast = useToast();
  const { refreshAlerts } = useAuth();
  const { data, loading, error, reload } = useFetch('/alerts');
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const dismiss = async () => {
    setBusy(true);
    try {
      await api.post(`/alerts/${target.application_id}/dismiss`);
      toast.success(`Alert dismissed for ${target.candidate_name}`);
      setTarget(null); await Promise.all([reload(), refreshAlerts()]);
    } catch (e) { toast.error(errorMessage(e)); setTarget(null); reload(); refreshAlerts(); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Stalled applications" subtitle={`Candidates who have been in the same stage for more than ${data?.threshold_days ?? 10} days.`} />
      <div className="card overflow-hidden">
        {error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : loading && !data ? <Spinner /> :
          data.items.length === 0 ? <EmptyState title="Nothing is stalled" hint="Every active candidate has moved recently. Dismissed alerts return if the candidate advances and stalls again." /> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[720px]">
              <thead className="border-b border-slate-200 bg-slate-50"><tr><th className="th">Candidate</th><th className="th">Opening</th><th className="th">Stage</th><th className="th">In stage since</th><th className="th">Days</th><th className="th text-right">Action</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((a) => (
                  <tr key={a.application_id} className="hover:bg-slate-50">
                    <td className="td"><Link className="font-semibold text-pine-700 hover:underline" to={`/applications/${a.application_id}`}>{a.candidate_name}</Link><div className="text-xs text-slate-500">{a.email}</div></td>
                    <td className="td">{a.job_title}</td>
                    <td className="td"><StageBadge stage={a.stage} /></td>
                    <td className="td">{fmtDate(a.stage_entered_at)}</td>
                    <td className="td"><span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">{a.days_in_stage} days</span></td>
                    <td className="td text-right"><button className="btn-secondary btn-sm" onClick={() => setTarget(a)}>Dismiss</button></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
      </div>
      {target && <ConfirmDialog title="Dismiss this alert?" confirmLabel="Dismiss" busy={busy} onClose={() => setTarget(null)} onConfirm={dismiss}
        message={`${target.candidate_name} has been in ${target.stage} for ${target.days_in_stage} days. Dismissing hides this alert only for this stage; if they advance and stall again, a new alert appears.`} />}
    </>
  );
}

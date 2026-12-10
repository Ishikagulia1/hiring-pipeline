import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorMessage } from '../services/api';
import useFetch from '../hooks/useFetch';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import ApplicationFormModal from '../components/ApplicationFormModal';
import Timeline from '../components/Timeline';
import { ConfirmDialog, ErrorBox, Field, Modal, Spinner, StageBadge } from '../components/ui';
import { RECOMMENDATIONS, SOURCE_LABELS, STAGES, STAGE_LABELS, fmtDate, fmtDateTime, toInputDateTime } from '../utils/format';

function Stepper({ stage, rejected }) {
  const current = STAGES.indexOf(stage);
  return (
    <ol className="flex flex-wrap gap-2" aria-label="Pipeline progress">
      {STAGES.map((s, i) => {
        const done = i < current; const here = i === current;
        const cls = rejected && here ? 'border-orange-300 bg-orange-50 text-orange-800'
          : here ? 'border-pine-600 bg-pine-600 text-white' : done ? 'border-pine-200 bg-pine-50 text-pine-700' : 'border-slate-200 bg-white text-slate-400';
        return <li key={s} aria-current={here ? 'step' : undefined} className={`rounded-full border px-3 py-1 text-xs font-semibold ${cls}`}>{done ? '✓ ' : ''}{STAGE_LABELS[s]}</li>;
      })}
    </ol>
  );
}

function ScheduleModal({ app, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ interviewer_id: app.panel[0]?.id || '', scheduled_at: toInputDateTime(new Date(Date.now() + 86400000)), duration_minutes: 45, location: '' });
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const { data } = await api.post(`/applications/${app.id}/interviews`, { ...form, interviewer_id: Number(form.interviewer_id), duration_minutes: Number(form.duration_minutes), scheduled_at: new Date(form.scheduled_at).toISOString() });
      toast.success('Interview scheduled'); onSaved(data);
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <Modal title="Schedule an interview" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</div>}
        <Field label="Interviewer (must be on the panel)">
          <select className="input" required value={form.interviewer_id} onChange={set('interviewer_id')}><option value="">Select…</option>{app.panel.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date and time"><input className="input" type="datetime-local" required value={form.scheduled_at} onChange={set('scheduled_at')} /></Field>
          <Field label="Duration (minutes)"><input className="input" type="number" min={15} max={480} step={5} required value={form.duration_minutes} onChange={set('duration_minutes')} /></Field>
        </div>
        <Field label="Location or link"><input className="input" maxLength={200} value={form.location} onChange={set('location')} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy}>{busy ? 'Scheduling…' : 'Schedule'}</button></div>
      </form>
    </Modal>
  );
}

function FeedbackForm({ appId, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ rating: 3, recommendation: 'yes', comments: '' });
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const { data } = await api.post(`/applications/${appId}/feedback`, { ...form, rating: Number(form.rating) });
      toast.success('Feedback submitted. It is now part of the permanent history.'); setForm({ rating: 3, recommendation: 'yes', comments: '' }); onSaved(data);
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-4 p-5">
      <p className="text-sm text-slate-600">Feedback cannot be edited or deleted after you submit it. If you need to correct something, submit a new entry.</p>
      {error && <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Rating"><select className="input" value={form.rating} onChange={set('rating')}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} / 5</option>)}</select></Field>
        <Field label="Recommendation"><select className="input" value={form.recommendation} onChange={set('recommendation')}>{Object.entries(RECOMMENDATIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      </div>
      <Field label="Comments"><textarea className="input" rows={4} required maxLength={5000} value={form.comments} onChange={set('comments')} /></Field>
      <button className="btn-primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit feedback'}</button>
    </form>
  );
}

export default function ApplicationDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const isRecruiter = user.role === 'recruiter';
  const detail = useFetch(`/applications/${id}`);
  const history = useFetch(`/applications/${id}/history`);
  const interviewers = useFetch('/interviewers', undefined, { enabled: isRecruiter });
  const [modal, setModal] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [addId, setAddId] = useState('');

  if (detail.loading && !detail.data) return <Spinner />;
  if (detail.error) return <ErrorBox message={detail.error} onRetry={detail.reload} />;
  const { application: app, interviews } = detail.data;
  const rejected = !!app.rejected_at;
  const nextStage = STAGES[STAGES.indexOf(app.stage) + 1];
  const refresh = () => { detail.reload(); history.reload(); };

  const run = async (fn, message) => {
    setBusy(true);
    try { await fn(); toast.success(message); setModal(null); setReason(''); refresh(); }
    catch (e) { toast.error(errorMessage(e)); setModal(null); refresh(); } finally { setBusy(false); }
  };

  const onPanelIds = new Set(app.panel.map((p) => p.id));
  const available = (interviewers.data?.items || []).filter((i) => i.is_active && !onPanelIds.has(i.id));

  return (
    <>
      <p className="mb-2 text-sm"><Link to={isRecruiter ? '/applications' : '/applications'} className="font-semibold text-pine-700 hover:underline">← {isRecruiter ? 'Applications' : 'My assignments'}</Link></p>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight">{app.candidate_name}</h1>
            <StageBadge stage={app.stage} rejected={rejected} previous={app.stage} />
            {app.is_stalled && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">Stalled {app.days_in_stage} days</span>}
          </div>
          <p className="mt-1 text-sm text-slate-500">{app.email} · {isRecruiter ? <Link className="text-pine-700 hover:underline" to={`/jobs/${app.job_id}`}>{app.job_title}</Link> : app.job_title} · {app.department}</p>
        </div>
        {isRecruiter && (
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={() => setModal('edit')}>Edit details</button>
            {rejected ? <button className="btn-primary" onClick={() => setModal('reinstate')}>Reinstate to {STAGE_LABELS[app.stage]}</button> : (<>
              {nextStage && <button className="btn-primary" onClick={() => setModal('advance')}>Advance to {STAGE_LABELS[nextStage]}</button>}
              <button className="btn-danger" onClick={() => setModal('reject')}>Reject</button>
            </>)}
          </div>
        )}
      </div>

      {rejected && <div className="mb-6 rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm text-orange-900" role="status">This application was rejected on {fmtDate(app.rejected_at)} while at <strong>{STAGE_LABELS[app.stage]}</strong>. Progress is halted. {isRecruiter ? 'Reinstating returns it to that exact stage.' : ''}</div>}
      {app.job_archived_at && <div className="mb-6 rounded-lg border border-slate-300 bg-slate-100 p-4 text-sm">This opening is archived, so the application is read-only until the opening is restored.</div>}

      <div className="card mb-6 p-5"><Stepper stage={app.stage} rejected={rejected} /></div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="card" aria-label="Interview history">
            <h2 className="border-b border-slate-200 px-5 py-4 font-semibold">History</h2>
            {history.error ? <div className="p-4"><ErrorBox message={history.error} onRetry={history.reload} /></div> : history.loading && !history.data ? <Spinner /> : <Timeline items={history.data.items} />}
          </section>
          {!isRecruiter && (
            <section className="card" aria-label="Submit feedback">
              <h2 className="border-b border-slate-200 px-5 py-4 font-semibold">Your feedback</h2>
              <FeedbackForm appId={app.id} onSaved={refresh} />
            </section>
          )}
        </div>

        <div className="space-y-6">
          <section className="card p-5" aria-label="Candidate details">
            <h2 className="mb-3 font-semibold">Details</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-slate-500">Source</dt><dd>{SOURCE_LABELS[app.source]}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-slate-500">Applied</dt><dd>{fmtDate(app.created_at)}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-slate-500">In this stage</dt><dd>{app.days_in_stage} days</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-slate-500">Last update</dt><dd>{fmtDate(app.updated_at)}</dd></div>
            </dl>
            <h3 className="mb-1 mt-4 text-sm font-semibold">Notes</h3>
            <p className="whitespace-pre-wrap text-sm text-slate-700">{app.notes || 'No notes.'}</p>
          </section>

          <section className="card p-5" aria-label="Interview panel">
            <h2 className="mb-3 font-semibold">Interview panel</h2>
            {app.panel.length === 0 ? <p className="text-sm text-slate-500">No interviewers assigned yet.</p> : (
              <ul className="space-y-2">
                {app.panel.map((p) => (
                  <li key={p.id} className="flex items-center justify-between text-sm">
                    <span>{p.name}</span>
                    {isRecruiter && <button className="btn-ghost btn-sm text-red-700" onClick={() => setModal({ remove: p })}>Remove</button>}
                  </li>
                ))}
              </ul>
            )}
            {isRecruiter && (
              <div className="mt-4 flex gap-2">
                <select className="input" aria-label="Add interviewer" value={addId} onChange={(e) => setAddId(e.target.value)}>
                  <option value="">Add interviewer…</option>{available.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                </select>
                <button className="btn-primary" disabled={!addId || busy} onClick={() => run(async () => { await api.post(`/applications/${app.id}/interviewers`, { interviewer_id: Number(addId) }); setAddId(''); }, 'Interviewer added')}>Add</button>
              </div>
            )}
          </section>

          <section className="card p-5" aria-label="Interviews">
            <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Interviews</h2>
              {isRecruiter && <button className="btn-secondary btn-sm" disabled={!app.panel.length || rejected} title={app.panel.length ? '' : 'Assign an interviewer first'} onClick={() => setModal('schedule')}>Schedule</button>}
            </div>
            {interviews.length === 0 ? <p className="text-sm text-slate-500">No interviews scheduled.</p> : (
              <ul className="space-y-3">
                {interviews.map((i) => (
                  <li key={i.id} className="text-sm">
                    <p className="font-semibold">{fmtDateTime(i.scheduled_at)} <span className={`ml-1 text-xs font-medium ${i.status === 'cancelled' ? 'text-red-600' : i.status === 'completed' ? 'text-pine-700' : 'text-slate-500'}`}>{i.status}</span></p>
                    <p className="text-slate-500">{i.interviewer_name} · {i.duration_minutes} min{i.location ? ` · ${i.location}` : ''}</p>
                    {isRecruiter && i.status === 'scheduled' && (
                      <div className="mt-1 flex gap-1">
                        <button className="btn-ghost btn-sm" onClick={() => run(() => api.patch(`/interviews/${i.id}`, { status: 'completed' }), 'Marked completed')}>Mark completed</button>
                        <button className="btn-ghost btn-sm text-red-700" onClick={() => run(() => api.patch(`/interviews/${i.id}`, { status: 'cancelled' }), 'Interview cancelled')}>Cancel</button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {modal === 'edit' && <ApplicationFormModal application={app} onClose={() => setModal(null)} onSaved={() => { setModal(null); refresh(); }} />}
      {modal === 'schedule' && <ScheduleModal app={app} onClose={() => setModal(null)} onSaved={() => { setModal(null); refresh(); }} />}
      {modal === 'advance' && <ConfirmDialog title={`Advance to ${STAGE_LABELS[nextStage]}?`} busy={busy} confirmLabel="Advance" onClose={() => setModal(null)}
        message={`${app.candidate_name} will move from ${STAGE_LABELS[app.stage]} to ${STAGE_LABELS[nextStage]}. This is recorded in the permanent history.`}
        onConfirm={() => run(() => api.post(`/applications/${app.id}/advance`, { to_stage: nextStage }), `Moved to ${STAGE_LABELS[nextStage]}`)} />}
      {modal === 'reject' && <ConfirmDialog title="Reject this candidate?" danger busy={busy} confirmLabel="Reject" onClose={() => setModal(null)}
        message={`${app.candidate_name} will be rejected at ${STAGE_LABELS[app.stage]}. The application is kept and can be reinstated to ${STAGE_LABELS[app.stage]}.`}
        onConfirm={() => run(() => api.post(`/applications/${app.id}/reject`, { reason }), 'Candidate rejected')}>
        <label className="label mt-4" htmlFor="reason">Reason (optional)</label>
        <textarea id="reason" className="input" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </ConfirmDialog>}
      {modal === 'reinstate' && <ConfirmDialog title="Reinstate this candidate?" busy={busy} confirmLabel="Reinstate" onClose={() => setModal(null)}
        message={`${app.candidate_name} returns to ${STAGE_LABELS[app.stage]}, the stage they were rejected from.`}
        onConfirm={() => run(() => api.post(`/applications/${app.id}/reinstate`), `Reinstated to ${STAGE_LABELS[app.stage]}`)} />}
      {modal?.remove && <ConfirmDialog title="Remove from panel?" danger busy={busy} confirmLabel="Remove" onClose={() => setModal(null)}
        message={`${modal.remove.name} will no longer see this application. Feedback they already left stays in the history.`}
        onConfirm={() => run(() => api.delete(`/applications/${app.id}/interviewers/${modal.remove.id}`), 'Interviewer removed')} />}
    </>
  );
}

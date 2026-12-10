import { useState } from 'react';
import api, { errorMessage } from '../services/api';
import { useToast } from '../context/ToastContext';
import { Field, Modal } from './ui';
import { SOURCES, SOURCE_LABELS } from '../utils/format';

/** Create (no `application`) or edit. `jobs` is the list of openings to choose from when creating. */
export default function ApplicationFormModal({ application, jobs = [], fixedJobId, onClose, onSaved }) {
  const toast = useToast();
  const editing = !!application;
  const [form, setForm] = useState({
    job_id: application?.job_id || fixedJobId || '',
    candidate_name: application?.candidate_name || '',
    email: application?.email || '',
    source: application?.source || 'linkedin',
    notes: application?.notes || '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const body = editing ? { candidate_name: form.candidate_name, email: form.email, source: form.source, notes: form.notes } : { ...form, job_id: Number(form.job_id) };
      const { data } = editing ? await api.patch(`/applications/${application.id}`, body) : await api.post('/applications', body);
      toast.success(editing ? 'Candidate details updated' : 'Application created');
      onSaved(data.application);
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <Modal title={editing ? 'Edit candidate' : 'New application'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</div>}
        {!editing && !fixedJobId && (
          <Field label="Job opening">
            <select className="input" required value={form.job_id} onChange={set('job_id')}>
              <option value="">Select an opening…</option>
              {jobs.filter((j) => j.status === 'open').map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
            </select>
          </Field>
        )}
        <Field label="Candidate name"><input className="input" required maxLength={200} value={form.candidate_name} onChange={set('candidate_name')} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email"><input className="input" type="email" required value={form.email} onChange={set('email')} /></Field>
          <Field label="Source">
            <select className="input" value={form.source} onChange={set('source')}>{SOURCES.map((s) => <option key={s} value={s}>{SOURCE_LABELS[s]}</option>)}</select>
          </Field>
        </div>
        <Field label="Notes"><textarea className="input" rows={4} maxLength={5000} value={form.notes} onChange={set('notes')} /></Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Create application'}</button>
        </div>
      </form>
    </Modal>
  );
}

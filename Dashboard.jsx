import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../context/AuthContext';
import useFetch from '../hooks/useFetch';
import { ErrorBox, PageHeader, Spinner, StageBadge, StatCard, EmptyState } from '../components/ui';
import { STAGE_COLORS, STAGE_LABELS, fmtDateTime, fmtWeek } from '../utils/format';

function RecruiterDashboard() {
  const { data, loading, error, reload } = useFetch('/dashboard');
  const { alertCount } = useAuth();
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const { cards, by_job, by_stage, weekly } = data;
  const stageData = by_stage.map((s) => ({ ...s, label: STAGE_LABELS[s.stage] }));
  const weeklyData = weekly.map((w) => ({ ...w, label: fmtWeek(w.week_start) }));
  const jobData = by_job.map((j) => ({ ...j, label: j.title.length > 22 ? `${j.title.slice(0, 21)}…` : j.title }));

  return (
    <>
      <PageHeader title="Recruiting overview" subtitle="Live numbers from the pipeline." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Open positions" value={cards.open_positions} hint="Open and not archived" />
        <StatCard label="Active applications" value={cards.active_applications} hint="Not rejected, not yet hired" />
        <StatCard label="Interviews this week" value={cards.interviews_this_week} hint="Scheduled Monday to Sunday" />
        <StatCard label="Hires this month" value={cards.hires_this_month} hint="Moved to Hired this month" />
      </div>
      {alertCount > 0 && (
        <Link to="/alerts" className="mt-4 flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100">
          <span><strong>{alertCount}</strong> {alertCount === 1 ? 'application has' : 'applications have'} been in the same stage for more than 10 days.</span>
          <span className="font-semibold">Review</span>
        </Link>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card p-5" aria-label="Applications by job opening">
          <h2 className="mb-4 font-semibold">Applications by job opening</h2>
          {jobData.length === 0 ? <EmptyState title="No openings yet" /> : (
            <div className="h-72"><ResponsiveContainer>
              <BarChart data={jobData} layout="vertical" margin={{ left: 8, right: 8 }}>
                <CartesianGrid horizontal={false} stroke="#E2E8F0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                <YAxis type="category" dataKey="label" width={130} tick={{ fontSize: 12 }} />
                <Tooltip /><Legend />
                <Bar dataKey="active" name="Active" stackId="a" fill="#2B7A9E" />
                <Bar dataKey="hired" name="Hired" stackId="a" fill="#2F6F5E" />
                <Bar dataKey="rejected" name="Rejected" stackId="a" fill="#C2410C" />
              </BarChart>
            </ResponsiveContainer></div>
          )}
        </section>
        <section className="card p-5" aria-label="Applications by stage">
          <h2 className="mb-4 font-semibold">Applications by pipeline stage</h2>
          <div className="h-72"><ResponsiveContainer>
            <BarChart data={stageData} margin={{ left: -16, right: 8 }}>
              <CartesianGrid vertical={false} stroke="#E2E8F0" />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="count" name="Applications" radius={[4, 4, 0, 0]}>
                {stageData.map((s) => <Cell key={s.stage} fill={STAGE_COLORS[s.stage]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer></div>
        </section>
      </div>
      <section className="card mt-6 p-5" aria-label="Weekly applications">
        <h2 className="mb-1 font-semibold">Applications received per week</h2>
        <p className="mb-4 text-sm text-slate-500">Last 13 weeks (one quarter), week starting Monday</p>
        <div className="h-64"><ResponsiveContainer>
          <LineChart data={weeklyData} margin={{ left: -16, right: 8 }}>
            <CartesianGrid vertical={false} stroke="#E2E8F0" />
            <XAxis dataKey="label" tick={{ fontSize: 12 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
            <Tooltip />
            <Line type="monotone" dataKey="count" name="Applications" stroke="#2F6F5E" strokeWidth={2.5} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer></div>
      </section>
    </>
  );
}

function InterviewerDashboard() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useFetch('/dashboard/interviewer');
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const { counts, upcoming_interviews, awaiting_feedback } = data;
  return (
    <>
      <PageHeader title={`Hello, ${user.name.split(' ')[0]}`} subtitle="Your assigned candidates and upcoming interviews." />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Assigned to me" value={counts.assigned} />
        <StatCard label="Still active" value={counts.active} hint="Not rejected" />
        <StatCard label="Awaiting my feedback" value={awaiting_feedback.length} hint="Interview stage or later" />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card" aria-label="Upcoming interviews">
          <h2 className="border-b border-slate-200 px-5 py-4 font-semibold">My upcoming interviews</h2>
          {upcoming_interviews.length === 0 ? <EmptyState title="Nothing scheduled" hint="Interviews the recruiter schedules with you will show here." /> : (
            <ul className="divide-y divide-slate-100">
              {upcoming_interviews.map((i) => (
                <li key={i.id} className="px-5 py-3 text-sm">
                  <Link to={`/applications/${i.application_id}`} className="font-semibold text-pine-700 hover:underline">{i.candidate_name}</Link>
                  <p className="text-slate-500">{i.job_title} · {fmtDateTime(i.scheduled_at)} · {i.duration_minutes} min{i.location ? ` · ${i.location}` : ''}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card" aria-label="Awaiting feedback">
          <h2 className="border-b border-slate-200 px-5 py-4 font-semibold">Awaiting my feedback</h2>
          {awaiting_feedback.length === 0 ? <EmptyState title="You are all caught up" /> : (
            <ul className="divide-y divide-slate-100">
              {awaiting_feedback.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <div><Link to={`/applications/${a.id}`} className="font-semibold text-pine-700 hover:underline">{a.candidate_name}</Link><p className="text-slate-500">{a.job_title}</p></div>
                  <StageBadge stage={a.stage} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <p className="mt-6 text-sm"><Link className="font-semibold text-pine-700 hover:underline" to="/applications">See all my assignments</Link></p>
    </>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  return user.role === 'recruiter' ? <RecruiterDashboard /> : <InterviewerDashboard />;
}

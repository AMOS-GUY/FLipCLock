import { useMemo, useState } from 'react';
import { Button, ConfirmButton } from '../components/ui/controls';
import { formatHuman } from '../core/duration';
import { formatGoal, goalMet, lastDays, pomodoroCycles, type SessionKind, type SessionRecord } from '../core/stats';
import { useToday } from '../hooks/useToday';
import { historyStore, useHistory } from '../state/history';
import { useSettings } from '../state/settings';

const KIND_LABEL: Record<SessionKind, string> = {
  focus: 'Pomodoro',
  short: 'Short break',
  long: 'Long break',
  timer: 'Timer',
  stopwatch: 'Stopwatch',
};

function GoalRing({ progress }: { progress: number }) {
  const r = 32;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 74 74" aria-hidden="true">
      <circle className="track" cx="37" cy="37" r={r} />
      <circle className="fill" cx="37" cy="37" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - progress)} />
    </svg>
  );
}

const time = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

function HistoryList({ records }: { records: SessionRecord[] }) {
  const [limit, setLimit] = useState(40);
  const sorted = useMemo(() => [...records].sort((a, b) => b.endedAt - a.endedAt), [records]);
  if (!sorted.length) return <div className="empty">No sessions yet. Completed timers and Pomodoro sessions will appear here.</div>;
  return (
    <div role="list" aria-label="Session history">
      {sorted.slice(0, limit).map((r) => (
        <div className="history-row" role="listitem" key={r.id}>
          <div>
            {r.title || KIND_LABEL[r.kind]}
            <span className={`badge${r.completed ? ' done' : ''}`}>{r.completed ? 'Completed' : 'Stopped early'}</span>
            <div className="meta">
              {KIND_LABEL[r.kind]} · {day(r.endedAt)}, {time(r.startedAt)}–{time(r.endedAt)}
              {r.notes ? ` · ${r.notes}` : ''}
            </div>
          </div>
          <div className="dur">
            {formatHuman(r.actualMs)}
            {r.plannedMs > 0 && r.plannedMs !== r.actualMs && <div className="meta">of {formatHuman(r.plannedMs)}</div>}
          </div>
        </div>
      ))}
      {sorted.length > limit && (
        <div style={{ paddingTop: 12 }}>
          <Button className="small" onClick={() => setLimit((l) => l + 60)}>
            Show more
          </Button>
        </div>
      )}
    </div>
  );
}

export function StatsPanel() {
  const { summary, goal, progress, streak, today } = useToday();
  const records = useHistory((s) => s.records);
  const longEvery = useSettings((s) => s.focus.longEvery);
  const week = useMemo(() => lastDays(records, today, 7), [records, today]);
  const maxMs = Math.max(30 * 60_000, ...week.map((d) => d.focusMs));
  const totalWeek = week.reduce((a, d) => a + d.focusMs, 0);

  return (
    <div className="sheet-content full">
      <div className="section-title">Today</div>
      <div className="goal-ring">
        <GoalRing progress={progress} />
        <div>
          <div style={{ fontSize: 22, fontWeight: 600 }}>{Math.round(progress * 100)}%</div>
          <div className="caption-sub" style={{ textAlign: 'left' }}>
            {goal.value > 0 ? `of today's goal · ${formatGoal(goal)}` : 'No daily goal set'}
          </div>
        </div>
      </div>
      <div className="stat-grid">
        <div className="stat">
          <div className="value">{formatHuman(summary.focusMs)}</div>
          <div className="label">Focus time</div>
        </div>
        <div className="stat">
          <div className="value">{summary.focusSessions}</div>
          <div className="label">Sessions completed</div>
        </div>
        <div className="stat">
          <div className="value">{pomodoroCycles(summary, longEvery)}</div>
          <div className="label">Pomodoro cycles</div>
        </div>
        <div className="stat">
          <div className="value">{streak}</div>
          <div className="label">Day goal streak</div>
        </div>
      </div>

      <div className="section-title">Last 7 days · {formatHuman(totalWeek)}</div>
      <div className="week" role="list" aria-label="Focus time per day">
        {week.map((d) => {
          const date = new Date(`${d.day}T12:00:00`);
          return (
            <div key={d.day} className={`week-bar${d.day === today ? ' today' : ''}`} role="listitem" aria-label={`${date.toLocaleDateString(undefined, { weekday: 'long' })}: ${formatHuman(d.focusMs)}`}>
              <div className={`bar${goalMet(d, goal) ? ' met' : ''}`} style={{ height: `${Math.max(2, (d.focusMs / maxMs) * 100)}%` }} title={formatHuman(d.focusMs)} />
              <span className="day">{date.toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
            </div>
          );
        })}
      </div>

      <div className="section-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>History</span>
      </div>
      <HistoryList records={records} />
      {records.length > 0 && (
        <div style={{ paddingTop: 18 }}>
          <ConfirmButton label="Clear history" confirmLabel="Delete all history permanently?" onConfirm={() => historyStore.getState().clear()} />
        </div>
      )}
    </div>
  );
}

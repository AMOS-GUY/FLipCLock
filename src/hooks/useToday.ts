import { useMemo } from 'react';
import { dayKey, goalProgress, goalStreak, summarizeDay } from '../core/stats';
import { useHistory } from '../state/history';
import { useSettings } from '../state/settings';
import { useTick } from './useLive';

export function useTodayKey(): string {
  return useTick((t) => dayKey(t.wall));
}

export function useToday() {
  const today = useTodayKey();
  const records = useHistory((s) => s.records);
  const goal = useSettings((s) => s.focus.goal);
  return useMemo(() => {
    const summary = summarizeDay(records, today);
    return {
      today,
      summary,
      goal,
      progress: goalProgress(summary, goal),
      streak: goalStreak(records, goal, today),
    };
  }, [records, today, goal]);
}

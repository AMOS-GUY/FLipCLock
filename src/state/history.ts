import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import type { SessionRecord } from '../core/stats';
import { loadJSON, saveJSON } from './persist';

const KEY = 'history.v1';
const MAX_RECORDS = 5000;

function isRecord(r: unknown): r is SessionRecord {
  const x = r as SessionRecord;
  return !!x && typeof x.id === 'string' && typeof x.endedAt === 'number' && typeof x.actualMs === 'number';
}

export interface HistoryStore {
  records: SessionRecord[];
  add: (r: Omit<SessionRecord, 'id'>) => SessionRecord;
  remove: (id: string) => void;
  clear: () => void;
}

let seq = 0;
const newId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export const historyStore = createStore<HistoryStore>((set, get) => ({
  records: loadJSON<unknown[]>(KEY, []).filter(isRecord),
  add: (r) => {
    const rec: SessionRecord = { ...r, id: newId() };
    const records = [...get().records, rec];
    set({ records: records.length > MAX_RECORDS ? records.slice(-MAX_RECORDS) : records });
    return rec;
  },
  remove: (id) => set({ records: get().records.filter((r) => r.id !== id) }),
  clear: () => set({ records: [] }),
}));

historyStore.subscribe((s, prev) => {
  if (s.records !== prev.records) saveJSON(KEY, s.records);
});

export const useHistory = <T,>(sel: (s: HistoryStore) => T) => useStore(historyStore, sel);

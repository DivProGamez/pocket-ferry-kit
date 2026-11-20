/**
 * Field Notes AppDefinition (Opus): the same kit as Tool Library, a different domain.
 * (Replaces Kiro's Spec 1 placeholder App.tsx; original kept in the pre-Opus checkpoint.)
 */

import { AlertTriangle, CalendarDays, FileText, GitMerge, NotebookPen, Package } from 'lucide-react';
import type { FerryEvent } from '@pocket-ferry/ferry-core';
import type { AppDefinition } from '@pocket-ferry/ferry-ui';
import { fieldNotesConfig, newNoteId, viewNote } from './domain/notes.js';
import type { NotesState, NoteValues } from './domain/notes.js';
import { NewNoteScreen, NoteConflict, NoteDetailScreen, NotesDemoPane, NotesListScreen } from './screens.js';

const SIBLING_URL = (import.meta.env['VITE_SIBLING_URL'] as string | undefined) ?? '../tool-library/';

function describe(e: FerryEvent, s: NotesState): string {
  const p = e.payload as Record<string, unknown>;
  const title = (id: unknown) => {
    const n = s.notes[String(id)];
    return n ? `“${viewNote(n).values.title}”` : 'a note';
  };
  switch (e.type) {
    case 'note/create':
      return `New note “${(p['values'] as NoteValues | undefined)?.title ?? '?'}”`;
    case 'note/edit':
      return `Edit ${String(p['field'])} of ${title(p['noteId'])}`;
    case 'note/delete':
      return `Delete ${title(p['noteId'])}`;
    case 'ferry/resolve':
      return `Decision on ${title(String(p['entity'] ?? '').split('#')[0])}: “${String(p['note'] ?? '')}”`;
    default:
      return e.type;
  }
}

const FIXTURE_NOTES: NoteValues[] = [
  { title: 'Heron at the weir', body: 'Two adults fishing below the weir.\n- calm water\n- light rain', category: 'Wildlife', count: 2, tags: 'river, birds' },
  { title: 'Pump #2 check', body: 'Site condition is stable. **Minor maintenance** needed on pump #2.', category: 'Site check', count: null, tags: 'pump-2' },
  { title: 'Marsh A survey', body: 'Reed growth dense on the east edge. Water level _lower_ than last week.', category: 'Observation', count: null, tags: 'marsh-a' },
  { title: 'Handover — week 47', body: '- Gate code unchanged\n- Spare batteries in the blue box', category: 'Handover', count: null, tags: 'handover' },
];

export const fieldNotesApp: AppDefinition<NotesState> = {
  key: 'field-notes',
  name: 'Field Notes',
  tagline: 'Observations that sync without signal',
  description: 'A field notebook that merges edits from several devices.',
  icon: NotebookPen,
  config: fieldNotesConfig,
  nav: { path: '/notes', label: 'Field Notes', icon: NotebookPen, description: 'Capture observations and merge edits from several devices.' },
  sibling: { label: 'Tool Library', href: SIBLING_URL, icon: Package, description: 'Lend shared tools offline — the same kit, reused.' },
  routes: [
    { pattern: '/notes', title: 'Field Notes', render: (_p, q) => <NotesListScreen query={q} key={q.toString()} /> },
    { pattern: '/notes/new', title: 'New Note', render: () => <NewNoteScreen /> },
    { pattern: '/notes/:id', title: 'Note', render: (p) => <NoteDetailScreen id={p['id']!} key={p['id']} /> },
  ],
  searchPath: (q) => `/notes?q=${encodeURIComponent(q)}`,
  searchPlaceholder: 'Search notes…',
  homeStats: (s, ferry) => {
    const views = Object.values(s.notes).map((n) => viewNote(n)).filter((v) => !v.deleted);
    const today = new Date().toDateString();
    return [
      { label: 'Notes', value: views.length, icon: FileText, tone: 'accent' },
      { label: 'Updated today', value: views.filter((v) => new Date(v.updatedAt).toDateString() === today).length, icon: CalendarDays, tone: 'success' },
      { label: 'Merged from devices', value: views.filter((v) => v.merged).length, icon: GitMerge, tone: 'violet' },
      { label: 'Conflicts', value: ferry.getConflicts().length, icon: AlertTriangle, tone: ferry.getConflicts().length ? 'warning' : 'neutral' },
    ];
  },
  describeEvent: describe,
  conflictTitle: (c, s) => {
    const n = s.notes[c.entity.split('#')[0] ?? ''];
    return n ? viewNote(n).values.title : 'Unknown note';
  },
  conflictSentence: () => 'Changed on two devices while they were apart.',
  renderConflict: (c, onDone) => <NoteConflict conflict={c} onDone={onDone} />,
  renderDemoPane: (ferry) => <NotesDemoPane ferry={ferry} />,
  demo: {
    fixtureLabel: 'Fixture N1 — 4 sample field notes',
    async seed(ferry) {
      for (const v of FIXTURE_NOTES) {
        if (Object.values(ferry.getState().notes).some((n) => n.create.payload.values.title === v.title)) continue;
        await ferry.commit('note/create', { noteId: newNoteId(), values: v });
      }
    },
    async createConflict(a, b) {
      let setup = '';
      if (Object.keys(a.getState().notes).length === 0) await fieldNotesApp.demo.seed(a);
      if (Object.keys(b.getState().notes).length === 0) {
        await b.import(a.exportFor(b.hello()).bytes);
        setup = ' Setup copied the fixture notes A→B as a bundle (no QR).';
      }
      const shared = Object.values(a.getState().notes).find((n) => b.getState().notes[n.id] && !viewNote(n).deleted);
      if (!shared) throw new Error('No note exists on both devices.');
      const v = viewNote(shared).values;
      await a.commit('note/edit', { noteId: shared.id, field: 'count', value: (v.count ?? 0) + 1 });
      await b.commit('note/edit', { noteId: shared.id, field: 'count', value: (v.count ?? 0) + 2 });
      await b.commit('note/edit', { noteId: shared.id, field: 'tags', value: `${v.tags}, rechecked` });
      return `“${v.title}”: count changed to different values on A and B (conflict), tags changed only on B (will merge).${setup}`;
    },
  },
};

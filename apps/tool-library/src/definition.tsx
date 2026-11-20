/**
 * Tool Library AppDefinition (Opus): wires the pure domain to the shared kit UI.
 * (Replaces Kiro's Spec 1 placeholder App.tsx; the original is in the
 * pre-Opus checkpoint archive and described in docs/OPUS-IMPLEMENTATION-REPORT.md.)
 */

import { AlertTriangle, CheckCircle2, NotebookPen, Package, User, Wrench } from 'lucide-react';
import type { FerryEvent } from '@pocket-ferry/ferry-core';
import type { AppDefinition } from '@pocket-ferry/ferry-ui';
import { checkCanLend, loanStatus, newId, toolLibraryConfig } from './domain/tools.js';
import type { ToolState } from './domain/tools.js';
import { InventoryScreen, ToolConflict, ToolDemoPane, ToolDetailScreen } from './screens.js';

const SIBLING_URL = (import.meta.env['VITE_SIBLING_URL'] as string | undefined) ?? '../field-notes/';

export function describeToolEvent(e: FerryEvent, s: ToolState): string {
  const p = e.payload as Record<string, unknown>;
  const tool = (id: unknown) => s.tools[String(id)]?.name ?? 'a tool';
  switch (e.type) {
    case 'tool/add':
      return `Add tool “${(p['fields'] as { name?: string })?.name ?? '?'}”`;
    case 'tool/edit':
      return `Edit ${tool(p['toolId'])}`;
    case 'tool/retire':
      return `Retire ${tool(p['toolId'])}`;
    case 'borrower/add':
      return `Add borrower ${String(p['name'])}`;
    case 'loan/lend':
      return `Lend ${tool(p['toolId'])} to ${s.borrowers[String(p['borrowerId'])]?.name ?? 'a borrower'}`;
    case 'loan/return':
      return `Return ${tool(p['toolId'])}`;
    case 'ferry/resolve':
      return `Decision on ${tool(p['entity'])}: “${String(p['note'] ?? '')}”`;
    default:
      return e.type;
  }
}

/** Deterministic fixture set (labelled in the UI as fixtures). */
const FIXTURE_TOOLS = [
  { name: 'Cordless drill XR-18', category: 'Power', serial: 'XR-18', location: 'Shed, shelf 1' },
  { name: 'Circular saw CS-200', category: 'Power', serial: 'CS-200', location: 'Shed, shelf 1' },
  { name: 'Laser level LL-90', category: 'Measuring', serial: 'LL-90', location: 'Cabinet B' },
  { name: 'Hedge trimmer', category: 'Garden', serial: 'HT-3', location: 'Garden store' },
  { name: 'Claw hammer', category: 'Hand', serial: '', location: 'Pegboard' },
  { name: 'Safety goggles (pair)', category: 'Safety', serial: '', location: 'Cabinet A' },
] as const;
const FIXTURE_BORROWERS = ['Sam', 'Priya', 'Li'];

export const toolLibraryApp: AppDefinition<ToolState> = {
  key: 'tool-library',
  name: 'Tool Library',
  tagline: 'Workshop tool lending that works offline',
  description: 'Shared tool inventory and loans for a workshop, allotment or makerspace.',
  icon: Wrench,
  config: toolLibraryConfig,
  nav: { path: '/tools', label: 'Tool Library', icon: Package, description: 'Inventory, loans and returns for shared tools.' },
  sibling: { label: 'Field Notes', href: SIBLING_URL, icon: NotebookPen, description: 'Capture and sync field observations — the same kit, reused.' },
  routes: [
    { pattern: '/tools', title: 'Tool Library', render: (_p, q) => <InventoryScreen query={q} key={q.toString()} /> },
    { pattern: '/tools/:id', title: 'Tool', render: (p) => <ToolDetailScreen id={p['id']!} key={p['id']} /> },
  ],
  searchPath: (q) => `/tools?q=${encodeURIComponent(q)}`,
  searchPlaceholder: 'Search tools…',
  homeStats: (s, ferry) => {
    const ents = new Set(ferry.getConflicts().map((c) => c.entity));
    const tools = Object.values(s.tools).filter((t) => !t.retired);
    const k = tools.map((t) => loanStatus(t, ents).kind);
    return [
      { label: 'Tools', value: tools.length, icon: Package, tone: 'accent' },
      { label: 'Available', value: k.filter((x) => x === 'available').length, icon: CheckCircle2, tone: 'success' },
      { label: 'On loan', value: k.filter((x) => x === 'on-loan').length, icon: User, tone: 'violet' },
      { label: 'Conflicts', value: ferry.getConflicts().length, icon: AlertTriangle, tone: ferry.getConflicts().length ? 'warning' : 'neutral' },
    ];
  },
  describeEvent: describeToolEvent,
  conflictTitle: (c, s) => s.tools[c.entity]?.name ?? 'Unknown tool',
  conflictSentence: (c, s) => `${s.tools[c.entity]?.name ?? 'A tool'} was lent twice while devices were apart.`,
  renderConflict: (c, onDone) => <ToolConflict conflict={c} onDone={onDone} />,
  renderDemoPane: (ferry) => <ToolDemoPane ferry={ferry} />,
  demo: {
    fixtureLabel: 'Fixture T1 — 6 sample tools, 3 borrowers (Sam, Priya, Li)',
    async seed(ferry) {
      for (const t of FIXTURE_TOOLS) {
        if (Object.values(ferry.getState().tools).some((x) => x.name === t.name)) continue;
        await ferry.commit('tool/add', { toolId: newId('tool'), fields: { ...t, notes: 'Fixture T1' } });
      }
      for (const b of FIXTURE_BORROWERS) {
        if (Object.values(ferry.getState().borrowers).some((x) => x.name === b)) continue;
        await ferry.commit('borrower/add', { borrowerId: newId('bor'), name: b, contact: '' });
      }
    },
    async createConflict(a, b) {
      let setup = '';
      if (Object.keys(a.getState().tools).length === 0) await toolLibraryApp.demo.seed(a);
      // Device B must know the tool first. Disclosed in the UI: this setup copy
      // uses the bundle format directly (no QR); the conflict itself is two offline lends.
      if (Object.keys(b.getState().tools).length === 0) {
        await b.import(a.exportFor(b.hello()).bytes);
        setup = ' Setup copied the fixture library A→B as a bundle (no QR).';
      }
      const ents = (f: typeof a) => new Set(f.getConflicts().map((c) => c.entity));
      const sa = a.getState();
      const tool = Object.values(sa.tools).find((t) => {
        try {
          checkCanLend(sa, t.id, ents(a));
          checkCanLend(b.getState(), t.id, ents(b));
          return true;
        } catch {
          return false;
        }
      });
      if (!tool) throw new Error('No tool is available on both devices.');
      const [x, y] = Object.values(sa.borrowers);
      if (!x || !y) throw new Error('Need two borrowers.');
      await a.commit('loan/lend', { toolId: tool.id, borrowerId: x.id, loanId: newId('loan'), due: '', purpose: 'Demo — lent on device A' });
      await b.commit('loan/lend', { toolId: tool.id, borrowerId: y.id, loanId: newId('loan'), due: '', purpose: 'Demo — lent on device B' });
      return `${tool.name}: lent to ${x.name} on A and to ${y.name} on B. Now send A→B to reveal the conflict.${setup}`;
    },
  },
};

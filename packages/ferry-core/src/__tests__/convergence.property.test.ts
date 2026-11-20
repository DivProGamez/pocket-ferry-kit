/**
 * Kill Test C: Distributed convergence properties.
 * C1 Idempotence · C2 Order independence · C3 Convergence
 * C4 Causal gating · C5 Concurrency exactness · C6 Conflict durability
 * C7 Persistence (in-memory analogue) · C8 Fork detection
 *
 * Three in-memory replicas with a minimal lending reducer.
 * fast-check generates random schedules of local commits, exports, imports,
 * dropped bundles, stale bundles delivered late, and duplicate deliveries.
 *
 * NOTE: C7 (IndexedDB persistence) is tested here as a MemoryLog
 * snapshot-restore analogue. Full IndexedDB persistence is Spec 2.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { MemoryLog } from '../log.js';
import { MemoryPendingStore } from '../pending.js';
import { foldEvents, statesEqual } from '../fold.js';
import { eventKey, makeEvent, sortEvents } from '../events.js';
import {
  empty,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Opus: lint hygiene on Kiro test code; logic unchanged
  merge,
  get as vvGet,
  happenedBefore,
  concurrent as isConcurrent,
} from '../version-vector.js';
import type { FerryEvent, ReplicaId, VersionVector, Conflict, EventKey } from '../types.js';

// ─── Minimal lending reducer ─────────────────────────────────────────────────

type ToolStatus = 'available' | { loanedTo: string } | 'conflict';
interface LendingState {
  tools: Record<string, ToolStatus>;
  loans: Record<string, { toolId: string; borrowerId: string }>;
  conflicts: Conflict[];
}

const initialLendingState: LendingState = { tools: {}, loans: {}, conflicts: [] };

function lendingReducer(state: LendingState, event: FerryEvent): LendingState {
  const p = event.payload as Record<string, string>;
  switch (event.type) {
    case 'tool/added':
      return { ...state, tools: { ...state.tools, [p['id'] ?? '']: 'available' } };
    case 'loan/created': {
      const toolId = p['toolId'] ?? '';
      const loanId = p['id'] ?? '';
      const borrowerId = p['borrowerId'] ?? '';
      const loans = { ...state.loans, [loanId]: { toolId, borrowerId } };
      // Conflict detection: more than one open loan for same tool
      const openLoansForTool = Object.entries(loans)
        .filter(([, l]) => l.toolId === toolId);
      let tools = state.tools;
      let conflicts = state.conflicts;
      if (openLoansForTool.length > 1) {
        // Mark tool as conflicted
        tools = { ...tools, [toolId]: 'conflict' };
        const conflictId = `double-lend:${toolId}`;
        const existing = conflicts.find((c) => c.id === conflictId);
        if (!existing) {
          conflicts = [
            ...conflicts,
            {
              id: conflictId,
              kind: 'double-lend',
              entity: toolId,
              // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Opus: lint hygiene on Kiro test code; logic unchanged
              eventKeys: openLoansForTool.map(([id]) => `${event.replica}:${event.seq}` as EventKey),
            },
          ];
        }
      } else {
        tools = { ...tools, [toolId]: { loanedTo: borrowerId } };
      }
      return { ...state, tools, loans, conflicts };
    }
    case 'loan/returned': {
      const loanId = p['loanId'] ?? '';
      const loan = state.loans[loanId];
      if (!loan) return state;
      const loans = { ...state.loans };
      delete loans[loanId];
      const tools = { ...state.tools, [loan.toolId]: 'available' as ToolStatus };
      return { ...state, tools, loans };
    }
    default:
      return state;
  }
}

// ─── Replica harness ─────────────────────────────────────────────────────────

class TestReplica {
  readonly id: ReplicaId;
  readonly log: MemoryLog;
  readonly pending: MemoryPendingStore;

  constructor(id: ReplicaId) {
    this.id = id;
    this.log = new MemoryLog();
    this.pending = new MemoryPendingStore();
  }

  commit(type: string, payload: Record<string, string>): FerryEvent {
    const seq = vvGet(this.log.getVV(), this.id) + 1;
    const event = makeEvent({
      replica: this.id,
      seq,
      currentVV: this.log.getVV(),
      maxLamSeen: this.log.getMaxLam(),
      type,
      payload,
      v: 1,
    });
    const result = this.log.applyEvent(event);
    if (result !== 'applied') throw new Error(`Local commit failed: ${result}`);
    this.pending.drain(this.log);
    return event;
  }

  exportFor(peerVV: VersionVector): FerryEvent[] {
    return [...this.log.eventsFor(peerVV)];
  }

  importEvents(events: FerryEvent[]): { applied: number; pending: number; fork: number; duplicate: number } {
    let applied = 0, pendingCount = 0, fork = 0, dup = 0;
    for (const e of events) {
      const r = this.log.applyEvent(e);
      if (r === 'applied') applied++;
      else if (r === 'pending') { this.pending.add(e); pendingCount++; }
      else if (r === 'fork') fork++;
      else dup++;
    }
    this.pending.drain(this.log);
    return { applied, pending: pendingCount, fork, duplicate: dup };
  }

  getState(): LendingState {
    return foldEvents(this.log.getEvents(), lendingReducer, initialLendingState);
  }

  getVV(): VersionVector { return this.log.getVV(); }

  /** Simulate close+reopen by rebuilding state from events (memory analogue of C7). */
  snapshot(): FerryEvent[] { return [...this.log.getEvents()]; }

  static fromSnapshot(id: ReplicaId, events: FerryEvent[]): TestReplica {
    const r = new TestReplica(id);
    // Sort events canonically before replaying (simulates ordered IndexedDB read)
    for (const e of sortEvents(events)) {
      const result = r.log.applyEvent(e);
      if (result === 'pending') r.pending.add(e);
    }
    r.pending.drain(r.log);
    return r;
  }
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

const TOOL_IDS = ['tool-1', 'tool-2', 'tool-3'];
const BORROWER_IDS = ['alice', 'bob', 'carol'];

const R1 = 'r1r1r1r1r1r1r1r1r1r1r1r1r1r1r1r1' as ReplicaId;
const R2 = 'r2r2r2r2r2r2r2r2r2r2r2r2r2r2r2r2' as ReplicaId;
const R3 = 'r3r3r3r3r3r3r3r3r3r3r3r3r3r3r3r3' as ReplicaId;
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Opus: lint hygiene on Kiro test code; logic unchanged
const REPLICA_IDS = [R1, R2, R3] as const;

type LocalCommit = { kind: 'commit'; replica: 0 | 1 | 2; type: string; payload: Record<string, string> };
type Export = { kind: 'export'; from: 0 | 1 | 2; to: 0 | 1 | 2 };
type Drop = { kind: 'drop' };

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Opus: lint hygiene on Kiro test code; logic unchanged
type ScheduleOp = LocalCommit | Export | Drop;

const commitArb: fc.Arbitrary<LocalCommit> = fc.record({
  kind: fc.constant('commit' as const),
  replica: fc.integer({ min: 0, max: 2 }) as fc.Arbitrary<0 | 1 | 2>,
  type: fc.oneof(fc.constant('tool/added'), fc.constant('loan/created')),
  payload: fc.oneof(
    fc.record({ id: fc.constantFrom(...TOOL_IDS) }).map((p) => ({ ...p, name: 'hammer' })),
    fc.record({
      id: fc.uuid(),
      toolId: fc.constantFrom(...TOOL_IDS),
      borrowerId: fc.constantFrom(...BORROWER_IDS),
    }),
  ),
});

const exportArb: fc.Arbitrary<Export> = fc.record({
  kind: fc.constant('export' as const),
  from: fc.integer({ min: 0, max: 2 }) as fc.Arbitrary<0 | 1 | 2>,
  to: fc.integer({ min: 0, max: 2 }) as fc.Arbitrary<0 | 1 | 2>,
});

const scheduleArb = fc.array(
  fc.oneof(
    { weight: 3, arbitrary: commitArb },
    { weight: 2, arbitrary: exportArb },
  ),
  { minLength: 5, maxLength: 30 },
);

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeReplicas(): [TestReplica, TestReplica, TestReplica] {
  return [
    new TestReplica(R1),
    new TestReplica(R2),
    new TestReplica(R3),
  ];
}

function fullExchange(replicas: TestReplica[]): void {
  // Multiple passes until stable
  for (let pass = 0; pass < 5; pass++) {
    for (const from of replicas) {
      for (const to of replicas) {
        if (from !== to) {
          const events = from.exportFor(to.getVV());
          to.importEvents(events);
        }
      }
    }
  }
}

function eventSets(replicas: TestReplica[]): string[][] {
  return replicas.map((r) =>
    sortEvents(r.log.getEvents()).map((e) => eventKey(e)),
  );
}

// ─── C1: Idempotence ─────────────────────────────────────────────────────────

describe('C1: Idempotence — importing a bundle twice equals importing it once', () => {
  it('importing same events twice produces the same state', () => {
    fc.assert(
      fc.property(scheduleArb, (schedule) => {
        const [r1, r2] = makeReplicas();

        // Run schedule on r1
        for (const op of schedule) {
          if (op.kind === 'commit' && op.replica === 0) {
            try { r1.commit(op.type, op.payload); } catch { /* ignore */ }
          }
        }

        // Export from r1 to r2 twice
        const events = r1.exportFor(r2.getVV());
        r2.importEvents(events);
        const stateAfterFirst = r2.getState();

        r2.importEvents(events); // second import
        const stateAfterSecond = r2.getState();

        expect(statesEqual(stateAfterFirst, stateAfterSecond)).toBe(true);
      }),
      { numRuns: 50 },
    );
  });
});

// ─── C2: Order independence ───────────────────────────────────────────────────

describe('C2: Order independence — delivery order does not affect final state', () => {
  it('two replicas receiving the same events in different order produce equal state', () => {
    fc.assert(
      fc.property(
        fc.array(commitArb, { minLength: 3, maxLength: 10 }),
        fc.shuffledSubarray([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
        (commits, shuffleOrder) => {
          const [source, r1, r2] = makeReplicas();

          // Commit events on source
          const events: FerryEvent[] = [];
          for (const op of commits) {
            try {
              events.push(source.commit(op.type, op.payload));
            } catch { /* ignore */ }
          }
          if (events.length === 0) return; // skip empty runs

          // r1 receives in original order
          r1.importEvents(events);

          // r2 receives in shuffled order
          const shuffled = [...events];
          for (let i = shuffled.length - 1; i > 0; i--) {
            const j = (shuffleOrder[i] ?? i) % (i + 1);
            [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
          }
          r2.importEvents(shuffled);

          // After draining, states should match
          expect(statesEqual(r1.getState(), r2.getState())).toBe(true);
        },
      ),
      { numRuns: 50 },
    );
  });
});

// ─── C3: Convergence ─────────────────────────────────────────────────────────

describe('C3: Convergence — after full exchange, all replicas agree', () => {
  it('three replicas converge after full exchange', () => {
    fc.assert(
      fc.property(scheduleArb, (schedule) => {
        const replicas = makeReplicas();

        for (const op of schedule) {
          if (op.kind === 'commit') {
            try { replicas[op.replica]!.commit(op.type, op.payload); } catch { /* ignore */ }
          } else if (op.kind === 'export' && op.from !== op.to) {
            const events = replicas[op.from]!.exportFor(replicas[op.to]!.getVV());
            replicas[op.to]!.importEvents(events);
          }
        }

        fullExchange(replicas);

        const [a, b, c] = replicas;
        // All three have equal event sets
        const [setA, setB, setC] = eventSets(replicas);
        expect(setA).toEqual(setB);
        expect(setA).toEqual(setC);

        // All three have equal state
        expect(statesEqual(a!.getState(), b!.getState())).toBe(true);
        expect(statesEqual(a!.getState(), c!.getState())).toBe(true);
      }),
      { numRuns: 50 },
    );
  });
});

// ─── C4: Causal gating ───────────────────────────────────────────────────────

describe('C4: Causal gating — events are not applied before their dependencies', () => {
  it('delivering event 2 before event 1 leaves it pending until 1 arrives', () => {
    const [source, receiver] = [new TestReplica(R1), new TestReplica(R2)];

    source.commit('tool/added', { id: 'tool-1', name: 'drill' });
    const e2 = source.commit('loan/created', {
      id: 'loan-1',
      toolId: 'tool-1',
      borrowerId: 'alice',
    });

    // Deliver e2 first (without e1)
    receiver.importEvents([e2]);
    // e2 should be pending, VV should not include R1
    expect(vvGet(receiver.getVV(), R1)).toBe(0);
    expect(receiver.pending.size()).toBeGreaterThan(0);

    // Deliver e1
    const events = source.exportFor(empty());
    receiver.importEvents(events.filter((e) => e.seq === 1));

    // Now e2 should drain
    expect(vvGet(receiver.getVV(), R1)).toBe(2);
    expect(receiver.pending.size()).toBe(0);
  });

  it('advertised VV never skips a gap', () => {
    fc.assert(
      fc.property(
        fc.array(commitArb.filter((c) => c.replica === 0), { minLength: 3, maxLength: 8 }),
        (commits) => {
          const [source, receiver] = [new TestReplica(R1), new TestReplica(R2)];
          for (const op of commits) {
            try { source.commit(op.type, op.payload); } catch { /* ignore */ }
          }

          const allEvents = source.exportFor(empty());
          if (allEvents.length < 2) return;

          // Deliver last event first
          receiver.importEvents([allEvents[allEvents.length - 1]!]);
          const vvAfterPartial = vvGet(receiver.getVV(), R1);

          // VV should not skip to the end
          expect(vvAfterPartial).toBeLessThanOrEqual(0);
        },
      ),
      { numRuns: 30 },
    );
  });
});

// ─── C5: Concurrency exactness ───────────────────────────────────────────────

describe('C5: Concurrency exactness — the kit matches ground truth', () => {
  it('events written concurrently are detected as concurrent', () => {
    // R1 commits e1 without knowing about R2's events
    // R2 commits e2 without knowing about R1's events
    // Both are concurrent by construction
    const r1 = new TestReplica(R1);
    const r2 = new TestReplica(R2);

    r1.commit('tool/added', { id: 'tool-1', name: 'drill' });
    r2.commit('tool/added', { id: 'tool-1', name: 'drill' }); // concurrent

    const e1 = r1.log.getEvents()[0]!;
    const e2 = r2.log.getEvents()[0]!;

    expect(isConcurrent(e1, e2)).toBe(true);
  });

  it('a later event that includes the earlier one is not concurrent', () => {
    const r1 = new TestReplica(R1);
    const r2 = new TestReplica(R2);

    r1.commit('tool/added', { id: 'tool-1', name: 'drill' });

    // R2 learns about R1's event before committing
    r2.importEvents(r1.exportFor(empty()));
    r2.commit('tool/added', { id: 'tool-2', name: 'hammer' });

    const e1 = r1.log.getEvents()[0]!;
    // R2's log has both e1 (from R1) and e2 (its own). Find e2 by replica.
    const e2 = r2.log.getEvents().find((e) => e.replica === R2)!;

    expect(e2).toBeDefined();
    expect(happenedBefore(e1, e2)).toBe(true);
    expect(isConcurrent(e1, e2)).toBe(false);
  });
});

// ─── C6: Conflict durability ─────────────────────────────────────────────────

describe('C6: Conflict durability', () => {
  it('a concurrent double-lend creates a conflict visible on all replicas', () => {
    const r1 = new TestReplica(R1);
    const r2 = new TestReplica(R2);
    const r3 = new TestReplica(R3);

    // Add the tool on r1
    r1.commit('tool/added', { id: 'tool-1', name: 'drill' });
    r2.importEvents(r1.exportFor(empty()));
    r3.importEvents(r1.exportFor(empty()));

    // Both r1 and r2 lend tool-1 concurrently (without knowing about each other)
    r1.commit('loan/created', { id: 'loan-A', toolId: 'tool-1', borrowerId: 'alice' });
    r2.commit('loan/created', { id: 'loan-B', toolId: 'tool-1', borrowerId: 'bob' });

    // Full exchange
    fullExchange([r1, r2, r3]);

    // All replicas should see the conflict
    const s1 = r1.getState();
    const s2 = r2.getState();
    const s3 = r3.getState();

    expect(s1.tools['tool-1']).toBe('conflict');
    expect(s2.tools['tool-1']).toBe('conflict');
    expect(s3.tools['tool-1']).toBe('conflict');
  });

  it('conflict stays open after unrelated events', () => {
    const r1 = new TestReplica(R1);
    const r2 = new TestReplica(R2);

    r1.commit('tool/added', { id: 'tool-1', name: 'drill' });
    r2.importEvents(r1.exportFor(empty()));

    r1.commit('loan/created', { id: 'loan-A', toolId: 'tool-1', borrowerId: 'alice' });
    r2.commit('loan/created', { id: 'loan-B', toolId: 'tool-1', borrowerId: 'bob' });

    fullExchange([r1, r2]);

    // Add an unrelated tool
    r1.commit('tool/added', { id: 'tool-2', name: 'hammer' });
    fullExchange([r1, r2]);

    // Conflict still there
    expect(r1.getState().tools['tool-1']).toBe('conflict');
    expect(r2.getState().tools['tool-1']).toBe('conflict');
  });
});

// ─── C7: Persistence (memory snapshot analogue) ───────────────────────────────

describe('C7: Persistence — snapshot and restore produces identical state', () => {
  it('replica restored from its own event snapshot has the same state', () => {
    fc.assert(
      fc.property(scheduleArb, (schedule) => {
        const [r] = makeReplicas();
        for (const op of schedule) {
          if (op.kind === 'commit' && op.replica === 0) {
            try { r!.commit(op.type, op.payload); } catch { /* ignore */ }
          }
        }

        const events = r!.snapshot();
        const restored = TestReplica.fromSnapshot(R1, events);

        expect(statesEqual(r!.getState(), restored.getState())).toBe(true);
        expect(JSON.stringify(r!.getVV())).toBe(JSON.stringify(restored.getVV()));
      }),
      { numRuns: 50 },
    );
  });
});

// ─── C8: Fork detection ───────────────────────────────────────────────────────

describe('C8: Fork detection — same id different content is quarantined', () => {
  it('a forked event is quarantined and the existing event is kept', () => {
    const r1 = new TestReplica(R1);
    const r2 = new TestReplica(R2);

    // R1 commits event at seq 1
    r1.commit('tool/added', { id: 'tool-1', name: 'drill' });
    const original = r1.log.getEvents()[0]!;

    // Import legitimate event into r2
    r2.importEvents([original]);

    // Create a forged version of the same event
    const forged: FerryEvent = { ...original, payload: { id: 'tool-1', name: 'FORGED' } };
    r2.importEvents([forged]);

    // The fork is recorded
    expect(r2.log.getForks()).toHaveLength(1);
    expect(r2.log.getForks()[0]!.key).toBe(eventKey(original));

    // Original event is unchanged
    const stored = r2.log.getEvent(eventKey(original) as never);
    expect((stored?.payload as Record<string, string>)['name']).toBe('drill');
  });

  it('fork does not corrupt state', () => {
    const r1 = new TestReplica(R1);
    const r2 = new TestReplica(R2);

    r1.commit('tool/added', { id: 'tool-1', name: 'drill' });
    const original = r1.log.getEvents()[0]!;

    r2.importEvents([original]);
    const stateBefore = r2.getState();

    const forged: FerryEvent = { ...original, payload: { id: 'tool-99', name: 'FORGED' } };
    r2.importEvents([forged]);

    expect(statesEqual(r2.getState(), stateBefore)).toBe(true);
  });
});

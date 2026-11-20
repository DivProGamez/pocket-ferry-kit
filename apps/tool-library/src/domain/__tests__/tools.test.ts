/**
 * Tool Library domain + kit integration tests (Opus).
 * Real createFerry replicas, real conflict rule; optional real QR pixel transport.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { createFerry, MemoryStorage, createMemoryBacking, statesEqual, eventKey } from '@pocket-ferry/ferry-core';
import type { Ferry, MemoryBacking } from '@pocket-ferry/ferry-core';
import {
  createSender,
  createReceiver,
  packPayload,
  unpackPayload,
  encodeToMatrix,
  rasteriseMatrix,
  PureJsDecoder,
  PROFILE_FAST,
} from '@pocket-ferry/ferry-transport-qr';
import {
  toolLibraryConfig,
  loanStatus,
  checkCanLend,
  checkCanReturn,
  DomainError,
  describeDoubleLend,
} from '../tools.js';
import type { ToolState } from '../tools.js';

type R = Ferry<ToolState>;

const open = (backing?: MemoryBacking) => createFerry(toolLibraryConfig, new MemoryStorage(backing));
const conflictEntities = (r: R) => new Set(r.getConflicts().map((c) => c.entity));

async function addTool(r: R, toolId: string, name = toolId) {
  await r.commit('tool/add', { toolId, fields: { name, category: 'Power', serial: '', location: 'Shed', notes: '' } });
}
async function addBorrower(r: R, borrowerId: string, name = borrowerId) {
  await r.commit('borrower/add', { borrowerId, name, contact: '' });
}
async function lend(r: R, toolId: string, borrowerId: string, loanId: string) {
  checkCanLend(r.getState(), toolId, conflictEntities(r));
  await r.commit('loan/lend', { toolId, borrowerId, loanId, due: '2026-11-30', purpose: 'test' });
}
async function giveBack(r: R, toolId: string) {
  const l = checkCanReturn(r.getState(), toolId, conflictEntities(r));
  await r.commit('loan/return', { toolId, loanId: l.payload.loanId, condition: 'good', note: '' });
}
async function sync(from: R, to: R) {
  return to.import(from.exportFor(to.hello()).bytes);
}

/** Bundle → envelope → animated QR frames → RGBA pixels → decode → receiver → import. */
const decoder = new PureJsDecoder();
async function syncOverQrPixels(from: R, to: R) {
  const { bytes } = from.exportFor(to.hello());
  const packed = await packPayload(bytes);
  const sender = await createSender(packed.envelope, PROFILE_FAST);
  const receiver = createReceiver('base45');
  for (let i = 0; i < sender.getState().sourceBlockCount * 3; i++) {
    const text = await sender.nextFrame();
    const res = decoder.decodeImageSync(rasteriseMatrix(encodeToMatrix(text, 'M'), 3, 4));
    if (!res.ok) throw new Error('decode failed');
    const { status } = await receiver.addFrame(res.text);
    if (status.kind === 'complete') return to.import(await unpackPayload(status.payload));
    if (status.kind === 'error') throw new Error(status.reason);
  }
  throw new Error('transfer did not complete');
}

describe('Tool Library: local lending rules', () => {
  it('lend → on loan; lending again is blocked; return → available', async () => {
    const a = await open();
    await addTool(a, 'tool-drill', 'Cordless drill');
    await addBorrower(a, 'bor-sam', 'Sam');
    await addBorrower(a, 'bor-priya', 'Priya');
    await lend(a, 'tool-drill', 'bor-sam', 'loan-1');
    const s = loanStatus(a.getState().tools['tool-drill']!);
    expect(s.kind).toBe('on-loan');
    await expect(lend(a, 'tool-drill', 'bor-priya', 'loan-2')).rejects.toThrow(DomainError);
    await expect(lend(a, 'tool-drill', 'bor-priya', 'loan-2')).rejects.toThrow(/Already on loan to Sam/);
    await giveBack(a, 'tool-drill');
    expect(loanStatus(a.getState().tools['tool-drill']!).kind).toBe('available');
    await lend(a, 'tool-drill', 'bor-priya', 'loan-2');
    expect(loanStatus(a.getState().tools['tool-drill']!).kind).toBe('on-loan');
  });

  it('rejects invalid tools at commit time (validation)', async () => {
    const a = await open();
    await expect(a.commit('tool/add', { toolId: 'tool-x', fields: { name: '', category: 'Power', serial: '', location: '', notes: '' } })).rejects.toThrow(/name/);
    await expect(a.commit('tool/add', { toolId: 'tool-x', fields: { name: 'Saw', category: 'Spaceship', serial: '', location: '', notes: '' } })).rejects.toThrow(/category/);
  });
});

describe('Tool Library: double-lend conflict across devices (C6)', () => {
  async function setup() {
    const a = await open();
    const b = await open();
    const c = await open();
    await addTool(a, 'tool-drill', 'Cordless drill');
    await addBorrower(a, 'bor-sam', 'Sam');
    await addBorrower(a, 'bor-priya', 'Priya');
    await addBorrower(a, 'bor-li', 'Li');
    await sync(a, b);
    await sync(a, c);
    // Devices apart: both lend the same drill.
    await lend(a, 'tool-drill', 'bor-sam', 'loan-a');
    await lend(b, 'tool-drill', 'bor-priya', 'loan-b');
    return { a, b, c };
  }

  it('after exchange the conflict is open on every replica and the tool is never shown as available or lent to one person', async () => {
    const { a, b, c } = await setup();
    await sync(a, b);
    await sync(b, a);
    await sync(a, c);
    for (const r of [a, b, c]) {
      expect(r.getConflicts()).toHaveLength(1);
      expect(loanStatus(r.getState().tools['tool-drill']!, conflictEntities(r)).kind).toBe('conflict');
    }
    const d = describeDoubleLend(a.getState(), a.getConflicts()[0]!);
    expect(d.candidates.map((x) => x.borrower).sort()).toEqual(['Priya', 'Sam']);
    // Lending and returning are blocked until resolved.
    await expect(lend(a, 'tool-drill', 'bor-li', 'loan-x')).rejects.toThrow(/conflict/);
    await expect(giveBack(a, 'tool-drill')).rejects.toThrow(/Resolve/);
  });

  it('stays open across unrelated events, closes only with a covering resolution, and the outcome converges', async () => {
    const { a, b, c } = await setup();
    await sync(a, b);
    await sync(b, a);
    await addTool(a, 'tool-ladder', 'Ladder');
    await sync(a, b);
    expect(b.getConflicts()).toHaveLength(1);
    const conflict = a.getConflicts()[0]!;
    const priyaKey = conflict.eventKeys.find((k) => k.startsWith(b.replicaId))!;
    await a.resolve(conflict.id, `keep:${priyaKey}`, 'Priya has it — Sam took the old one');
    expect(a.getConflicts()).toHaveLength(0);
    const s = loanStatus(a.getState().tools['tool-drill']!, conflictEntities(a));
    expect(s.kind).toBe('on-loan');
    if (s.kind === 'on-loan') expect(s.lend.payload.borrowerId).toBe('bor-priya');
    for (const [x, y] of [[a, b], [b, c], [a, c], [c, a]] as const) await sync(x, y);
    for (const r of [a, b, c]) expect(r.getConflicts()).toHaveLength(0);
    expect(statesEqual(a.getState(), c.getState())).toBe(true);
  });

  it('"neither — it is on the shelf" resolution makes the tool available', async () => {
    const { a, b } = await setup();
    await sync(b, a);
    await a.resolve(a.getConflicts()[0]!.id, 'shelf', 'Found it in the shed');
    expect(loanStatus(a.getState().tools['tool-drill']!, conflictEntities(a)).kind).toBe('available');
  });

  it('reopens when a third concurrent loan arrives after the resolution', async () => {
    const { a, b, c } = await setup();
    await sync(b, a);
    // c lends concurrently without having seen a's or b's loans.
    await lend(c, 'tool-drill', 'bor-li', 'loan-c');
    await a.resolve(a.getConflicts()[0]!.id, 'shelf', 'Back on the shelf');
    expect(a.getConflicts()).toHaveLength(0);
    await sync(c, a);
    expect(a.getConflicts()).toHaveLength(1);
    expect(loanStatus(a.getState().tools['tool-drill']!, conflictEntities(a)).kind).not.toBe('available');
  });

  it('two devices deciding differently at the same time is a new conflict, never a silent "available"', async () => {
    const { a, b } = await setup();
    await sync(a, b);
    await sync(b, a);
    const c = a.getConflicts()[0]!;
    const [k1, k2] = c.eventKeys as unknown as [string, string];
    await a.resolve(c.id, `keep:${k1}`, 'a says first borrower');
    await b.resolve(c.id, `keep:${k2}`, 'b says second borrower');
    await sync(a, b);
    await sync(b, a);
    for (const r of [a, b]) {
      expect(r.getConflicts()).toHaveLength(1);
      expect(loanStatus(r.getState().tools['tool-drill']!, conflictEntities(r)).kind).toBe('conflict');
    }
    expect(b.getConflicts()[0]!.id).toBe(a.getConflicts()[0]!.id);
    // A final decision that saw both closes it everywhere.
    await a.resolve(a.getConflicts()[0]!.id, `keep:${k2}`, 'Agreed on the phone');
    await sync(a, b);
    for (const r of [a, b]) {
      expect(r.getConflicts()).toHaveLength(0);
      const s = loanStatus(r.getState().tools['tool-drill']!, conflictEntities(r));
      expect(s.kind).toBe('on-loan');
      if (s.kind === 'on-loan') expect(eventKey(s.lend)).toBe(k2);
    }
  });

  it('the whole story works with every sync going through real QR pixels', async () => {
    const { a, b } = await setup();
    await syncOverQrPixels(a, b);
    await syncOverQrPixels(b, a);
    expect(a.getConflicts()).toHaveLength(1);
    await a.resolve(a.getConflicts()[0]!.id, 'shelf', 'Both returned it');
    const rep = await syncOverQrPixels(a, b);
    expect(rep.applied).toBe(1);
    expect(b.getConflicts()).toHaveLength(0);
    expect(statesEqual(a.getState(), b.getState())).toBe(true);
  });
});

// ─── Randomised three-replica convergence (C1–C5, C7) ────────────────────────

type Op =
  | { t: 'lend'; r: number; tool: number; who: number }
  | { t: 'return'; r: number; tool: number }
  | { t: 'sync'; from: number; to: number; twice: boolean }
  | { t: 'reopen'; r: number };

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({ t: fc.constant('lend' as const), r: fc.nat(2), tool: fc.nat(2), who: fc.nat(2) }),
  fc.record({ t: fc.constant('return' as const), r: fc.nat(2), tool: fc.nat(2) }),
  fc.record({ t: fc.constant('sync' as const), from: fc.nat(2), to: fc.nat(2), twice: fc.boolean() }),
  fc.record({ t: fc.constant('reopen' as const), r: fc.nat(2) }),
);

describe('Tool Library: randomised 3-replica schedules converge (property)', () => {
  it('any schedule of lends, returns, partial/duplicate syncs and restarts converges after full exchange', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(opArb, { minLength: 5, maxLength: 40 }), async (ops) => {
        const backings = [createMemoryBacking(), createMemoryBacking(), createMemoryBacking()];
        const reps: R[] = [];
        for (const bk of backings) reps.push(await open(bk));
        for (let t = 0; t < 3; t++) await addTool(reps[0]!, `tool-${t}`);
        for (let w = 0; w < 3; w++) await addBorrower(reps[0]!, `bor-${w}`);
        await sync(reps[0]!, reps[1]!);
        await sync(reps[0]!, reps[2]!);
        let loanN = 0;

        for (const op of ops) {
          if (op.t === 'lend') {
            try {
              await lend(reps[op.r]!, `tool-${op.tool}`, `bor-${op.who}`, `loan-${loanN++}`);
            } catch (e) {
              if (!(e instanceof DomainError)) throw e;
            }
          } else if (op.t === 'return') {
            try {
              await giveBack(reps[op.r]!, `tool-${op.tool}`);
            } catch (e) {
              if (!(e instanceof DomainError)) throw e;
            }
          } else if (op.t === 'sync' && op.from !== op.to) {
            const { bytes } = reps[op.from]!.exportFor(null); // blind: duplicates included
            await reps[op.to]!.import(bytes);
            if (op.twice) {
              const second = await reps[op.to]!.import(bytes); // C1 idempotence
              expect(second.applied).toBe(0);
            }
          } else if (op.t === 'reopen') {
            const before = reps[op.r]!.getState();
            reps[op.r]!.close();
            reps[op.r] = await open(backings[op.r]);
            expect(statesEqual(reps[op.r]!.getState(), before)).toBe(true); // C7
          }
        }
        // Full exchange.
        for (let round = 0; round < 2; round++)
          for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== j) await sync(reps[i]!, reps[j]!);

        const [x, y, z] = reps as [R, R, R];
        const keys = (r: R) => r.getEvents().map(eventKey).sort();
        expect(keys(y)).toEqual(keys(x));
        expect(keys(z)).toEqual(keys(x));
        expect(y.getVV()).toEqual(x.getVV());
        expect(statesEqual(y.getState(), x.getState())).toBe(true);
        expect(statesEqual(z.getState(), x.getState())).toBe(true);
        const cids = (r: R) => r.getConflicts().map((c) => c.id).sort();
        expect(cids(y)).toEqual(cids(x));
        expect(cids(z)).toEqual(cids(x));
        for (const r of reps) expect(r.getPending()).toHaveLength(0);
      }),
      { numRuns: 40 },
    );
  }, 120_000);

  it('order independence (C2): the same bundles in any order yield identical state', async () => {
    const a = await open();
    const b = await open();
    await addTool(a, 'tool-0');
    await addBorrower(a, 'bor-0');
    await sync(a, b);
    await lend(a, 'tool-0', 'bor-0', 'loan-a');
    await lend(b, 'tool-0', 'bor-0', 'loan-b');
    const bundles = [a.exportFor(null).bytes, b.exportFor(null).bytes];
    await fc.assert(
      fc.asyncProperty(fc.shuffledSubarray([0, 1, 0, 1], { minLength: 4, maxLength: 4 }), async (order) => {
        const fresh = await open();
        for (const i of order) await fresh.import(bundles[i]!);
        const ref = await open();
        await ref.import(bundles[0]!);
        await ref.import(bundles[1]!);
        expect(statesEqual(fresh.getState(), ref.getState())).toBe(true);
        expect(fresh.getConflicts().map((c) => c.id)).toEqual(ref.getConflicts().map((c) => c.id));
      }),
      { numRuns: 15 },
    );
  });
});

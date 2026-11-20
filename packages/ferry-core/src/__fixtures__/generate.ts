/**
 * Deterministic fixture generator for Kill Test.
 *
 * Uses mulberry32, a 32-bit PRNG that is fast and produces the same sequence
 * for the same seed on every platform. The seed is committed so fixtures are
 * reproducible across machines and tool versions.
 *
 * Generated fixture bytes represent realistic event log payloads in JSON format.
 */

/** mulberry32 PRNG — public domain. Returns a float in [0, 1). */
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Returns a random integer in [min, max] inclusive. */
function randInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

/** Returns a random hex string of given byte length. */
function randHex(rng: () => number, bytes: number): string {
  return Array.from({ length: bytes }, () =>
    randInt(rng, 0, 255).toString(16).padStart(2, '0'),
  ).join('');
}

const TOOLS = ['drill', 'hammer', 'wrench', 'saw', 'level', 'tape'];
const BORROWERS = ['alice', 'bob', 'carol', 'dave', 'eve', 'frank'];
const EVENT_TYPES = [
  'tool/added',
  'borrower/added',
  'loan/created',
  'loan/returned',
];

/** Generates a synthetic hello message (~200 bytes). */
function generateHello(rng: () => number): object {
  return {
    protocol: 1,
    appId: 'tool-library',
    schemaVersion: 1,
    replicaId: randHex(rng, 16),
    vv: {
      [randHex(rng, 16)]: randInt(rng, 1, 10),
      [randHex(rng, 16)]: randInt(rng, 1, 5),
    },
  };
}

/** Generates a realistic event object. */
function generateEvent(
  rng: () => number,
  replica: string,
  seq: number,
): object {
  const type = EVENT_TYPES[randInt(rng, 0, EVENT_TYPES.length - 1)] ?? 'tool/added';
  const tool = TOOLS[randInt(rng, 0, TOOLS.length - 1)] ?? 'drill';
  const borrower = BORROWERS[randInt(rng, 0, BORROWERS.length - 1)] ?? 'alice';
  const toolId = `tool-${randInt(rng, 1, 20)}`;
  const borrowerId = `borrower-${randInt(rng, 1, 10)}`;
  const loanId = `loan-${randInt(rng, 1, 100)}`;

  let payload: object;
  switch (type) {
    case 'tool/added':
      payload = { id: toolId, name: tool, addedAt: '2026-10-15T10:00:00Z' };
      break;
    case 'borrower/added':
      payload = { id: borrowerId, name: borrower };
      break;
    case 'loan/created':
      payload = { id: loanId, toolId, borrowerId, createdAt: '2026-11-01T09:00:00Z' };
      break;
    case 'loan/returned':
      payload = { loanId, returnedAt: '2026-11-02T17:00:00Z' };
      break;
    default:
      payload = {};
  }

  return {
    replica,
    seq,
    vv: { [replica]: seq },
    lam: seq,
    type,
    payload,
    v: 1,
    at: `2026-${randInt(rng, 10, 11)}-${randInt(rng, 1, 28).toString().padStart(2, '0')}T${randInt(rng, 8, 18).toString().padStart(2, '0')}:00:00Z`,
  };
}

/** Generates an array of events across 2–3 replicas. */
function generateEvents(rng: () => number, count: number): object[] {
  const replicas = [
    randHex(rng, 16),
    randHex(rng, 16),
  ];
  const seqs: Record<string, number> = {};

  return Array.from({ length: count }, () => {
    const replica = replicas[randInt(rng, 0, replicas.length - 1)] ?? replicas[0]!;
    seqs[replica] = (seqs[replica] ?? 0) + 1;
    return generateEvent(rng, replica, seqs[replica]!);
  });
}

/** Generates incompressible random bytes. */
function generateRandom(rng: () => number, targetBytes: number): Uint8Array {
  const bytes = new Uint8Array(targetBytes);
  for (let i = 0; i < targetBytes; i++) {
    bytes[i] = randInt(rng, 0, 255);
  }
  return bytes;
}

const enc = new TextEncoder();

function toBytes(obj: object): Uint8Array {
  return enc.encode(JSON.stringify(obj));
}

function toBytesArr(arr: object[]): Uint8Array {
  return enc.encode(JSON.stringify(arr));
}

/** Generates all six fixtures deterministically from seed 0xDEADBEEF. */
export function generateFixtures(): {
  S: Uint8Array;
  M: Uint8Array;
  L: Uint8Array;
  XL: Uint8Array;
  RM: Uint8Array;
  RL: Uint8Array;
} {
  const SEED = 0xdeadbeef;
  const rng = mulberry32(SEED);

  const S = toBytes(generateHello(rng));                       // ~200 B
  const M = toBytesArr(generateEvents(rng, 20));               // ~4 KB
  const L = toBytesArr(generateEvents(rng, 150));              // ~32 KB
  const XL = toBytesArr(generateEvents(rng, 600));             // ~128 KB

  const rngRM = mulberry32(SEED + 1);
  const RM = generateRandom(rngRM, 4096);                     // 4 KB random

  const rngRL = mulberry32(SEED + 2);
  const RL = generateRandom(rngRL, 32768);                    // 32 KB random

  return { S, M, L, XL, RM, RL };
}

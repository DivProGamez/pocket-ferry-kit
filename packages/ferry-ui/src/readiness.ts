/**
 * Readiness checks (Opus). Each check runs real code; nothing is hard-coded "OK".
 */

import { useEffect, useState } from 'react';
import { cameraSupport, qrSelfTest } from './transfer.js';
import type { OfflineState } from './offline.js';

export interface Check {
  id: string;
  label: string;
  ok: boolean | null; // null = unknown / still running / not applicable
  detail: string;
}

let selfTestCache: Promise<{ ok: boolean; ms: number; detail: string }> | null = null;
export function sharedSelfTest() {
  selfTestCache ??= qrSelfTest();
  return selfTestCache;
}

export interface Readiness {
  checks: Check[];
  persisted: boolean | null;
  usage: { usage?: number; quota?: number } | null;
}

export function useReadiness(storageKind: string, offline: OfflineState): Readiness {
  const [selfTest, setSelfTest] = useState<{ ok: boolean; ms: number; detail: string } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [usage, setUsage] = useState<{ usage?: number; quota?: number } | null>(null);
  const [camPerm, setCamPerm] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void sharedSelfTest().then((r) => live && setSelfTest(r));
    void navigator.storage?.persisted?.().then((p) => live && setPersisted(p)).catch(() => undefined);
    void navigator.storage?.estimate?.().then((u) => live && setUsage(u)).catch(() => undefined);
    void (navigator.permissions?.query({ name: 'camera' as PermissionName }) ?? Promise.reject())
      .then((p) => live && setCamPerm(p.state))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const cam = cameraSupport();
  const checks: Check[] = [
    {
      id: 'storage',
      label: 'Local storage',
      ok: storageKind === 'indexeddb',
      detail:
        storageKind === 'indexeddb'
          ? `IndexedDB on this device${persisted === true ? ' · persistent' : persisted === false ? ' · may be cleared under storage pressure' : ''}`
          : 'In-memory only — changes are lost on reload',
    },
    {
      id: 'qr',
      label: 'QR engine',
      ok: selfTest ? selfTest.ok : null,
      detail: selfTest ? `${selfTest.detail} (${selfTest.ms.toFixed(0)} ms self-test)` : 'Running self-test…',
    },
    {
      id: 'compression',
      label: 'Compression',
      ok: typeof CompressionStream !== 'undefined',
      detail: typeof CompressionStream !== 'undefined' ? 'deflate-raw available' : 'Not supported — data is sent uncompressed',
    },
    {
      id: 'camera',
      label: 'Camera scanning',
      ok: cam === 'ok' ? (camPerm === 'denied' ? false : true) : false,
      detail:
        cam === 'insecure'
          ? 'Needs https:// or localhost'
          : cam === 'unsupported'
            ? 'No camera API in this browser — use image or file import'
            : camPerm === 'denied'
              ? 'Permission denied in browser settings'
              : camPerm === 'granted'
                ? 'Camera API available · permission granted'
                : 'Camera API available · permission asked when you scan',
    },
    {
      id: 'offline',
      label: 'Offline copy of the app',
      ok: offline.kind === 'ready' ? true : offline.kind === 'installing' ? null : false,
      detail:
        offline.kind === 'ready'
          ? `Service worker cached ${offline.files} files`
          : offline.kind === 'installing'
            ? 'Caching app files…'
            : offline.reason,
    },
  ];
  return { checks, persisted, usage };
}

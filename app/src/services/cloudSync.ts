import type { Contact } from "../types";

const LS_SYNC_TOKEN = "odialer_sync_token_v1";

let cachedToken: string | null = null;
let registered = false;

export function getSyncToken(): string {
  if (cachedToken) return cachedToken;
  let token = "";
  try {
    token = localStorage.getItem(LS_SYNC_TOKEN) || "";
  } catch {
    // ignore
  }
  if (!token) {
    token = crypto.randomUUID ? crypto.randomUUID() : `t-${Date.now()}-${Math.random()}`;
    try {
      localStorage.setItem(LS_SYNC_TOKEN, token);
    } catch {
      // ignore
    }
  }
  cachedToken = token;
  return token;
}

function base(workerUrl: string): string {
  return workerUrl.replace(/\/+$/, "");
}

async function ensureRegistered(workerUrl: string, phone: string): Promise<boolean> {
  if (registered) return true;
  try {
    const res = await fetch(`${base(workerUrl)}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Sync-Token": getSyncToken(),
      },
      body: JSON.stringify({ phone, token: getSyncToken() }),
    });
    registered = res.ok;
    return registered;
  } catch {
    return false;
  }
}

export async function pushContactsToCloud(
  workerUrl: string,
  phone: string,
  contacts: Contact[]
): Promise<boolean> {
  try {
    if (!workerUrl || !phone.trim()) return false;
    if (!(await ensureRegistered(workerUrl, phone))) return false;
    const res = await fetch(`${base(workerUrl)}/api/contacts/sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Sync-Token": getSyncToken(),
      },
      body: JSON.stringify({
        phone,
        contacts: contacts.map((c) => ({
          name: c.name,
          phone: c.phone,
          region: c.region,
          group: c.group,
          favorite: Boolean(c.favorite),
        })),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

interface CloudContactRow {
  name?: string;
  phone?: string;
  region?: string;
  grp?: string;
  favorite?: number;
}

export async function pullContactsFromCloud(
  workerUrl: string,
  phone: string
): Promise<Contact[] | null> {
  try {
    if (!workerUrl || !phone.trim()) return null;
    if (!(await ensureRegistered(workerUrl, phone))) return null;
    const params = new URLSearchParams({ phone });
    const res = await fetch(`${base(workerUrl)}/api/contacts?${params.toString()}`, {
      headers: { "X-Sync-Token": getSyncToken() },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { contacts?: CloudContactRow[] };
    if (!Array.isArray(data.contacts)) return null;
    return data.contacts
      .filter((c) => c && c.phone)
      .map((c) => ({
        id: `cloud-${c.phone}`,
        name: c.name || String(c.phone),
        phone: String(c.phone),
        region: c.region || undefined,
        group: c.grp || undefined,
        favorite: Boolean(c.favorite),
      }));
  } catch {
    return null;
  }
}

export interface RecordingMeta {
  callId: string;
  peerPhone: string;
  peerName: string;
  direction: "incoming" | "outgoing";
  durationSec: number;
}

export async function uploadCallRecording(
  workerUrl: string,
  phone: string,
  meta: RecordingMeta,
  blob: Blob
): Promise<string | null> {
  try {
    if (!workerUrl || !phone.trim() || blob.size === 0) return null;
    if (!(await ensureRegistered(workerUrl, phone))) return null;
    const params = new URLSearchParams({
      phone,
      callId: meta.callId,
      peer: meta.peerPhone,
      peerName: meta.peerName,
      direction: meta.direction,
      durationSec: String(meta.durationSec),
    });
    const res = await fetch(`${base(workerUrl)}/api/recordings?${params.toString()}`, {
      method: "POST",
      headers: {
        "Content-Type": "audio/webm",
        "X-Sync-Token": getSyncToken(),
      },
      body: blob,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { url?: string };
    return data.url || null;
  } catch {
    return null;
  }
}

import type { AppSettings, CallLogEntry, Contact } from "../types";

export const DEFAULT_WORKER_URL = "https://odialer-call-worker.premdivyan.workers.dev";

export function normalizePhoneKey(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length >= 10) return digits.slice(-10);
  return digits || raw.trim().toLowerCase();
}

export function formatPhoneDisplay(raw: string): string {
  const cleaned = raw.trim();
  if (/^\+91\d{10}$/.test(cleaned)) {
    return `+91 ${cleaned.slice(3, 8)} ${cleaned.slice(8)}`;
  }
  return cleaned;
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatCallTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  if (sameDay) {
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  return d.toLocaleDateString([], { month: "short", day: "2-digit" });
}

const T9_MAP: Record<string, string> = {
  a: "2", b: "2", c: "2",
  d: "3", e: "3", f: "3",
  g: "4", h: "4", i: "4",
  j: "5", k: "5", l: "5",
  m: "6", n: "6", o: "6",
  p: "7", q: "7", r: "7", s: "7",
  t: "8", u: "8", v: "8",
  w: "9", x: "9", y: "9", z: "9",
};

export function nameToT9(name: string): string {
  return name
    .toLowerCase()
    .split("")
    .map((ch) => T9_MAP[ch] ?? ch)
    .join("");
}

export function matchesT9(contact: Contact, query: string): boolean {
  const q = query.replace(/\s+/g, "");
  if (!q) return false;
  const digitsOnly = q.replace(/\D/g, "");
  if (contact.phone.replace(/\D/g, "").includes(digitsOnly || q)) return true;
  if (digitsOnly && nameToT9(contact.name).includes(digitsOnly)) return true;
  return contact.name.toLowerCase().includes(q.toLowerCase());
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "light",
  callBgTheme: "teal-indigo",
  simMode: "single",
  sim1Label: "SIM 1",
  sim2Label: "SIM 2",
  myName: "My Line",
  myPhone: "",
  myRegion: "",
  workerUrl: DEFAULT_WORKER_URL,
  dialpadTones: true,
  haptics: true,
  demoModeWhenOffline: false,
};

// No mock/hardcoded contacts or call logs — populated strictly from Android device & live Cloudflare calls.
export const INITIAL_CONTACTS: Contact[] = [];
export const INITIAL_CALL_LOGS: CallLogEntry[] = [];

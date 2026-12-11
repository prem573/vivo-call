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

export function generateRandomPhone(): string {
  const tail = Math.floor(10000 + Math.random() * 89999);
  return `+91 98480 ${tail}`;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "light",
  callBgTheme: "teal-indigo",
  simMode: "single",
  sim1Label: "SIM 1",
  sim2Label: "SIM 2",
  myName: "Prem Chand",
  myPhone: "+91 98480 51024",
  myRegion: "Andhra Pradesh, India",
  workerUrl: DEFAULT_WORKER_URL,
  dialpadTones: true,
  haptics: true,
  demoModeWhenOffline: true,
};

export const INITIAL_CONTACTS: Contact[] = [
  {
    id: "c-1",
    name: "Aarav Sharma",
    phone: "+91 98112 44019",
    region: "Delhi NCR Mobile",
    group: "Work",
    syncedGoogle: true,
    favorite: true,
  },
  {
    id: "c-2",
    name: "Ananya Reddy",
    phone: "+91 91210 38821",
    region: "Telangana Mobile",
    group: "Family",
    syncedGoogle: true,
    favorite: true,
  },
  {
    id: "c-3",
    name: "Arjun Rao",
    phone: "+91 98490 22104",
    region: "Andhra Pradesh Mobile",
    group: "Friends",
    syncedGoogle: true,
  },
  {
    id: "c-4",
    name: "Cloudflare Echo",
    phone: "933",
    region: "Cloudflare Voice Test",
    group: "Services",
    syncedGoogle: false,
    favorite: true,
  },
  {
    id: "c-5",
    name: "Dad Office",
    phone: "+91 79955 98999",
    region: "Andhra Pradesh Mobile",
    group: "Family",
    syncedGoogle: true,
    favorite: true,
  },
  {
    id: "c-6",
    name: "Divya Nair",
    phone: "+91 98450 61902",
    region: "Karnataka Mobile",
    group: "Work",
    syncedGoogle: true,
  },
  {
    id: "c-7",
    name: "Karthik Verma",
    phone: "+91 99855 95950",
    region: "Telangana Mobile",
    group: "Friends",
    syncedGoogle: true,
  },
  {
    id: "c-8",
    name: "Kavya Patel",
    phone: "+91 88817 18889",
    region: "Uttar Pradesh (West) Mobile",
    group: "Friends",
    syncedGoogle: true,
    favorite: true,
  },
  {
    id: "c-9",
    name: "Krishna Sai",
    phone: "+91 62813 76673",
    region: "Andhra Pradesh Mobile",
    group: "Family",
    syncedGoogle: true,
  },
  {
    id: "c-10",
    name: "Meera Joshi",
    phone: "+91 98201 77412",
    region: "Maharashtra Mobile",
    group: "Work",
    syncedGoogle: true,
  },
  {
    id: "c-11",
    name: "Mum",
    phone: "+91 98481 10022",
    region: "Andhra Pradesh Mobile",
    group: "Family",
    syncedGoogle: true,
    favorite: true,
  },
  {
    id: "c-12",
    name: "Neha Kapoor",
    phone: "+91 83281 75554",
    region: "Karnataka Mobile",
    group: "Friends",
    syncedGoogle: true,
  },
  {
    id: "c-13",
    name: "Rohan Desai",
    phone: "+91 63052 05499",
    region: "Gujarat Mobile",
    group: "Work",
    syncedGoogle: true,
  },
  {
    id: "c-14",
    name: "Siddharth Menon",
    phone: "+91 88976 52208",
    region: "Kerala Mobile",
    group: "Friends",
    syncedGoogle: true,
  },
  {
    id: "c-15",
    name: "Vikram Choudhary",
    phone: "+91 63034 04230",
    region: "Rajasthan Mobile",
    group: "Work",
    syncedGoogle: true,
  },
  {
    id: "c-16",
    name: "Zoya Khan",
    phone: "+91 99080 45571",
    region: "Telangana Mobile",
    group: "Friends",
    syncedGoogle: true,
  },
];

const now = Date.now();
const min = 60_000;
const day = 86_400_000;

export const INITIAL_CALL_LOGS: CallLogEntry[] = [
  {
    id: "log-1",
    contactId: "c-8",
    name: "Kavya Patel",
    phone: "+918881718889",
    region: "Uttar Pradesh (West) Mobile",
    direction: "missed",
    timestamp: now - 12 * min,
    timeLabel: "12:47 PM",
    durationSec: 0,
    volte: true,
    hd: true,
    simSlot: 1,
  },
  {
    id: "log-2",
    contactId: "c-9",
    name: "Krishna Sai",
    phone: "+916281376673",
    region: "Andhra Pradesh Mobile",
    direction: "incoming",
    timestamp: now - 20 * min,
    timeLabel: "12:39 PM",
    durationSec: 184,
    volte: true,
    hd: true,
    simSlot: 1,
  },
  {
    id: "log-3",
    contactId: "c-7",
    name: "Karthik Verma",
    phone: "+919985595950",
    region: "Telangana Mobile",
    direction: "outgoing",
    timestamp: now - 34 * min,
    timeLabel: "12:25 PM",
    durationSec: 92,
    volte: true,
    hd: false,
    simSlot: 1,
  },
  {
    id: "log-4",
    contactId: "c-11",
    name: "Mum",
    phone: "+919848110022",
    region: "Andhra Pradesh Mobile",
    direction: "incoming",
    timestamp: now - 40 * min,
    timeLabel: "12:20 PM",
    durationSec: 425,
    volte: true,
    hd: true,
    simSlot: 1,
  },
  {
    id: "log-5",
    contactId: "c-5",
    name: "Dad Office",
    phone: "+917995598999",
    region: "Andhra Pradesh Mobile",
    direction: "outgoing",
    timestamp: now - 52 * min,
    timeLabel: "12:11 PM",
    durationSec: 65,
    volte: true,
    hd: true,
    simSlot: 2,
  },
  {
    id: "log-6",
    contactId: "c-13",
    name: "Rohan Desai",
    phone: "+916305205499",
    region: "Gujarat Mobile",
    direction: "missed",
    timestamp: now - 2 * day,
    timeLabel: "Dec 08",
    durationSec: 0,
    volte: true,
    hd: true,
    simSlot: 1,
  },
  {
    id: "log-7",
    contactId: "c-14",
    name: "Siddharth Menon",
    phone: "+918897652208",
    region: "Kerala Mobile",
    direction: "missed",
    timestamp: now - 2 * day - 15 * min,
    timeLabel: "Dec 08",
    durationSec: 0,
    volte: true,
    hd: true,
    simSlot: 1,
  },
  {
    id: "log-8",
    contactId: "c-15",
    name: "Vikram Choudhary",
    phone: "+916303404230",
    region: "Rajasthan Mobile",
    direction: "missed",
    timestamp: now - 2 * day - 40 * min,
    timeLabel: "Dec 08",
    durationSec: 0,
    volte: true,
    hd: false,
    rangOnce: true,
    simSlot: 1,
  },
  {
    id: "log-9",
    contactId: "c-16",
    name: "Zoya Khan",
    phone: "+919908045571",
    region: "Telangana Mobile",
    direction: "missed",
    timestamp: now - 3 * day,
    timeLabel: "Dec 07",
    durationSec: 0,
    volte: true,
    hd: true,
    simSlot: 1,
  },
  {
    id: "log-10",
    contactId: "c-12",
    name: "Neha Kapoor",
    phone: "+918328175554",
    region: "Karnataka Mobile",
    direction: "missed",
    timestamp: now - 3 * day - 20 * min,
    timeLabel: "Dec 07",
    durationSec: 0,
    volte: true,
    hd: true,
    simSlot: 1,
  },
];

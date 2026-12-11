export type TabId = "dial" | "contacts" | "favorites";

export type ThemeMode = "light" | "dark";

export type CallBgTheme = "teal-indigo" | "pastel-ribbon" | "midnight-rose" | "emerald-dusk";

export type SimMode = "single" | "dual";

export interface AppSettings {
  theme: ThemeMode;
  callBgTheme: CallBgTheme;
  simMode: SimMode;
  sim1Label: string;
  sim2Label: string;
  myName: string;
  myPhone: string;
  myRegion: string;
  workerUrl: string;
  dialpadTones: boolean;
  haptics: boolean;
  demoModeWhenOffline: boolean;
}

export interface Contact {
  id: string;
  name: string;
  phone: string;
  region?: string;
  group?: string;
  syncedGoogle?: boolean;
  favorite?: boolean;
  avatarColor?: string;
  notes?: string;
}

export type CallDirection = "incoming" | "outgoing" | "missed";

export interface CallLogEntry {
  id: string;
  contactId?: string;
  name: string;
  phone: string;
  region?: string;
  direction: CallDirection;
  timestamp: number;
  timeLabel: string;
  durationSec: number;
  volte: boolean;
  hd: boolean;
  rangOnce?: boolean;
  simSlot?: 1 | 2;
  note?: string;
}

export type CallPhase = "incoming" | "dialing" | "ringing" | "connected" | "ended";

export interface ActiveCallSession {
  callId: string;
  direction: "incoming" | "outgoing";
  phase: CallPhase;
  peerName: string;
  peerPhone: string;
  peerRegion: string;
  simSlot: 1 | 2;
  startedAt: number;
  connectedAt?: number;
  isDemoCall: boolean;
  muted: boolean;
  onHold: boolean;
  speaker: boolean;
  recording: boolean;
  recordingSec: number;
  videoEnabled: boolean;
  remoteMuted?: boolean;
  remoteOnHold?: boolean;
  volte: boolean;
  hd: boolean;
  note: string;
  statusText?: string;
}

export interface OnlineUser {
  phone: string;
  key: string;
  name: string;
}

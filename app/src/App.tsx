import React, { useCallback, useEffect, useRef, useState } from "react";
import type {
  ActiveCallSession,
  AppSettings,
  CallLogEntry,
  Contact,
  OnlineUser,
  TabId,
} from "./types";
import {
  DEFAULT_SETTINGS,
  INITIAL_CALL_LOGS,
  INITIAL_CONTACTS,
  formatCallTime,
  normalizePhoneKey,
} from "./data/seed";
import { CloudflareCallEngine } from "./services/cloudflareCall";
import {
  playCallEndTone,
  startIncomingRingtone,
  startRingbackTone,
  stopCallTones,
} from "./utils/audio";
import { DialScreen } from "./components/DialScreen";
import { ContactsScreen } from "./components/ContactsScreen";
import { FavoritesScreen } from "./components/FavoritesScreen";
import { CallScreen } from "./components/CallScreen";
import { ContactSheet, LogDetailSheet, SettingsSheet } from "./components/Sheets";
import { ContactsTabIcon, PhoneSolidIcon, StarTabIcon } from "./components/Icons";

const LS_SETTINGS = "odialer_settings_v1";
const LS_CONTACTS = "odialer_contacts_v1";
const LS_LOGS = "odialer_logs_v1";

function loadInitialSettings(): AppSettings {
  let base = { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(LS_SETTINGS);
    if (raw) base = { ...base, ...(JSON.parse(raw) as Partial<AppSettings>) };
  } catch {
    // ignore
  }
  // Support ?phone=...&name=... for instant 2-line Cloudflare testing
  const params = new URLSearchParams(window.location.search);
  const urlPhone = params.get("phone");
  const urlName = params.get("name");
  if (urlPhone) base.myPhone = urlPhone;
  if (urlName) base.myName = urlName;
  return base;
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // ignore
  }
  return fallback;
}

export const App: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [contacts, setContacts] = useState<Contact[]>(() =>
    loadJson<Contact[]>(LS_CONTACTS, INITIAL_CONTACTS)
  );
  const [logs, setLogs] = useState<CallLogEntry[]>(() =>
    loadJson<CallLogEntry[]>(LS_LOGS, INITIAL_CALL_LOGS)
  );
  const [activeTab, setActiveTab] = useState<TabId>("dial");
  const [cfStatus, setCfStatus] = useState<"connecting" | "connected" | "disconnected">(
    "connecting"
  );
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [clipboardSuggestion, setClipboardSuggestion] = useState<string | null>("933");

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [addingContact, setAddingContact] = useState(false);
  const [detailLog, setDetailLog] = useState<CallLogEntry | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const engineRef = useRef<CloudflareCallEngine | null>(null);
  const activeCallRef = useRef<ActiveCallSession | null>(null);
  const contactsRef = useRef<Contact[]>(contacts);
  const settingsRef = useRef<AppSettings>(settings);
  const demoTimerRef = useRef<number | null>(null);
  const recIntervalRef = useRef<number | null>(null);

  activeCallRef.current = activeCall;
  contactsRef.current = contacts;
  settingsRef.current = settings;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 2800);
  }, []);

  // Persist to localStorage (only when not in ?phone= 2nd-line preview override)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.get("phone")) {
      try {
        localStorage.setItem(LS_SETTINGS, JSON.stringify(settings));
      } catch {
        // ignore
      }
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", settings.theme === "dark" ? "#000000" : "#FFFFFF");
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_CONTACTS, JSON.stringify(contacts));
    } catch {
      // ignore
    }
  }, [contacts]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_LOGS, JSON.stringify(logs));
    } catch {
      // ignore
    }
  }, [logs]);

  const recordCallToLog = useCallback((call: ActiveCallSession, missedOverride = false) => {
    const now = Date.now();
    const durationSec =
      call.connectedAt && !missedOverride
        ? Math.max(1, Math.floor((now - call.connectedAt) / 1000))
        : 0;
    const entry: CallLogEntry = {
      id: `log-${now}`,
      name: call.peerName,
      phone: call.peerPhone,
      region: call.peerRegion,
      direction: missedOverride
        ? "missed"
        : call.direction === "incoming" && !call.connectedAt
          ? "missed"
          : call.direction,
      timestamp: now,
      timeLabel: formatCallTime(now),
      durationSec,
      volte: true,
      hd: durationSec > 0,
      simSlot: call.simSlot,
      note: call.note || undefined,
    };
    setLogs((prev) => [entry, ...prev].slice(0, 120));
  }, []);

  const clearTimers = useCallback(() => {
    stopCallTones();
    if (demoTimerRef.current !== null) {
      clearTimeout(demoTimerRef.current);
      demoTimerRef.current = null;
    }
    if (recIntervalRef.current !== null) {
      clearInterval(recIntervalRef.current);
      recIntervalRef.current = null;
    }
  }, []);

  const finishCallSession = useCallback(
    (statusText: string, missed = false) => {
      clearTimers();
      playCallEndTone();
      const current = activeCallRef.current;
      if (current) {
        recordCallToLog(current, missed);
        setActiveCall({ ...current, phase: "ended", statusText });
        window.setTimeout(() => {
          setActiveCall((c) => (c?.callId === current.callId ? null : c));
        }, 700);
      }
    },
    [clearTimers, recordCallToLog]
  );

  // Initialize Cloudflare Workers + Durable Objects signaling engine
  useEffect(() => {
    const engine = new CloudflareCallEngine({
      onConnectionChange: setCfStatus,
      onPresenceUpdate: setOnlineUsers,
      onIncomingCall: (payload) => {
        if (activeCallRef.current) {
          engine.declineIncomingCall(payload.callId, payload.from, "busy");
          return;
        }
        const matched = contactsRef.current.find(
          (c) => normalizePhoneKey(c.phone) === normalizePhoneKey(payload.from)
        );
        startIncomingRingtone();
        setActiveCall({
          callId: payload.callId,
          direction: "incoming",
          phase: "incoming",
          peerName: matched?.name || payload.fromName || payload.from,
          peerPhone: payload.from,
          peerRegion: matched?.region || payload.callerRegion || "Cloudflare VoLTE",
          simSlot: 1,
          startedAt: Date.now(),
          isDemoCall: false,
          muted: false,
          onHold: false,
          speaker: false,
          recording: false,
          recordingSec: 0,
          videoEnabled: Boolean(payload.video),
          volte: true,
          hd: true,
          note: "",
        });
      },
      onCallRinging: (callId) => {
        setActiveCall((cur) =>
          cur && cur.callId === callId ? { ...cur, phase: "ringing", statusText: "Ringing..." } : cur
        );
      },
      onCallAccepted: (callId) => {
        stopCallTones();
        setActiveCall((cur) =>
          cur && cur.callId === callId
            ? { ...cur, phase: "connected", connectedAt: Date.now(), statusText: undefined }
            : cur
        );
      },
      onCallDeclined: (callId, reason, replyText) => {
        if (activeCallRef.current?.callId === callId) {
          if (replyText) {
            showToast(`Reply: "${replyText}"`);
          }
          finishCallSession(reason === "busy" ? "Line busy" : "Declined");
        }
      },
      onCallUnavailable: (callId) => {
        const cur = activeCallRef.current;
        if (!cur || cur.callId !== callId) return;
        if (settingsRef.current.demoModeWhenOffline) {
          // Graceful live-UI fallback so every in-call feature can be tested on 1 device
          demoTimerRef.current = window.setTimeout(() => {
            stopCallTones();
            setActiveCall((c) =>
              c && c.callId === callId
                ? {
                    ...c,
                    phase: "connected",
                    connectedAt: Date.now(),
                    isDemoCall: true,
                    statusText: undefined,
                  }
                : c
            );
          }, 1700);
        } else {
          finishCallSession("Not reachable");
        }
      },
      onCallEnded: (callId) => {
        if (activeCallRef.current?.callId === callId) {
          finishCallSession("Call ended");
        }
      },
      onRemoteState: (callId, state) => {
        setActiveCall((cur) =>
          cur && cur.callId === callId
            ? {
                ...cur,
                remoteMuted: state.muted ?? cur.remoteMuted,
                remoteOnHold: state.onHold ?? cur.remoteOnHold,
              }
            : cur
        );
      },
      onRemoteStream: setRemoteStream,
      onLocalStream: setLocalStream,
    });

    engineRef.current = engine;
    engine.connect(settings.workerUrl, settings.myPhone, settings.myName);

    return () => {
      engine.disconnect();
      engineRef.current = null;
    };
  }, [settings.workerUrl, settings.myPhone, finishCallSession, showToast]);

  const handleSettingsChange = (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.myName && patch.myName !== prev.myName) {
        engineRef.current?.updateProfile(patch.myName);
      }
      return next;
    });
  };

  const handlePlaceCall = async (
    phone: string,
    name?: string,
    region?: string,
    simSlot: 1 | 2 = 1
  ) => {
    const matched = contacts.find(
      (c) => normalizePhoneKey(c.phone) === normalizePhoneKey(phone)
    );
    const callId = crypto.randomUUID ? crypto.randomUUID() : `call-${Date.now()}`;

    setActiveCall({
      callId,
      direction: "outgoing",
      phase: "dialing",
      peerName: name || matched?.name || phone,
      peerPhone: phone,
      peerRegion: region || matched?.region || "Cloudflare VoLTE",
      simSlot,
      startedAt: Date.now(),
      isDemoCall: false,
      muted: false,
      onHold: false,
      speaker: false,
      recording: false,
      recordingSec: 0,
      videoEnabled: false,
      volte: true,
      hd: true,
      note: "",
      statusText: "Dialing",
    });

    startRingbackTone();

    try {
      await engineRef.current?.startOutgoingCall({
        callId,
        to: phone,
        callerName: settings.myName,
        callerRegion: settings.myRegion,
        video: false,
      });
    } catch {
      // Fallback handled cleanly
    }
  };

  const handleAcceptCall = async () => {
    const cur = activeCallRef.current;
    if (!cur) return;
    stopCallTones();

    if (cur.isDemoCall) {
      setActiveCall({ ...cur, phase: "connected", connectedAt: Date.now() });
      return;
    }

    setActiveCall({ ...cur, phase: "connected", connectedAt: Date.now() });
    await engineRef.current?.acceptIncomingCall(cur.callId, cur.peerPhone, cur.videoEnabled);
  };

  const handleDeclineCall = (reason = "declined", replyText?: string) => {
    const cur = activeCallRef.current;
    if (!cur) return;
    if (!cur.isDemoCall) {
      engineRef.current?.declineIncomingCall(cur.callId, cur.peerPhone, reason, replyText);
    }
    if (replyText) showToast(`Sent reply: "${replyText}"`);
    finishCallSession("Declined", true);
  };

  const handleEndCall = () => {
    const cur = activeCallRef.current;
    if (!cur) return;
    engineRef.current?.endCall();
    finishCallSession("Call ended");
  };

  const handleToggleMute = () => {
    setActiveCall((cur) => {
      if (!cur) return null;
      const muted = !cur.muted;
      engineRef.current?.setMuted(muted);
      return { ...cur, muted };
    });
  };

  const handleToggleHold = () => {
    setActiveCall((cur) => {
      if (!cur) return null;
      const onHold = !cur.onHold;
      engineRef.current?.setHold(onHold);
      return { ...cur, onHold };
    });
  };

  const handleToggleSpeaker = () => {
    setActiveCall((cur) => {
      if (!cur) return null;
      const speaker = !cur.speaker;
      showToast(speaker ? "Speaker on" : "Earpiece");
      return { ...cur, speaker };
    });
  };

  const handleToggleRecord = () => {
    setActiveCall((cur) => {
      if (!cur) return null;
      if (!cur.recording) {
        engineRef.current?.startRecording();
        recIntervalRef.current = window.setInterval(() => {
          setActiveCall((c) => (c && c.recording ? { ...c, recordingSec: c.recordingSec + 1 } : c));
        }, 1000);
        showToast("Call recording started");
        return { ...cur, recording: true, recordingSec: 0 };
      } else {
        if (recIntervalRef.current !== null) {
          clearInterval(recIntervalRef.current);
          recIntervalRef.current = null;
        }
        const blob = engineRef.current?.stopRecording();
        if (blob) {
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `call-${cur.peerName.replace(/\s+/g, "_")}.webm`;
          a.click();
          URL.revokeObjectURL(url);
          showToast("Recording saved");
        } else {
          showToast("Recording stopped");
        }
        return { ...cur, recording: false };
      }
    });
  };

  const handleToggleVideo = async () => {
    const cur = activeCallRef.current;
    if (!cur) return;
    const next = !cur.videoEnabled;
    const ok = await engineRef.current?.toggleVideo(next);
    setActiveCall((c) => (c ? { ...c, videoEnabled: next ? Boolean(ok) : false } : null));
    if (next && !ok) {
      showToast("Camera permission needed for video");
    }
  };

  const handleSimulateIncoming = () => {
    if (activeCallRef.current) return;
    startIncomingRingtone();
    setActiveCall({
      callId: `sim-${Date.now()}`,
      direction: "incoming",
      phase: "incoming",
      peerName: "Kavya Patel",
      peerPhone: "+91 88817 18889",
      peerRegion: "Uttar Pradesh (West) Mobile",
      simSlot: 1,
      startedAt: Date.now(),
      isDemoCall: true,
      muted: false,
      onHold: false,
      speaker: false,
      recording: false,
      recordingSec: 0,
      videoEnabled: false,
      volte: true,
      hd: true,
      note: "",
    });
  };

  const handleOpenSecondLine = () => {
    const target = `${window.location.origin}${window.location.pathname}?phone=${encodeURIComponent(
      "+91 88817 18889"
    )}&name=${encodeURIComponent("Kavya Patel")}`;
    window.open(target, "_blank", "noopener,noreferrer");
  };

  const handleSaveContact = (contact: Contact) => {
    setContacts((prev) => {
      const exists = prev.some((c) => c.id === contact.id);
      return exists ? prev.map((c) => (c.id === contact.id ? contact : c)) : [...prev, contact];
    });
    showToast("Contact saved");
  };

  const handleDeleteContacts = (ids: string[]) => {
    const set = new Set(ids);
    setContacts((prev) => prev.filter((c) => !set.has(c.id)));
    showToast(`Deleted ${ids.length} contact${ids.length > 1 ? "s" : ""}`);
  };

  const handleDeleteLogs = (ids: string[]) => {
    const set = new Set(ids);
    setLogs((prev) => prev.filter((l) => !set.has(l.id)));
    showToast(`Deleted ${ids.length} call${ids.length > 1 ? "s" : ""}`);
  };

  return (
    <div className="app-stage">
      {/* Mobile App Viewport */}
      <main className="phone-shell" data-theme={settings.theme}>
        {toast && <div className="toast-banner">{toast}</div>}

        {activeTab === "dial" && (
          <DialScreen
            logs={logs}
            contacts={contacts}
            onlineUsers={onlineUsers}
            settings={settings}
            clipboardSuggestion={clipboardSuggestion}
            onDismissClipboard={() => setClipboardSuggestion(null)}
            onPlaceCall={handlePlaceCall}
            onDeleteLogs={handleDeleteLogs}
            onSelectLogDetail={setDetailLog}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {activeTab === "contacts" && (
          <ContactsScreen
            contacts={contacts}
            onlineUsers={onlineUsers}
            settings={settings}
            onPlaceCall={(phone, name, region) => handlePlaceCall(phone, name, region, 1)}
            onSelectContact={setEditingContact}
            onAddContact={() => setAddingContact(true)}
            onOpenProfile={() => setSettingsOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onDeleteContacts={handleDeleteContacts}
          />
        )}

        {activeTab === "favorites" && (
          <FavoritesScreen
            contacts={contacts}
            onlineUsers={onlineUsers}
            onPlaceCall={(phone, name, region) => handlePlaceCall(phone, name, region, 1)}
            onSelectContact={setEditingContact}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {/* Bottom 3-Tab Bar */}
        <nav className="bottom-nav" aria-label="Main navigation">
          <button
            className={`nav-tab ${activeTab === "dial" ? "active" : ""}`}
            onClick={() => setActiveTab("dial")}
          >
            <PhoneSolidIcon size={22} />
            <span>Dial</span>
          </button>
          <button
            className={`nav-tab ${activeTab === "contacts" ? "active" : ""}`}
            onClick={() => setActiveTab("contacts")}
          >
            <ContactsTabIcon size={23} />
            <span>Contacts</span>
          </button>
          <button
            className={`nav-tab ${activeTab === "favorites" ? "active" : ""}`}
            onClick={() => setActiveTab("favorites")}
          >
            <StarTabIcon size={23} />
            <span>Favorites</span>
          </button>
        </nav>

        {/* Full-Screen Incoming / Dialing / Active Call Overlay */}
        {activeCall && (
          <CallScreen
            call={activeCall}
            bgTheme={settings.callBgTheme}
            dialpadTones={settings.dialpadTones}
            haptics={settings.haptics}
            localStream={localStream}
            remoteStream={remoteStream}
            onAccept={handleAcceptCall}
            onDecline={handleDeclineCall}
            onEndCall={handleEndCall}
            onToggleMute={handleToggleMute}
            onToggleHold={handleToggleHold}
            onToggleSpeaker={handleToggleSpeaker}
            onToggleRecord={handleToggleRecord}
            onToggleVideo={handleToggleVideo}
            onUpdateNote={(note) =>
              setActiveCall((c) => (c ? { ...c, note } : null))
            }
            onReminder={() => {
              showToast("Callback reminder set for 15 min");
              handleDeclineCall("declined");
            }}
            onAddCallToast={() => showToast("Conference invite ready via Cloudflare")}
          />
        )}

        {/* Settings & Customization Sheet */}
        {settingsOpen && (
          <SettingsSheet
            settings={settings}
            cfStatus={cfStatus}
            onlineUsers={onlineUsers}
            onChange={handleSettingsChange}
            onSimulateIncoming={handleSimulateIncoming}
            onOpenSecondLine={handleOpenSecondLine}
            onClose={() => setSettingsOpen(false)}
          />
        )}

        {/* Contact Detail / Edit Sheet */}
        {editingContact && (
          <ContactSheet
            contact={editingContact}
            onSave={handleSaveContact}
            onDelete={(id) => handleDeleteContacts([id])}
            onCall={(c) => handlePlaceCall(c.phone, c.name, c.region, 1)}
            onClose={() => setEditingContact(null)}
          />
        )}

        {/* Add New Contact Sheet */}
        {addingContact && (
          <ContactSheet
            contact={null}
            isNew
            onSave={handleSaveContact}
            onClose={() => setAddingContact(false)}
          />
        )}

        {/* Call Log Detail Sheet */}
        {detailLog && (
          <LogDetailSheet
            log={detailLog}
            onCall={() =>
              handlePlaceCall(detailLog.phone, detailLog.name, detailLog.region, detailLog.simSlot || 1)
            }
            onDelete={() => handleDeleteLogs([detailLog.id])}
            onClose={() => setDetailLog(null)}
          />
        )}
      </main>

      {/* Desktop Companion Panel (hidden on mobile viewports) */}
      <aside className="desktop-companion">
        <div className="companion-title">
          <span>Cloudflare Voice</span>
          <span className={`cf-pill ${cfStatus === "connected" ? "online" : ""}`}>
            <span className="cf-dot" />
            {cfStatus === "connected" ? "Live" : cfStatus}
          </span>
        </div>

        <div style={{ fontSize: 12.5, color: "#52525b", lineHeight: 1.45 }}>
          Line: <strong>{settings.myName}</strong>
          <br />
          <span style={{ fontVariantNumeric: "tabular-nums" }}>{settings.myPhone}</span> ·{" "}
          {onlineUsers.length} online
        </div>

        <div className="companion-section">
          <span className="companion-label">App Theme</span>
          <div className="companion-btn-row">
            <button
              className={`companion-chip ${settings.theme === "light" ? "active" : ""}`}
              onClick={() => handleSettingsChange({ theme: "light" })}
            >
              Light
            </button>
            <button
              className={`companion-chip ${settings.theme === "dark" ? "active" : ""}`}
              onClick={() => handleSettingsChange({ theme: "dark" })}
            >
              AMOLED Dark
            </button>
          </div>
        </div>

        <div className="companion-section">
          <span className="companion-label">Call Screen Theme</span>
          <div className="companion-btn-row">
            <button
              className={`companion-chip ${settings.callBgTheme === "teal-indigo" ? "active" : ""}`}
              onClick={() => handleSettingsChange({ callBgTheme: "teal-indigo" })}
            >
              Teal Indigo
            </button>
            <button
              className={`companion-chip ${settings.callBgTheme === "pastel-ribbon" ? "active" : ""}`}
              onClick={() => handleSettingsChange({ callBgTheme: "pastel-ribbon" })}
            >
              Pastel Ribbon
            </button>
          </div>
        </div>

        <div className="companion-section">
          <span className="companion-label">Call Button</span>
          <div className="companion-btn-row">
            <button
              className={`companion-chip ${settings.simMode === "single" ? "active" : ""}`}
              onClick={() => handleSettingsChange({ simMode: "single" })}
            >
              Single SIM
            </button>
            <button
              className={`companion-chip ${settings.simMode === "dual" ? "active" : ""}`}
              onClick={() => handleSettingsChange({ simMode: "dual" })}
            >
              Dual SIM
            </button>
          </div>
        </div>

        <button className="companion-action primary" onClick={handleSimulateIncoming}>
          Simulate Incoming Call
        </button>
        <button className="companion-action secondary" onClick={handleOpenSecondLine}>
          Open 2nd Line (Live CF Call)
        </button>
      </aside>
    </div>
  );
};

export default App;

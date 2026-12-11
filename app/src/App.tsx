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
  formatCallTime,
  normalizePhoneKey,
} from "./data/seed";
import { CloudflareCallEngine } from "./services/cloudflareCall";
import {
  pullContactsFromCloud,
  pushContactsToCloud,
  uploadCallRecording,
} from "./services/cloudSync";
import { APP_VERSION } from "./version";
import { checkForAppUpdate } from "./services/autoUpdate";
import type { UpdateInfo } from "./services/autoUpdate";
import {
  addDeviceContact,
  deleteDeviceCallLogs,
  fetchDeviceCallLogs,
  fetchDeviceContacts,
  fetchDeviceInfo,
  getNativeAppVersion,
  getNativePermissionStatus,
  installNativeApkUpdate,
  isNativeAndroid,
  requestNativeCameraPermission,
  requestNativePermissions,
  setDeviceFavorite,
  subscribeDeviceChanges,
} from "./services/devicePhone";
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
import {
  CallerSetupSheet,
  ContactSheet,
  LogDetailSheet,
  SettingsSheet,
} from "./components/Sheets";
import { ContactsTabIcon, PhoneSolidIcon, StarTabIcon } from "./components/Icons";

const LS_SETTINGS = "odialer_settings_v2";
const LS_CONTACTS = "odialer_contacts_v2";
const LS_LOGS = "odialer_logs_v2";

function loadInitialSettings(): AppSettings {
  let base = { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(LS_SETTINGS);
    if (raw) base = { ...base, ...(JSON.parse(raw) as Partial<AppSettings>) };
  } catch {
    // ignore
  }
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
  const nativeAndroid = isNativeAndroid();
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [contacts, setContacts] = useState<Contact[]>(() =>
    nativeAndroid ? [] : loadJson<Contact[]>(LS_CONTACTS, [])
  );
  const [logs, setLogs] = useState<CallLogEntry[]>(() =>
    nativeAndroid ? [] : loadJson<CallLogEntry[]>(LS_LOGS, [])
  );
  const [needsNativePermission, setNeedsNativePermission] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("dial");
  const [cfStatus, setCfStatus] = useState<"connecting" | "connected" | "disconnected">(
    "disconnected"
  );
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [clipboardSuggestion, setClipboardSuggestion] = useState<string | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [addingContact, setAddingContact] = useState(false);
  const [detailLog, setDetailLog] = useState<CallLogEntry | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState<string>(APP_VERSION);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [pendingDial, setPendingDial] = useState<{
    phone: string;
    name?: string;
    region?: string;
    simSlot: 1 | 2;
  } | null>(null);

  const engineRef = useRef<CloudflareCallEngine | null>(null);
  const activeCallRef = useRef<ActiveCallSession | null>(null);
  const contactsRef = useRef<Contact[]>(contacts);
  const settingsRef = useRef<AppSettings>(settings);
  const contactsLoadedRef = useRef(!nativeAndroid);
  const pulledCloudContactsRef = useRef(false);

  activeCallRef.current = activeCall;
  contactsRef.current = contacts;
  settingsRef.current = settings;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 2800);
  }, []);

  // Load real contacts, call logs, and SIM info on Android
  const syncNativeData = useCallback(async (promptIfMissing = false) => {
    if (!isNativeAndroid()) return;
    try {
      let perms = await getNativePermissionStatus();
      if ((!perms.contacts || !perms.callLog) && promptIfMissing) {
        perms = await requestNativePermissions();
      }
      setNeedsNativePermission(!perms.contacts || !perms.callLog);

      if (perms.contacts) {
        const deviceContacts = await fetchDeviceContacts();
        contactsLoadedRef.current = true;
        setContacts(deviceContacts);
      }
      if (perms.callLog) {
        const deviceLogs = await fetchDeviceCallLogs(150);
        setLogs(deviceLogs);
      }

      const info = await fetchDeviceInfo();
      if (info) {
        setSettings((prev) => {
          const patch: Partial<AppSettings> = {};
          if (info.sims.length >= 2) {
            patch.simMode = "dual";
            patch.sim1Label = info.sims[0]?.label || prev.sim1Label;
            patch.sim2Label = info.sims[1]?.label || prev.sim2Label;
          } else if (info.sims.length === 1 && info.sims[0]?.label) {
            patch.sim1Label = info.sims[0].label;
          }
          if (!prev.myPhone && info.phoneNumber) {
            patch.myPhone = info.phoneNumber;
          }
          return Object.keys(patch).length > 0 ? { ...prev, ...patch } : prev;
        });
      }
    } catch {
      // Ignore transient permission errors
    }
  }, []);

  useEffect(() => {
    if (!nativeAndroid) return;
    syncNativeData(true);

    let unsub: (() => void) | null = null;
    subscribeDeviceChanges({
      onContactsChanged: () => {
        fetchDeviceContacts().then(setContacts).catch(() => {});
      },
      onCallLogsChanged: () => {
        fetchDeviceCallLogs(150).then(setLogs).catch(() => {});
      },
    }).then((fn) => {
      unsub = fn;
    });

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        syncNativeData(false);
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      if (unsub) unsub();
    };
  }, [nativeAndroid, syncNativeData]);

  // Automatic in-app update check against GitHub Releases
  const handleCheckUpdate = useCallback(
    async (manual = false) => {
      if (nativeAndroid) {
        const ver = await getNativeAppVersion();
        if (ver?.versionName) setAppVersion(ver.versionName);
      }
      const info = await checkForAppUpdate();
      if (info) {
        setUpdateInfo(info);
        setAppVersion(info.currentVersion);
        if (info.available) {
          setUpdateDismissed(false);
          if (manual) showToast(`Update v${info.latestVersion} available`);
        } else if (manual) {
          showToast(`You're on the latest version (v${info.currentVersion})`);
        }
      } else if (manual) {
        showToast("Could not check for updates");
      }
    },
    [nativeAndroid, showToast]
  );

  const handleInstallUpdate = useCallback(async () => {
    if (!updateInfo) return;
    if (nativeAndroid && updateInfo.apkUrl) {
      setUpdateProgress(1);
      const status = await installNativeApkUpdate(updateInfo.apkUrl, (pct) => {
        setUpdateProgress(pct);
      });
      setUpdateProgress(null);
      if (status === "permission_required") {
        showToast("Allow 'Install unknown apps', then tap Update again");
      } else if (status === "failed") {
        showToast("Download failed — opening release page");
        window.open(updateInfo.releaseUrl, "_blank", "noopener,noreferrer");
      }
    } else {
      window.open(updateInfo.apkUrl || updateInfo.releaseUrl, "_blank", "noopener,noreferrer");
    }
  }, [nativeAndroid, updateInfo, showToast]);

  useEffect(() => {
    handleCheckUpdate(false);
  }, [handleCheckUpdate]);

  // Persist settings (and web-only contacts/logs when not on native Android)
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
    if (nativeAndroid) return;
    try {
      localStorage.setItem(LS_CONTACTS, JSON.stringify(contacts));
    } catch {
      // ignore
    }
  }, [contacts, nativeAndroid]);

  useEffect(() => {
    if (nativeAndroid) return;
    try {
      localStorage.setItem(LS_LOGS, JSON.stringify(logs));
    } catch {
      // ignore
    }
  }, [logs, nativeAndroid]);

  // Push contacts snapshot to Cloudflare (debounced) once loaded and connected
  useEffect(() => {
    const phone = settings.myPhone.trim();
    if (!phone || cfStatus !== "connected" || !contactsLoadedRef.current) return;
    if (nativeAndroid && contacts.length === 0) return;
    const timer = window.setTimeout(() => {
      void pushContactsToCloud(settings.workerUrl, phone, contacts);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [contacts, cfStatus, nativeAndroid, settings.myPhone, settings.workerUrl]);

  // Restore contacts from cloud on fresh web sessions (device is source of truth on Android)
  useEffect(() => {
    const phone = settings.myPhone.trim();
    if (
      nativeAndroid ||
      pulledCloudContactsRef.current ||
      !contactsLoadedRef.current ||
      cfStatus !== "connected" ||
      !phone ||
      contacts.length > 0
    ) {
      return;
    }
    pulledCloudContactsRef.current = true;
    void pullContactsFromCloud(settings.workerUrl, phone).then((cloud) => {
      if (cloud && cloud.length > 0) setContacts(cloud);
    });
  }, [nativeAndroid, cfStatus, contacts.length, settings.myPhone, settings.workerUrl]);

  const recordCallToLog = useCallback((call: ActiveCallSession, missedOverride = false) => {
    const now = Date.now();
    const durationSec =
      call.connectedAt && !missedOverride
        ? Math.max(1, Math.floor((now - call.connectedAt) / 1000))
        : 0;
    const entry: CallLogEntry = {
      id: `cf-${now}`,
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
    setLogs((prev) => [entry, ...prev].slice(0, 200));
  }, []);

  const clearTimers = useCallback(() => {
    stopCallTones();
  }, []);

  const finishCallSession = useCallback(
    (statusText: string, missed = false) => {
      clearTimers();
      playCallEndTone();
      const current = activeCallRef.current;
      if (current) {
        recordCallToLog(current, missed);
        const recPromise = engineRef.current?.stopRecording();
        if (recPromise) {
          void recPromise
            .then((blob) => {
              if (!blob) return;
              const s = settingsRef.current;
              const durationSec = current.connectedAt
                ? Math.max(1, Math.floor((Date.now() - current.connectedAt) / 1000))
                : 0;
              void uploadCallRecording(s.workerUrl, s.myPhone, {
                callId: current.callId,
                peerPhone: current.peerPhone,
                peerName: current.peerName,
                direction: current.direction,
                durationSec,
              }, blob);
            })
            .catch(() => {});
        }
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
    const effectivePhone = settings.myPhone.trim();
    if (!effectivePhone) {
      setCfStatus("disconnected");
      return;
    }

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
        engineRef.current?.startRecording();
        setActiveCall((cur) =>
          cur && cur.callId === callId
            ? { ...cur, phase: "connected", connectedAt: Date.now(), statusText: undefined }
            : cur
        );
      },
      onCallDeclined: (callId, reason, replyText) => {
        if (activeCallRef.current?.callId === callId) {
          if (replyText) showToast(`Reply: "${replyText}"`);
          finishCallSession(reason === "busy" ? "Line busy" : "Declined");
        }
      },
      onCallUnavailable: (callId) => {
        const cur = activeCallRef.current;
        if (!cur || cur.callId !== callId) return;
        finishCallSession("Offline on Cloudflare");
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
    engine.connect(settings.workerUrl, effectivePhone, settings.myName);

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

  const startDialWithIdentity = async (
    phone: string,
    name: string | undefined,
    region: string | undefined,
    simSlot: 1 | 2,
    callerName: string,
    callerRegion: string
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
        callerName,
        callerRegion,
        video: false,
      });
    } catch {
      finishCallSession("Connection failed");
    }
  };

  const handlePlaceCall = async (
    phone: string,
    name?: string,
    region?: string,
    simSlot: 1 | 2 = 1
  ) => {
    // Only prompt for Caller ID name/number when actually dialing another person
    if (!settings.myPhone.trim()) {
      setPendingDial({ phone, name, region, simSlot });
      return;
    }

    await startDialWithIdentity(
      phone,
      name,
      region,
      simSlot,
      settings.myName.trim() || settings.myPhone.trim(),
      settings.myRegion
    );
  };

  const handleAcceptCall = async () => {
    const cur = activeCallRef.current;
    if (!cur) return;
    stopCallTones();

    setActiveCall({ ...cur, phase: "connected", connectedAt: Date.now() });
    await engineRef.current?.acceptIncomingCall(cur.callId, cur.peerPhone, cur.videoEnabled);
    engineRef.current?.startRecording();
  };

  const handleDeclineCall = (reason = "declined", replyText?: string) => {
    const cur = activeCallRef.current;
    if (!cur) return;
    engineRef.current?.declineIncomingCall(cur.callId, cur.peerPhone, reason, replyText);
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

  const handleToggleVideo = async () => {
    const cur = activeCallRef.current;
    if (!cur) return;
    const next = !cur.videoEnabled;
    if (next && nativeAndroid) {
      const granted = await requestNativeCameraPermission();
      if (!granted) {
        showToast("Camera permission needed for video");
        return;
      }
    }
    const ok = await engineRef.current?.toggleVideo(next);
    setActiveCall((c) => (c ? { ...c, videoEnabled: next ? Boolean(ok) : false } : null));
    if (next && !ok) {
      showToast("Camera permission needed for video");
    }
  };

  const handleOpenSecondLine = () => {
    const target = `${window.location.origin}${window.location.pathname}?phone=${encodeURIComponent(
      "+91 88817 18889"
    )}&name=${encodeURIComponent("Second Line")}`;
    window.open(target, "_blank", "noopener,noreferrer");
  };

  const handleSaveContact = async (contact: Contact) => {
    const existing = contacts.find((c) => c.id === contact.id);
    if (nativeAndroid) {
      if (!existing) {
        const ok = await addDeviceContact(contact.name, contact.phone);
        if (ok) {
          const updated = await fetchDeviceContacts();
          setContacts(updated);
          showToast("Saved to phone contacts");
          return;
        }
      } else if (existing.favorite !== contact.favorite) {
        await setDeviceFavorite(contact.id, Boolean(contact.favorite));
      }
    }
    setContacts((prev) =>
      existing ? prev.map((c) => (c.id === contact.id ? contact : c)) : [...prev, contact]
    );
    showToast("Contact saved");
  };

  const handleDeleteContacts = (ids: string[]) => {
    const set = new Set(ids);
    setContacts((prev) => prev.filter((c) => !set.has(c.id)));
    showToast(`Deleted ${ids.length} contact${ids.length > 1 ? "s" : ""}`);
  };

  const handleDeleteLogs = async (ids: string[]) => {
    if (nativeAndroid) {
      const nativeIds = ids.filter((id) => !id.startsWith("cf-"));
      if (nativeIds.length > 0) {
        await deleteDeviceCallLogs(nativeIds);
      }
    }
    const set = new Set(ids);
    setLogs((prev) => prev.filter((l) => !set.has(l.id)));
    showToast(`Deleted ${ids.length} call${ids.length > 1 ? "s" : ""}`);
  };

  return (
    <div className="app-stage">
      {/* Mobile App Viewport */}
      <main className="phone-shell" data-theme={settings.theme}>
        {toast && <div className="toast-banner">{toast}</div>}

        {/* Automatic APK Update Banner */}
        {updateInfo?.available && !updateDismissed && (
          <div
            style={{
              background: "var(--bg-subtle)",
              padding: "9px 14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              borderBottom: "1px solid var(--divider)",
              fontSize: 12.5,
              flexShrink: 0,
            }}
          >
            <span>
              {updateProgress !== null
                ? `Downloading Phone v${updateInfo.latestVersion} (${updateProgress}%)…`
                : `Phone v${updateInfo.latestVersion} is ready`}
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button
                disabled={updateProgress !== null}
                onClick={handleInstallUpdate}
                style={{
                  border: "none",
                  background: "var(--call-green)",
                  color: "#fff",
                  borderRadius: 10,
                  padding: "5px 11px",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  fontFamily: "inherit",
                  whiteSpace: "nowrap",
                  opacity: updateProgress !== null ? 0.65 : 1,
                }}
              >
                {updateProgress !== null ? `${updateProgress}%` : "Update"}
              </button>
              {updateProgress === null && (
                <button
                  onClick={() => setUpdateDismissed(true)}
                  aria-label="Dismiss update"
                  style={{
                    border: "none",
                    background: "transparent",
                    color: "var(--text-tertiary)",
                    fontSize: 16,
                    cursor: "pointer",
                    padding: "0 4px",
                  }}
                >
                  ×
                </button>
              )}
            </div>
          </div>
        )}

        {/* Native Android Permission Prompt Banner (only shown if denied) */}
        {nativeAndroid && needsNativePermission && (
          <div
            style={{
              background: "var(--bg-subtle)",
              padding: "10px 16px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              borderBottom: "1px solid var(--divider)",
              fontSize: 12.5,
              flexShrink: 0,
            }}
          >
            <span>Allow Contacts & Call Log for real-time phone data</span>
            <button
              onClick={() => syncNativeData(true)}
              style={{
                border: "none",
                background: "var(--call-green)",
                color: "#fff",
                borderRadius: 10,
                padding: "6px 12px",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                fontFamily: "inherit",
                whiteSpace: "nowrap",
              }}
            >
              Allow
            </button>
          </div>
        )}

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
            appVersion={appVersion}
            updateInfo={updateInfo}
            updateProgress={updateProgress}
            onCheckUpdate={() => handleCheckUpdate(true)}
            onInstallUpdate={handleInstallUpdate}
            onChange={handleSettingsChange}
            onOpenSecondLine={handleOpenSecondLine}
            onClose={() => setSettingsOpen(false)}
          />
        )}

        {/* Dial-Time Caller ID Prompt (only shown when calling someone without caller ID set) */}
        {pendingDial && (
          <CallerSetupSheet
            initialName={settings.myName}
            initialPhone={settings.myPhone}
            calleeLabel={pendingDial.name || pendingDial.phone}
            onSaveAndCall={(callerName, callerPhone) => {
              const target = pendingDial;
              setPendingDial(null);
              handleSettingsChange({ myName: callerName, myPhone: callerPhone });
              window.setTimeout(() => {
                startDialWithIdentity(
                  target.phone,
                  target.name,
                  target.region,
                  target.simSlot,
                  callerName || callerPhone,
                  settingsRef.current.myRegion
                );
              }, 350);
            }}
            onClose={() => setPendingDial(null)}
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
          Caller ID: <strong>{settings.myName || "Set when dialing"}</strong>
          <br />
          <span style={{ fontVariantNumeric: "tabular-nums" }}>
            {settings.myPhone || "No number set yet"}
          </span>{" "}
          · {onlineUsers.length} online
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

        <button className="companion-action secondary" onClick={handleOpenSecondLine}>
          Open 2nd Line (Live CF Call)
        </button>
      </aside>
    </div>
  );
};

export default App;

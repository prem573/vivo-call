import React, { useState } from "react";
import type { AppSettings, CallBgTheme, CallLogEntry, Contact, OnlineUser } from "../types";
import type { UpdateInfo } from "../services/autoUpdate";
import { formatDuration } from "../data/seed";

interface SettingsSheetProps {
  settings: AppSettings;
  cfStatus: "connecting" | "connected" | "disconnected";
  onlineUsers: OnlineUser[];
  appVersion: string;
  updateInfo: UpdateInfo | null;
  updateProgress: number | null;
  onCheckUpdate: () => void;
  onInstallUpdate: () => void;
  onChange: (patch: Partial<AppSettings>) => void;
  onOpenSecondLine: () => void;
  onClose: () => void;
}

const CALL_BG_OPTIONS: Array<{ id: CallBgTheme; label: string }> = [
  { id: "teal-indigo", label: "Teal Indigo" },
  { id: "pastel-ribbon", label: "Pastel Ribbon" },
  { id: "midnight-rose", label: "Midnight Rose" },
  { id: "emerald-dusk", label: "Emerald Dusk" },
];

export const SettingsSheet: React.FC<SettingsSheetProps> = ({
  settings,
  cfStatus,
  onlineUsers,
  appVersion,
  updateInfo,
  updateProgress,
  onCheckUpdate,
  onInstallUpdate,
  onChange,
  onOpenSecondLine,
  onClose,
}) => {
  const [name, setName] = useState(settings.myName);
  const [phone, setPhone] = useState(settings.myPhone);
  const [region, setRegion] = useState(settings.myRegion);
  const [sim1, setSim1] = useState(settings.sim1Label);
  const [sim2, setSim2] = useState(settings.sim2Label);

  const handleSave = () => {
    onChange({
      myName: name.trim(),
      myPhone: phone.trim(),
      myRegion: region.trim(),
      sim1Label: sim1.trim() || "SIM 1",
      sim2Label: sim2.trim() || "SIM 2",
    });
    onClose();
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
          <h3 className="sheet-title" style={{ margin: 0 }}>Customize & Cloudflare</h3>
          <span className={`cf-pill ${cfStatus === "connected" ? "online" : ""}`}>
            <span className="cf-dot" />
            {cfStatus === "connected" ? `CF Live (${onlineUsers.length})` : cfStatus}
          </span>
        </div>

        {/* App Theme */}
        <div className="form-field">
          <label>App Appearance</label>
          <div className="companion-btn-row">
            <button
              className={`companion-chip ${settings.theme === "light" ? "active" : ""}`}
              onClick={() => onChange({ theme: "light" })}
            >
              Light
            </button>
            <button
              className={`companion-chip ${settings.theme === "dark" ? "active" : ""}`}
              onClick={() => onChange({ theme: "dark" })}
            >
              AMOLED Dark
            </button>
          </div>
        </div>

        {/* Call Screen Background */}
        <div className="form-field">
          <label>Call Screen Wallpaper</label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            {CALL_BG_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                className={`companion-chip ${settings.callBgTheme === opt.id ? "active" : ""}`}
                onClick={() => onChange({ callBgTheme: opt.id })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* SIM Mode */}
        <div className="form-field">
          <label>Dial Button Layout</label>
          <div className="companion-btn-row">
            <button
              className={`companion-chip ${settings.simMode === "single" ? "active" : ""}`}
              onClick={() => onChange({ simMode: "single" })}
            >
              Single Call Button
            </button>
            <button
              className={`companion-chip ${settings.simMode === "dual" ? "active" : ""}`}
              onClick={() => onChange({ simMode: "dual" })}
            >
              Dual SIM Split
            </button>
          </div>
        </div>

        {settings.simMode === "dual" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div className="form-field">
              <label>SIM 1 Label</label>
              <input className="form-input" value={sim1} onChange={(e) => setSim1(e.target.value)} />
            </div>
            <div className="form-field">
              <label>SIM 2 Label</label>
              <input className="form-input" value={sim2} onChange={(e) => setSim2(e.target.value)} />
            </div>
          </div>
        )}

        {/* Caller ID (shown only when dialing another person) */}
        <div className="form-field">
          <label>Caller ID Name (shown when you call someone)</label>
          <input
            className="form-input"
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="form-field">
          <label>Your Phone Number</label>
          <input
            className="form-input"
            placeholder="+91 ..."
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        <div className="form-field">
          <label>Region / Carrier Label</label>
          <input
            className="form-input"
            placeholder="Optional"
            value={region}
            onChange={(e) => setRegion(e.target.value)}
          />
        </div>

        {/* Auto-Updates */}
        <div className="form-field">
          <label>App Version & Auto-Updates (v{appVersion})</label>
          <div className="companion-btn-row">
            {updateInfo?.available ? (
              <button
                className="sheet-btn primary"
                style={{ width: "100%" }}
                disabled={updateProgress !== null}
                onClick={onInstallUpdate}
              >
                {updateProgress !== null
                  ? `Downloading v${updateInfo.latestVersion} (${updateProgress}%)…`
                  : `Install Update v${updateInfo.latestVersion}`}
              </button>
            ) : (
              <button
                className="sheet-btn secondary"
                style={{ width: "100%" }}
                onClick={onCheckUpdate}
              >
                Check for Updates
              </button>
            )}
          </div>
        </div>

        {/* Quick Actions */}
        <div className="sheet-btn-row" style={{ marginBottom: 10 }}>
          <button className="sheet-btn secondary" onClick={onOpenSecondLine}>
            Open 2nd Line
          </button>
          <button className="sheet-btn primary" onClick={handleSave}>
            Save Changes
          </button>
        </div>
      </div>
    </div>
  );
};

interface ContactSheetProps {
  contact: Contact | null;
  isNew?: boolean;
  onSave: (contact: Contact) => void;
  onDelete?: (id: string) => void;
  onCall?: (contact: Contact) => void;
  onClose: () => void;
}

export const ContactSheet: React.FC<ContactSheetProps> = ({
  contact,
  isNew = false,
  onSave,
  onDelete,
  onCall,
  onClose,
}) => {
  const [name, setName] = useState(contact?.name || "");
  const [phone, setPhone] = useState(contact?.phone || "");
  const [region, setRegion] = useState(contact?.region || "Cloudflare VoLTE");
  const [group, setGroup] = useState(contact?.group || "Friends");
  const [favorite, setFavorite] = useState(Boolean(contact?.favorite));

  const handleSubmit = () => {
    if (!name.trim() || !phone.trim()) return;
    onSave({
      id: contact?.id || `c-${Date.now()}`,
      name: name.trim(),
      phone: phone.trim(),
      region: region.trim() || "Mobile",
      group: group.trim() || "General",
      syncedGoogle: contact?.syncedGoogle ?? true,
      favorite,
    });
    onClose();
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <h3 className="sheet-title">{isNew ? "New Contact" : contact?.name}</h3>

        {!isNew && contact && onCall && (
          <div className="sheet-btn-row" style={{ marginBottom: 14 }}>
            <button
              className="sheet-btn primary"
              onClick={() => {
                onClose();
                onCall(contact);
              }}
            >
              Voice Call
            </button>
            <button
              className="sheet-btn secondary"
              onClick={() => setFavorite((f) => !f)}
            >
              {favorite ? "★ Favorited" : "☆ Add Favorite"}
            </button>
          </div>
        )}

        <div className="form-field">
          <label>Name</label>
          <input
            className="form-input"
            placeholder="Full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="form-field">
          <label>Phone Number</label>
          <input
            className="form-input"
            placeholder="+91 98480 12345"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div className="form-field">
            <label>Region</label>
            <input className="form-input" value={region} onChange={(e) => setRegion(e.target.value)} />
          </div>
          <div className="form-field">
            <label>Group</label>
            <input className="form-input" value={group} onChange={(e) => setGroup(e.target.value)} />
          </div>
        </div>

        <div className="sheet-btn-row">
          {!isNew && contact && onDelete && (
            <button
              className="sheet-btn danger"
              onClick={() => {
                onDelete(contact.id);
                onClose();
              }}
            >
              Delete
            </button>
          )}
          <button className="sheet-btn primary" onClick={handleSubmit}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
};

interface LogDetailSheetProps {
  log: CallLogEntry;
  onCall: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export const LogDetailSheet: React.FC<LogDetailSheetProps> = ({
  log,
  onCall,
  onDelete,
  onClose,
}) => (
  <div className="sheet-backdrop" onClick={onClose}>
    <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
      <div className="sheet-handle" />
      <h3 className="sheet-title">{log.name}</h3>
      <div style={{ fontSize: 14, color: "var(--text-secondary)", marginBottom: 14 }}>
        <div>{log.phone} {log.region ? `· ${log.region}` : ""}</div>
        <div style={{ marginTop: 4 }}>
          {log.direction.toUpperCase()} · {log.timeLabel}
          {log.durationSec > 0 ? ` · ${formatDuration(log.durationSec)}` : ""}
        </div>
        {log.note && (
          <div
            style={{
              marginTop: 10,
              padding: "10px 12px",
              borderRadius: 12,
              background: "var(--bg-subtle)",
              color: "var(--text-primary)",
            }}
          >
            <strong>Call Note:</strong> {log.note}
          </div>
        )}
      </div>
      <div className="sheet-btn-row">
        <button
          className="sheet-btn danger"
          onClick={() => {
            onDelete();
            onClose();
          }}
        >
          Remove
        </button>
        <button
          className="sheet-btn primary"
          onClick={() => {
            onClose();
            onCall();
          }}
        >
          Call Back
        </button>
      </div>
    </div>
  </div>
);

interface CallerSetupSheetProps {
  initialName: string;
  initialPhone: string;
  calleeLabel: string;
  onSaveAndCall: (name: string, phone: string) => void;
  onClose: () => void;
}

export const CallerSetupSheet: React.FC<CallerSetupSheetProps> = ({
  initialName,
  initialPhone,
  calleeLabel,
  onSaveAndCall,
  onClose,
}) => {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);

  const canSubmit = phone.trim().length > 0;

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <h3 className="sheet-title">Caller ID for {calleeLabel}</h3>
        <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 14 }}>
          Enter the name and number the other person will see when you call them.
        </div>
        <div className="form-field">
          <label>Your Name (shown to receiver)</label>
          <input
            className="form-input"
            placeholder="e.g. Prem"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </div>
        <div className="form-field">
          <label>Your Phone Number</label>
          <input
            className="form-input"
            placeholder="+91 ..."
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        <div className="sheet-btn-row">
          <button className="sheet-btn secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            className="sheet-btn primary"
            disabled={!canSubmit}
            style={{ opacity: canSubmit ? 1 : 0.5 }}
            onClick={() => {
              if (!canSubmit) return;
              onSaveAndCall(name.trim(), phone.trim());
            }}
          >
            Save & Call
          </button>
        </div>
      </div>
    </div>
  );
};

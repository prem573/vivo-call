import React, { useMemo, useRef, useState } from "react";
import type { AppSettings, CallLogEntry, Contact, OnlineUser } from "../types";
import { matchesT9, normalizePhoneKey } from "../data/seed";
import { playDtmfTone, triggerHaptic } from "../utils/audio";
import {
  BackspaceTagIcon,
  CallDirectionIcon,
  CheckboxHeaderIcon,
  ChevronRightIcon,
  DialpadDotsIcon,
  PhoneSolidIcon,
  SearchHeaderIcon,
  TwoRingMenuIcon,
  VoicemailSubIcon,
} from "./Icons";

interface DialScreenProps {
  logs: CallLogEntry[];
  contacts: Contact[];
  onlineUsers: OnlineUser[];
  settings: AppSettings;
  clipboardSuggestion: string | null;
  onDismissClipboard: () => void;
  onPlaceCall: (phone: string, name?: string, region?: string, simSlot?: 1 | 2) => void;
  onDeleteLogs: (ids: string[]) => void;
  onSelectLogDetail: (log: CallLogEntry) => void;
  onOpenSettings: () => void;
}

const KEYS: Array<{ digit: string; sub?: string; voicemail?: boolean }> = [
  { digit: "1", voicemail: true },
  { digit: "2", sub: "ABC" },
  { digit: "3", sub: "DEF" },
  { digit: "4", sub: "GHI" },
  { digit: "5", sub: "JKL" },
  { digit: "6", sub: "MNO" },
  { digit: "7", sub: "PQRS" },
  { digit: "8", sub: "TUV" },
  { digit: "9", sub: "WXYZ" },
  { digit: "*" },
  { digit: "0", sub: "+" },
  { digit: "#" },
];

export const DialScreen: React.FC<DialScreenProps> = ({
  logs,
  contacts,
  onlineUsers,
  settings,
  clipboardSuggestion,
  onDismissClipboard,
  onPlaceCall,
  onDeleteLogs,
  onSelectLogDetail,
  onOpenSettings,
}) => {
  const [filter, setFilter] = useState<"all" | "missed">("all");
  const [dialpadOpen, setDialpadOpen] = useState(true);
  const [dialInput, setDialInput] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const longPressRef = useRef<number | null>(null);

  const onlineKeys = useMemo(() => new Set(onlineUsers.map((u) => u.key)), [onlineUsers]);

  const filteredLogs = useMemo(() => {
    let list = filter === "missed" ? logs.filter((l) => l.direction === "missed") : logs;
    if (searchOpen && searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (l) => l.name.toLowerCase().includes(q) || l.phone.toLowerCase().includes(q)
      );
    }
    return list;
  }, [logs, filter, searchOpen, searchQuery]);

  const t9Matches = useMemo(() => {
    if (!dialInput.trim()) return [];
    return contacts.filter((c) => matchesT9(c, dialInput)).slice(0, 6);
  }, [contacts, dialInput]);

  const handleDigit = (digit: string) => {
    playDtmfTone(digit, settings.dialpadTones);
    triggerHaptic(8, settings.haptics);
    setDialInput((prev) => (prev.length < 24 ? prev + digit : prev));
  };

  const handleBackspace = () => {
    triggerHaptic(6, settings.haptics);
    setDialInput((prev) => prev.slice(0, -1));
  };

  const handleCallPress = (simSlot: 1 | 2 = 1) => {
    triggerHaptic(14, settings.haptics);
    if (dialInput.trim()) {
      const matched = contacts.find(
        (c) => normalizePhoneKey(c.phone) === normalizePhoneKey(dialInput)
      );
      onPlaceCall(dialInput.trim(), matched?.name, matched?.region, simSlot);
      return;
    }
    // Redial last dialed number if input is empty (authentic ODialer behavior)
    if (logs.length > 0) {
      setDialInput(logs[0].phone);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDeleteSelected = () => {
    if (selectedIds.size > 0) {
      onDeleteLogs(Array.from(selectedIds));
    }
    setSelectedIds(new Set());
    setSelectMode(false);
  };

  return (
    <div className="screen-body">
      {/* Top Bar */}
      <div className="top-header">
        <h1 className="top-title">{selectMode ? `${selectedIds.size} selected` : "Dial"}</h1>
        <div className="top-actions">
          {selectMode ? (
            <>
              <button
                className="search-cancel-btn"
                style={{ color: "var(--missed-red)", fontWeight: 600 }}
                onClick={handleDeleteSelected}
              >
                Delete
              </button>
              <button
                className="search-cancel-btn"
                onClick={() => {
                  setSelectMode(false);
                  setSelectedIds(new Set());
                }}
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                className="icon-btn"
                aria-label="Multi-select"
                onClick={() => setSelectMode(true)}
              >
                <CheckboxHeaderIcon size={21} />
              </button>
              <button
                className="icon-btn"
                aria-label="Search calls"
                onClick={() => {
                  setSearchOpen((v) => !v);
                  setSearchQuery("");
                }}
              >
                <SearchHeaderIcon size={21} />
              </button>
              <button
                className="icon-btn"
                aria-label="Settings and customization"
                onClick={onOpenSettings}
              >
                <TwoRingMenuIcon size={21} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Optional Search Bar */}
      {searchOpen && (
        <div className="search-bar-row">
          <div className="search-pill">
            <SearchHeaderIcon size={16} color="var(--text-tertiary)" />
            <input
              className="search-input"
              placeholder="Search call history"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
            />
          </div>
          <button
            className="search-cancel-btn"
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery("");
            }}
          >
            Cancel
          </button>
        </div>
      )}

      {/* All | Missed Segmented Toggle */}
      {!dialInput && (
        <div className="segment-wrap">
          <div className="segment-control" role="tablist">
            <button
              role="tab"
              aria-selected={filter === "all"}
              className={`segment-btn ${filter === "all" ? "active" : ""}`}
              onClick={() => setFilter("all")}
            >
              All
            </button>
            <button
              role="tab"
              aria-selected={filter === "missed"}
              className={`segment-btn ${filter === "missed" ? "active" : ""}`}
              onClick={() => setFilter("missed")}
            >
              Missed
            </button>
          </div>
        </div>
      )}

      {/* T9 Match Results OR Call History List */}
      <div className="scroll-list" onScroll={() => { if (dialpadOpen && !dialInput) setDialpadOpen(false); }}>
        {dialInput ? (
          <>
            {t9Matches.map((c) => {
              const isOnline = onlineKeys.has(normalizePhoneKey(c.phone));
              return (
                <div
                  key={c.id}
                  className="call-row"
                  onClick={() => onPlaceCall(c.phone, c.name, c.region, 1)}
                >
                  <div className="call-row-dir" />
                  <div className="call-row-main">
                    <div className="call-row-name">
                      <span>{c.name}</span>
                      {isOnline && <span className="online-badge-dot" title="Online on Cloudflare" />}
                    </div>
                    <div className="call-row-sub">
                      <span className="tech-badge">VoLTE</span>
                      <span>{c.phone}</span>
                    </div>
                  </div>
                  <div className="call-row-right">
                    <span className="call-row-time">{c.region?.split(" ")[0] || "Mobile"}</span>
                  </div>
                </div>
              );
            })}
            {t9Matches.length === 0 && (
              <div
                className="call-row"
                onClick={() => onPlaceCall(dialInput, undefined, "Cloudflare VoLTE", 1)}
              >
                <div className="call-row-dir" />
                <div className="call-row-main">
                  <div className="call-row-name" style={{ color: "var(--call-green)" }}>
                    Call {dialInput}
                  </div>
                  <div className="call-row-sub">Via Cloudflare Voice</div>
                </div>
              </div>
            )}
          </>
        ) : (
          filteredLogs.map((log) => {
            const isMissed = log.direction === "missed";
            const isOnline = onlineKeys.has(normalizePhoneKey(log.phone));
            const checked = selectedIds.has(log.id);
            return (
              <div
                key={log.id}
                className="call-row"
                onClick={() => {
                  if (selectMode) {
                    toggleSelect(log.id);
                  } else {
                    onPlaceCall(log.phone, log.name, log.region, log.simSlot || 1);
                  }
                }}
              >
                <div className="call-row-dir">
                  {selectMode ? (
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(log.id)}
                      onClick={(e) => e.stopPropagation()}
                    />
                  ) : !isMissed ? (
                    <CallDirectionIcon
                      direction={log.direction === "outgoing" ? "outgoing" : "incoming"}
                    />
                  ) : null}
                </div>
                <div className="call-row-main">
                  <div className={`call-row-name ${isMissed ? "missed" : ""}`}>
                    <span>{log.name}</span>
                    {isOnline && <span className="online-badge-dot" title="Online on Cloudflare" />}
                  </div>
                  <div className="call-row-sub">
                    {log.volte && <span className="tech-badge">VoLTE</span>}
                    {log.hd && <span className="tech-badge">HD</span>}
                    {log.rangOnce && <span className="rang-once">Rang once</span>}
                    <span>{log.phone}</span>
                  </div>
                </div>
                <div className="call-row-right">
                  <span className="call-row-time">{log.timeLabel}</span>
                  <button
                    className="chevron-pill"
                    aria-label="Call details"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectLogDetail(log);
                    }}
                  >
                    <ChevronRightIcon size={13} />
                  </button>
                </div>
              </div>
            );
          })
        )}
        {!dialInput && filteredLogs.length === 0 && (
          <div style={{ textAlign: "center", padding: "56px 24px", color: "var(--text-secondary)", fontSize: 14 }}>
            {filter === "missed" ? "No missed calls" : "No recent calls yet"}
          </div>
        )}
        <div style={{ height: dialpadOpen ? 12 : 90 }} />
      </div>

      {/* Collapsed Floating Dialpad FAB (Images 6 & 7) */}
      {!dialpadOpen && (
        <button
          className="dialpad-fab"
          aria-label="Open dialpad"
          onClick={() => {
            triggerHaptic(8, settings.haptics);
            setDialpadOpen(true);
          }}
        >
          <DialpadDotsIcon
            size={28}
            color={settings.theme === "dark" ? "#A3A3A3" : "#707070"}
            accentBottomDot={settings.theme === "light"}
          />
        </button>
      )}

      {/* Open T9 Dialpad Sheet (Images 1 & 4) */}
      {dialpadOpen && (
        <div className="dialpad-sheet">
          {/* Clipboard Paste Bubble (Image 1) */}
          {clipboardSuggestion && !dialInput && (
            <button
              className="clipboard-bubble"
              onClick={() => {
                setDialInput(clipboardSuggestion);
                onDismissClipboard();
              }}
            >
              <span className="clipboard-bubble-num">{clipboardSuggestion}</span>
              <span className="clipboard-bubble-sub">Paste copied number</span>
            </button>
          )}

          {dialInput && (
            <div className="dialed-display">
              <div className="dialed-number">{dialInput}</div>
              {t9Matches[0] && (
                <div className="dialed-match-hint">
                  {t9Matches[0].name} · {t9Matches[0].phone}
                </div>
              )}
            </div>
          )}

          <div className="keypad-grid">
            {KEYS.map((k) => (
              <button
                key={k.digit}
                className="keypad-key"
                onClick={() => handleDigit(k.digit)}
                onPointerDown={() => {
                  if (k.digit === "0") {
                    longPressRef.current = window.setTimeout(() => {
                      setDialInput((prev) => prev.slice(0, -1) + "+");
                      triggerHaptic(12, settings.haptics);
                    }, 480);
                  }
                }}
                onPointerUp={() => {
                  if (longPressRef.current) clearTimeout(longPressRef.current);
                }}
                onPointerLeave={() => {
                  if (longPressRef.current) clearTimeout(longPressRef.current);
                }}
              >
                <span className="keypad-digit">{k.digit}</span>
                <span className="keypad-sub">
                  {k.voicemail ? (
                    <VoicemailSubIcon size={15} color="var(--text-secondary)" />
                  ) : (
                    k.sub || ""
                  )}
                </span>
              </button>
            ))}
          </div>

          <div className="dialpad-actions">
            <button
              className="dialpad-side-btn"
              aria-label="Hide dialpad"
              onClick={() => {
                triggerHaptic(6, settings.haptics);
                setDialpadOpen(false);
              }}
            >
              <DialpadDotsIcon size={24} color="var(--text-primary)" />
            </button>

            {settings.simMode === "dual" ? (
              <div className="call-btn-dual">
                <button
                  className="call-btn-dual-half"
                  onClick={() => handleCallPress(1)}
                >
                  <PhoneSolidIcon size={17} color="#FFFFFF" />
                  <span>{settings.sim1Label}</span>
                </button>
                <div className="call-btn-dual-divider" />
                <button
                  className="call-btn-dual-half"
                  onClick={() => handleCallPress(2)}
                >
                  <PhoneSolidIcon size={17} color="#FFFFFF" />
                  <span>{settings.sim2Label}</span>
                </button>
              </div>
            ) : (
              <button
                className="call-btn-single"
                aria-label="Call"
                onClick={() => handleCallPress(1)}
              >
                <PhoneSolidIcon size={26} color="#FFFFFF" />
              </button>
            )}

            <button
              className="dialpad-side-btn"
              aria-label="Backspace"
              onClick={handleBackspace}
              onPointerDown={() => {
                longPressRef.current = window.setTimeout(() => {
                  setDialInput("");
                  triggerHaptic(14, settings.haptics);
                }, 520);
              }}
              onPointerUp={() => {
                if (longPressRef.current) clearTimeout(longPressRef.current);
              }}
              onPointerLeave={() => {
                if (longPressRef.current) clearTimeout(longPressRef.current);
              }}
            >
              <BackspaceTagIcon
                size={34}
                bg="var(--backspace-bg)"
                color="var(--backspace-color)"
              />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

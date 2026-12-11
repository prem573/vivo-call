import React, { useMemo, useRef, useState } from "react";
import type { AppSettings, Contact, OnlineUser } from "../types";
import { normalizePhoneKey } from "../data/seed";
import {
  CheckboxHeaderIcon,
  ChevronRightIcon,
  GroupsAvatarIcon,
  PersonAvatarIcon,
  PlusIcon,
  SearchHeaderIcon,
  TwoRingMenuIcon,
} from "./Icons";

interface ContactsScreenProps {
  contacts: Contact[];
  onlineUsers: OnlineUser[];
  settings: AppSettings;
  onPlaceCall: (phone: string, name?: string, region?: string) => void;
  onSelectContact: (contact: Contact) => void;
  onAddContact: () => void;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onDeleteContacts: (ids: string[]) => void;
}

const ALPHABET = [
  "#",
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
  "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z",
];

function getBucket(name: string): string {
  const first = name.trim().charAt(0).toUpperCase();
  if (first >= "A" && first <= "Z") return first;
  return "#";
}

export const ContactsScreen: React.FC<ContactsScreenProps> = ({
  contacts,
  onlineUsers,
  settings,
  onPlaceCall,
  onSelectContact,
  onAddContact,
  onOpenProfile,
  onOpenSettings,
  onDeleteContacts,
}) => {
  const [searchFocused, setSearchFocused] = useState(false);
  const [query, setQuery] = useState("");
  const [activeLetter, setActiveLetter] = useState<string>("#");
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const onlineKeys = useMemo(() => new Set(onlineUsers.map((u) => u.key)), [onlineUsers]);

  const groups = useMemo(() => {
    const map = new Map<string, number>();
    contacts.forEach((c) => {
      const g = c.group || "General";
      map.set(g, (map.get(g) || 0) + 1);
    });
    return Array.from(map.entries());
  }, [contacts]);

  const filteredContacts = useMemo(() => {
    let list = [...contacts];
    if (activeGroup) {
      list = list.filter((c) => (c.group || "General") === activeGroup);
    }
    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter(
        (c) => c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)
      );
    }
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [contacts, query, activeGroup]);

  const grouped = useMemo(() => {
    const map = new Map<string, Contact[]>();
    for (const c of filteredContacts) {
      const b = getBucket(c.name);
      if (!map.has(b)) map.set(b, []);
      map.get(b)!.push(c);
    }
    const keys = Array.from(map.keys()).sort((a, b) => {
      if (a === "#") return -1;
      if (b === "#") return 1;
      return a.localeCompare(b);
    });
    return keys.map((letter) => ({ letter, items: map.get(letter)! }));
  }, [filteredContacts]);

  const scrollToLetter = (letter: string) => {
    setActiveLetter(letter);
    const el = sectionRefs.current[letter];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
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

  return (
    <div className="screen-body">
      {/* Header (hidden smoothly when search is focused — Image 8) */}
      {!searchFocused && (
        <div className="top-header">
          <h1 className="top-title">
            {selectMode
              ? `${selectedIds.size} selected`
              : activeGroup
                ? activeGroup
                : "Contacts"}
          </h1>
          <div className="top-actions">
            {selectMode ? (
              <>
                <button
                  className="search-cancel-btn"
                  style={{ color: "var(--missed-red)", fontWeight: 600 }}
                  onClick={() => {
                    onDeleteContacts(Array.from(selectedIds));
                    setSelectedIds(new Set());
                    setSelectMode(false);
                  }}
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
            ) : activeGroup ? (
              <button className="search-cancel-btn" onClick={() => setActiveGroup(null)}>
                All
              </button>
            ) : (
              <>
                <button
                  className="icon-btn"
                  aria-label="Multi-select contacts"
                  onClick={() => setSelectMode(true)}
                >
                  <CheckboxHeaderIcon size={21} />
                </button>
                <button
                  className="icon-btn"
                  aria-label="Settings"
                  onClick={onOpenSettings}
                >
                  <TwoRingMenuIcon size={21} />
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Search Pill Row (Images 5 & 8) */}
      <div className="search-bar-row" style={searchFocused ? { paddingTop: 14 } : undefined}>
        <div className="search-pill">
          <SearchHeaderIcon size={17} color="var(--text-tertiary)" />
          <input
            className="search-input"
            placeholder={`${contacts.length} contacts`}
            value={query}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {searchFocused && (
          <button
            className="search-cancel-btn"
            onClick={() => {
              setSearchFocused(false);
              setQuery("");
            }}
          >
            Cancel
          </button>
        )}
      </div>

      {/* Contacts List + A-Z Rail */}
      <div className="contacts-body">
        <div className="scroll-list" style={{ width: "100%" }}>
          {/* My Profile + Groups rows (when not searching/filtering) */}
          {!query && !activeGroup && (
            <>
              <div className="contact-row" onClick={onOpenProfile}>
                <div className="contact-avatar">
                  <PersonAvatarIcon size={24} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="contact-name">{settings.myName || "My Profile"}</div>
                  {settings.myPhone && <div className="contact-sub">{settings.myPhone}</div>}
                </div>
                <ChevronRightIcon size={16} color="var(--text-tertiary)" />
              </div>

              <div
                className="contact-row"
                onClick={() => setActiveGroup(groups[0]?.[0] || "Family")}
              >
                <div className="contact-avatar">
                  <GroupsAvatarIcon size={23} />
                </div>
                <div className="contact-name">Groups</div>
                <ChevronRightIcon size={16} color="var(--text-tertiary)" />
              </div>

              {/* Group quick pills */}
              <div style={{ display: "flex", gap: 6, padding: "8px 20px 2px", overflowX: "auto" }}>
                {groups.map(([g, count]) => (
                  <button
                    key={g}
                    onClick={() => setActiveGroup(g)}
                    style={{
                      border: "none",
                      background: "var(--bg-subtle)",
                      color: "var(--text-secondary)",
                      borderRadius: 999,
                      padding: "4px 11px",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                      fontFamily: "inherit",
                    }}
                  >
                    {g} ({count})
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Alphabetical Sections */}
          {grouped.map(({ letter, items }) => (
            <div
              key={letter}
              ref={(el) => {
                sectionRefs.current[letter] = el;
              }}
            >
              <div className="section-square-wrap">
                <div className="section-square">{letter}</div>
              </div>
              {items.map((c) => {
                const isOnline = onlineKeys.has(normalizePhoneKey(c.phone));
                return (
                  <div
                    key={c.id}
                    className="contact-row"
                    onClick={() => {
                      if (selectMode) {
                        toggleSelect(c.id);
                      } else {
                        onSelectContact(c);
                      }
                    }}
                  >
                    {selectMode ? (
                      <input
                        type="checkbox"
                        checked={selectedIds.has(c.id)}
                        onChange={() => toggleSelect(c.id)}
                        onClick={(e) => e.stopPropagation()}
                      />
                    ) : (
                      <div className="contact-avatar">
                        {c.name.trim().charAt(0).toUpperCase() || <PersonAvatarIcon size={22} />}
                      </div>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="contact-name">
                        <span>{c.name}</span>
                        {isOnline && <span className="online-badge-dot" title="Online on Cloudflare" />}
                      </div>
                      {query && <div className="contact-sub">{c.phone}</div>}
                    </div>
                    {c.syncedGoogle && <span className="google-g-badge">G</span>}
                  </div>
                );
              })}
            </div>
          ))}

          {grouped.length === 0 && (
            <div style={{ textAlign: "center", padding: "48px 20px", color: "var(--text-secondary)" }}>
              No contacts found
            </div>
          )}

          <div style={{ height: 90 }} />
        </div>

        {/* Dim Backdrop when search is focused & empty (Image 8) */}
        {searchFocused && !query && (
          <div
            className="search-dim-overlay"
            onClick={() => setSearchFocused(false)}
          />
        )}

        {/* Right A-Z Fast-Scroll Rail (Image 5) */}
        {!searchFocused && (
          <div className="az-rail" aria-label="Alphabetical index">
            {ALPHABET.map((l) => (
              <button
                key={l}
                className={`az-letter ${activeLetter === l ? "active" : ""}`}
                onClick={() => scrollToLetter(l)}
              >
                {l}
              </button>
            ))}
          </div>
        )}

        {/* Bottom-right circular + FAB (Image 5) */}
        {!searchFocused && (
          <button
            className="contacts-fab"
            aria-label="Add contact"
            onClick={onAddContact}
          >
            <PlusIcon size={26} color="#FFFFFF" />
          </button>
        )}
      </div>
    </div>
  );
};

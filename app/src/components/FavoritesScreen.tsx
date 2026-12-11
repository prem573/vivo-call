import React, { useMemo } from "react";
import type { Contact, OnlineUser } from "../types";
import { normalizePhoneKey } from "../data/seed";
import { ChevronRightIcon, PhoneSolidIcon, StarTabIcon, TwoRingMenuIcon } from "./Icons";

interface FavoritesScreenProps {
  contacts: Contact[];
  onlineUsers: OnlineUser[];
  onPlaceCall: (phone: string, name?: string, region?: string) => void;
  onSelectContact: (contact: Contact) => void;
  onOpenSettings: () => void;
}

export const FavoritesScreen: React.FC<FavoritesScreenProps> = ({
  contacts,
  onlineUsers,
  onPlaceCall,
  onSelectContact,
  onOpenSettings,
}) => {
  const favorites = useMemo(
    () => contacts.filter((c) => c.favorite).sort((a, b) => a.name.localeCompare(b.name)),
    [contacts]
  );
  const onlineKeys = useMemo(() => new Set(onlineUsers.map((u) => u.key)), [onlineUsers]);

  return (
    <div className="screen-body">
      <div className="top-header">
        <h1 className="top-title">Favorites</h1>
        <div className="top-actions">
          <button className="icon-btn" aria-label="Settings" onClick={onOpenSettings}>
            <TwoRingMenuIcon size={21} />
          </button>
        </div>
      </div>

      <div className="scroll-list">
        {favorites.map((c) => {
          const isOnline = onlineKeys.has(normalizePhoneKey(c.phone));
          return (
            <div
              key={c.id}
              className="contact-row"
              style={{ paddingRight: 18 }}
              onClick={() => onPlaceCall(c.phone, c.name, c.region)}
            >
              <div className="contact-avatar">
                {c.name.trim().charAt(0).toUpperCase()}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="contact-name">
                  <span>{c.name}</span>
                  {isOnline && <span className="online-badge-dot" title="Online on Cloudflare" />}
                </div>
                <div className="contact-sub">{c.phone}</div>
              </div>
              <button
                className="icon-btn"
                aria-label={`Call ${c.name}`}
                style={{ color: "var(--call-green)" }}
                onClick={(e) => {
                  e.stopPropagation();
                  onPlaceCall(c.phone, c.name, c.region);
                }}
              >
                <PhoneSolidIcon size={20} color="var(--call-green)" />
              </button>
              <button
                className="chevron-pill"
                aria-label="Contact info"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectContact(c);
                }}
              >
                <ChevronRightIcon size={13} />
              </button>
            </div>
          );
        })}

        {favorites.length === 0 && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "80px 32px",
              textAlign: "center",
              color: "var(--text-secondary)",
              gap: 12,
            }}
          >
            <StarTabIcon size={38} color="var(--tab-inactive)" />
            <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)" }}>
              No favorite contacts yet
            </div>
            <div style={{ fontSize: 13 }}>
              Tap any contact in Contacts and star them for instant one-tap calling.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

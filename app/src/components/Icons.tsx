import React from "react";

interface IconProps {
  size?: number;
  color?: string;
  className?: string;
}

export const CheckboxHeaderIcon: React.FC<IconProps> = ({ size = 22, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <rect x="3.2" y="3.2" width="17.6" height="17.6" rx="2.8" stroke={color} strokeWidth="1.9" />
    <path d="M8 12.2L10.9 15.1L16.4 9.2" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const SearchHeaderIcon: React.FC<IconProps> = ({ size = 22, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="11" cy="11" r="7" stroke={color} strokeWidth="2" />
    <path d="M16.2 16.2L20.5 20.5" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

/** Signature ColorOS / ODialer stacked two-ring menu icon */
export const TwoRingMenuIcon: React.FC<IconProps> = ({ size = 22, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="7.5" r="2.7" stroke={color} strokeWidth="2" />
    <circle cx="12" cy="16.5" r="2.7" stroke={color} strokeWidth="2" />
  </svg>
);

export const ChevronRightIcon: React.FC<IconProps> = ({ size = 14, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M9.5 6L15.5 12L9.5 18" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const DialpadDotsIcon: React.FC<IconProps & { accentBottomDot?: boolean }> = ({
  size = 24,
  color = "currentColor",
  accentBottomDot = false,
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="6.5" cy="5.5" r="1.75" fill={color} />
    <circle cx="12" cy="5.5" r="1.75" fill={color} />
    <circle cx="17.5" cy="5.5" r="1.75" fill={color} />
    <circle cx="6.5" cy="10.5" r="1.75" fill={color} />
    <circle cx="12" cy="10.5" r="1.75" fill={color} />
    <circle cx="17.5" cy="10.5" r="1.75" fill={color} />
    <circle cx="6.5" cy="15.5" r="1.75" fill={color} />
    <circle cx="12" cy="15.5" r="1.75" fill={color} />
    <circle cx="17.5" cy="15.5" r="1.75" fill={color} />
    <circle cx="12" cy="20.2" r="2" fill={accentBottomDot ? "#111111" : color} />
  </svg>
);

export const PhoneSolidIcon: React.FC<IconProps> = ({ size = 24, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path
      d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 011 1V20a1 1 0 01-1 1C10.61 21 3 13.39 3 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.46.57 3.58a1 1 0 01-.25 1.01l-2.2 2.2z"
      fill={color}
    />
  </svg>
);

export const PhoneHangupIcon: React.FC<IconProps> = ({ size = 26, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path
      d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08a.956.956 0 01-.29-.7c0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.71l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28a11.27 11.27 0 00-2.67-1.85.996.996 0 01-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z"
      fill={color}
      transform="translate(0 1)"
    />
  </svg>
);

export const CallDirectionIcon: React.FC<{ direction: "incoming" | "outgoing"; size?: number; color?: string }> = ({
  direction,
  size = 15,
  color = "#B0B0B0",
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path
      d="M6.62 11.79a13.6 13.6 0 005.59 5.59l1.85-1.85a.9.9 0 01.92-.22c1 .33 2.08.5 3.2.5a.9.9 0 01.9.9V19.8a.9.9 0 01-.9.9C9.8 20.7 3.3 14.2 3.3 5.8a.9.9 0 01.9-.9h3.09a.9.9 0 01.9.9c0 1.12.17 2.2.5 3.2a.9.9 0 01-.22.92l-1.85 1.87z"
      fill={color}
    />
    {direction === "outgoing" ? (
      <path d="M14.5 5.5H19.5V10.5M19.5 5.5L13.5 11.5" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    ) : (
      <path d="M19.5 5.5L14 11M14 6.5V11H18.5" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    )}
  </svg>
);

export const BackspaceTagIcon: React.FC<IconProps & { bg?: string }> = ({
  size = 34,
  color = "#7C786C",
  bg = "#F4EFE0",
}) => (
  <svg width={size} height={size * 0.72} viewBox="0 0 36 26" fill="none">
    <path
      d="M11.8 2.5H30.5C32.4 2.5 34 4.1 34 6V20C34 21.9 32.4 23.5 30.5 23.5H11.8C10.8 23.5 9.8 23 9.2 22.2L2.8 14.4C2.1 13.6 2.1 12.4 2.8 11.6L9.2 3.8C9.8 3 10.8 2.5 11.8 2.5Z"
      fill={bg}
    />
    <path d="M17.2 9.2L24.8 16.8M24.8 9.2L17.2 16.8" stroke={color} strokeWidth="2.1" strokeLinecap="round" />
  </svg>
);

export const ContactsTabIcon: React.FC<IconProps> = ({ size = 24, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="9.5" cy="8.2" r="3.4" fill={color} />
    <path d="M3.5 18.8C3.5 15.6 6.2 13.5 9.5 13.5C12.8 13.5 15.5 15.6 15.5 18.8V19.6H3.5V18.8Z" fill={color} />
    <circle cx="16.2" cy="9.2" r="2.6" fill={color} opacity="0.82" />
    <path d="M15.4 13.9C18 14.1 20.5 15.8 20.5 18.6V19.6H16.6V18.6C16.6 16.8 16.1 15.2 15.4 13.9Z" fill={color} opacity="0.82" />
  </svg>
);

export const StarTabIcon: React.FC<IconProps> = ({ size = 24, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path
      d="M12 3.2L14.7 8.7L20.8 9.6L16.4 13.9L17.4 20L12 17.1L6.6 20L7.6 13.9L3.2 9.6L9.3 8.7L12 3.2Z"
      fill={color}
      stroke={color}
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
  </svg>
);

export const VoicemailSubIcon: React.FC<IconProps> = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size * 0.55} viewBox="0 0 20 11" fill="none">
    <circle cx="4.5" cy="5.5" r="3" stroke={color} strokeWidth="1.4" />
    <circle cx="15.5" cy="5.5" r="3" stroke={color} strokeWidth="1.4" />
    <line x1="4.5" y1="8.5" x2="15.5" y2="8.5" stroke={color} strokeWidth="1.4" />
  </svg>
);

export const PersonAvatarIcon: React.FC<IconProps> = ({ size = 22, color = "#FFFFFF" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="8.5" r="4" fill={color} />
    <path d="M4.5 20C4.5 16.2 7.8 14 12 14C16.2 14 19.5 16.2 19.5 20V21H4.5V20Z" fill={color} />
  </svg>
);

export const GroupsAvatarIcon: React.FC<IconProps> = ({ size = 22, color = "#FFFFFF" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="9.5" cy="8.8" r="3.4" fill={color} />
    <path d="M3.5 19.2C3.5 16.1 6.1 14.2 9.5 14.2C12.9 14.2 15.5 16.1 15.5 19.2V20H3.5V19.2Z" fill={color} />
    <circle cx="16.5" cy="9.6" r="2.7" fill={color} opacity="0.9" />
    <path d="M15.8 14.5C18.3 14.7 20.5 16.3 20.5 19V20H16.8V19C16.8 17.3 16.4 15.8 15.8 14.5Z" fill={color} opacity="0.9" />
  </svg>
);

/* ---- In-Call & Incoming Icons (matching Images 2, 3, 10, 11, 12) ---- */

export const NotesCallIcon: React.FC<IconProps> = ({ size = 26, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <rect x="4.5" y="3" width="15" height="18" rx="2.2" stroke={color} strokeWidth="1.9" />
    <line x1="8.5" y1="8.5" x2="15.5" y2="8.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
    <line x1="8.5" y1="12.5" x2="15.5" y2="12.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
    <line x1="8.5" y1="16.2" x2="12.5" y2="16.2" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const AddCallIcon: React.FC<IconProps> = ({ size = 26, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="9" stroke={color} strokeWidth="1.9" />
    <path d="M12 8V16M8 12H16" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
  </svg>
);

export const MuteCallIcon: React.FC<IconProps & { muted?: boolean }> = ({
  size = 26,
  color = "currentColor",
  muted = true,
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <rect x="9" y="3.5" width="6" height="10.5" rx="3" stroke={color} strokeWidth="1.9" />
    <path d="M6.2 11.2C6.2 14.4 8.8 17 12 17C15.2 17 17.8 14.4 17.8 11.2" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
    <line x1="12" y1="17" x2="12" y2="20.5" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
    {muted && <line x1="4.5" y1="4.5" x2="19.5" y2="19.5" stroke={color} strokeWidth="2" strokeLinecap="round" />}
  </svg>
);

export const RecordReelIcon: React.FC<IconProps> = ({ size = 26, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <rect x="2.5" y="6" width="19" height="12" rx="2.5" stroke={color} strokeWidth="1.9" />
    <circle cx="8" cy="12" r="2.2" stroke={color} strokeWidth="1.7" />
    <circle cx="16" cy="12" r="2.2" stroke={color} strokeWidth="1.7" />
    <line x1="8" y1="14.2" x2="16" y2="14.2" stroke={color} strokeWidth="1.6" />
  </svg>
);

export const VideoCallIcon: React.FC<IconProps> = ({ size = 26, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <rect x="3" y="6.5" width="13" height="11" rx="2.2" stroke={color} strokeWidth="1.9" />
    <path d="M16 10.2L20.8 7.5V16.5L16 13.8V10.2Z" stroke={color} strokeWidth="1.9" strokeLinejoin="round" />
  </svg>
);

export const HoldCallIcon: React.FC<IconProps> = ({ size = 26, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="9" stroke={color} strokeWidth="1.9" />
    <line x1="9.8" y1="8.8" x2="9.8" y2="15.2" stroke={color} strokeWidth="2" strokeLinecap="round" />
    <line x1="14.2" y1="8.8" x2="14.2" y2="15.2" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const SpeakerCallIcon: React.FC<IconProps> = ({ size = 26, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M4.5 9.5H8.2L13 5.5V18.5L8.2 14.5H4.5V9.5Z" stroke={color} strokeWidth="1.9" strokeLinejoin="round" />
    <path d="M16.2 8.8C17.4 9.9 18 10.9 18 12C18 13.1 17.4 14.1 16.2 15.2" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
    <path d="M18.8 6.5C20.5 8.1 21.3 9.9 21.3 12C21.3 14.1 20.5 15.9 18.8 17.5" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
  </svg>
);

export const ReminderClockIcon: React.FC<IconProps> = ({ size = 24, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="13" r="7.5" stroke={color} strokeWidth="1.9" />
    <path d="M12 9.2V13.2L14.8 14.8" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M5.5 5L8 3.5M18.5 5L16 3.5" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
  </svg>
);

export const ReplyBubbleIcon: React.FC<IconProps> = ({ size = 24, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path
      d="M4 5.8C4 4.8 4.8 4 5.8 4H18.2C19.2 4 20 4.8 20 5.8V15.2C20 16.2 19.2 17 18.2 17H11L6.5 20.5V17H5.8C4.8 17 4 16.2 4 15.2V5.8Z"
      stroke={color}
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
    <circle cx="9" cy="10.5" r="1.2" fill={color} />
    <circle cx="12" cy="10.5" r="1.2" fill={color} />
    <circle cx="15" cy="10.5" r="1.2" fill={color} />
  </svg>
);

export const PlusIcon: React.FC<IconProps> = ({ size = 26, color = "#FFFFFF" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M12 5V19M5 12H19" stroke={color} strokeWidth="2.1" strokeLinecap="round" />
  </svg>
);

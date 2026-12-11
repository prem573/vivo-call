import React, { useEffect, useRef, useState } from "react";
import type { ActiveCallSession, CallBgTheme } from "../types";
import { formatDuration, formatPhoneDisplay } from "../data/seed";
import { playDtmfTone, triggerHaptic } from "../utils/audio";
import {
  AddCallIcon,
  DialpadDotsIcon,
  HoldCallIcon,
  MuteCallIcon,
  NotesCallIcon,
  PhoneHangupIcon,
  PhoneSolidIcon,
  RecordReelIcon,
  ReminderClockIcon,
  ReplyBubbleIcon,
  SpeakerCallIcon,
  VideoCallIcon,
} from "./Icons";

interface CallScreenProps {
  call: ActiveCallSession;
  bgTheme: CallBgTheme;
  dialpadTones: boolean;
  haptics: boolean;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  onAccept: () => void;
  onDecline: (reason?: string, replyText?: string) => void;
  onEndCall: () => void;
  onToggleMute: () => void;
  onToggleHold: () => void;
  onToggleSpeaker: () => void;
  onToggleRecord: () => void;
  onToggleVideo: () => void;
  onUpdateNote: (note: string) => void;
  onReminder: () => void;
  onAddCallToast: () => void;
}

const QUICK_REPLIES = [
  "Can't talk right now. I'll call you back.",
  "I'm in a meeting. Text me if it's urgent.",
  "On my way, call you in 5 minutes.",
  "Sorry, I missed your call. What's up?",
];

const DTMF_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

export const CallScreen: React.FC<CallScreenProps> = ({
  call,
  bgTheme,
  dialpadTones,
  haptics,
  localStream,
  remoteStream,
  onAccept,
  onDecline,
  onEndCall,
  onToggleMute,
  onToggleHold,
  onToggleSpeaker,
  onToggleRecord,
  onToggleVideo,
  onUpdateNote,
  onReminder,
  onAddCallToast,
}) => {
  const [elapsed, setElapsed] = useState(0);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [showReplySheet, setShowReplySheet] = useState(false);
  const [showNotesSheet, setShowNotesSheet] = useState(false);
  const [showKeypad, setShowKeypad] = useState(false);
  const [dtmfBuffer, setDtmfBuffer] = useState("");
  const dragStartY = useRef(0);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (call.phase !== "connected" || !call.connectedAt) {
      setElapsed(0);
      return;
    }
    const update = () => {
      setElapsed(Math.max(0, Math.floor((Date.now() - call.connectedAt!) / 1000)));
    };
    update();
    const id = window.setInterval(update, 500);
    return () => clearInterval(id);
  }, [call.phase, call.connectedAt]);

  useEffect(() => {
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
      remoteAudioRef.current.play().catch(() => {});
    }
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
      remoteVideoRef.current.play().catch(() => {});
    }
  }, [remoteStream, call.videoEnabled]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
      localVideoRef.current.play().catch(() => {});
    }
  }, [localStream, call.videoEnabled]);

  const isIncoming = call.phase === "incoming";
  const isConnected = call.phase === "connected";
  const isDialing = call.phase === "dialing" || call.phase === "ringing";
  const isPastel = bgTheme === "pastel-ribbon";

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartY.current = e.clientY;
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const delta = Math.max(-88, Math.min(88, e.clientY - dragStartY.current));
    setDragY(delta);
  };

  const handlePointerUp = () => {
    if (!dragging) return;
    setDragging(false);
    if (dragY >= 60) {
      triggerHaptic(18, haptics);
      setDragY(0);
      onAccept();
    } else if (dragY <= -60) {
      triggerHaptic(18, haptics);
      setDragY(0);
      onDecline("declined");
    } else {
      setDragY(0);
    }
  };

  const declineActive = dragY < -38;
  const acceptActive = dragY > 38;

  return (
    <div className={`call-screen call-bg-${bgTheme}`}>
      {/* Hidden WebRTC remote audio sink */}
      <audio ref={remoteAudioRef} autoPlay playsInline />

      {/* Pastel Lavender 3D Pill Ribbons (Images 2 & 3) */}
      {isPastel && (
        <div className="pastel-ribbons" aria-hidden="true">
          <div className="ribbon-pill r1" />
          <div className="ribbon-pill r2" />
          <div className="ribbon-pill r3" />
          <div className="ribbon-pill r4" />
        </div>
      )}

      {/* Video Call Streams when active */}
      {call.videoEnabled && remoteStream && remoteStream.getVideoTracks().length > 0 && (
        <video ref={remoteVideoRef} className="video-remote" autoPlay playsInline />
      )}
      {call.videoEnabled && localStream && localStream.getVideoTracks().length > 0 && (
        <video ref={localVideoRef} className="video-local-pip" autoPlay playsInline muted />
      )}

      {/* Top Caller Info */}
      <div className="call-header">
        <h2 className="call-peer-name">{call.peerName}</h2>

        <div className="call-peer-meta">
          <span>{formatPhoneDisplay(call.peerPhone)}</span>
          {call.peerRegion && <span>{call.peerRegion}</span>}
        </div>

        <div className="call-status-row">
          {isPastel && isIncoming ? (
            <span style={{ opacity: 0.75 }}>SIM {call.simSlot} Incoming call</span>
          ) : (
            <>
              {call.volte && <span className="call-badge-light">VoLTE</span>}
              {isConnected && call.hd && <span className="call-badge-light">HD</span>}
              {isDialing && (
                <span>{call.phase === "ringing" ? "Ringing..." : call.statusText || "Dialing"}</span>
              )}
              {isConnected && (
                <span>
                  {call.onHold
                    ? "On hold"
                    : call.remoteOnHold
                      ? "Peer on hold"
                      : formatDuration(elapsed)}
                </span>
              )}
              {call.phase === "ended" && <span>{call.statusText || "Call ended"}</span>}
            </>
          )}
        </div>

        {call.recording && (
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "3px 10px",
              borderRadius: 999,
              background: "rgba(255, 69, 58, 0.22)",
              fontSize: 12,
              fontWeight: 600,
              marginTop: 4,
            }}
          >
            <span className="rec-dot" />
            <span>REC {formatDuration(call.recordingSec)}</span>
          </div>
        )}

        {call.isDemoCall && isConnected && (
          <div style={{ fontSize: 11.5, opacity: 0.7, marginTop: 2 }}>
            Cloudflare Voice Ready · Open 2nd line to talk live
          </div>
        )}
      </div>

      {/* Center / Bottom Controls */}
      {isIncoming ? (
        <div className="incoming-controls">
          <div className="slide-track">
            {/* Decline target (Slide UP or Tap) */}
            <button
              className={`slide-target-btn ${declineActive ? "active" : ""}`}
              aria-label="Decline call"
              onClick={() => {
                triggerHaptic(16, haptics);
                onDecline("declined");
              }}
            >
              <PhoneHangupIcon size={34} color="#F44336" />
            </button>

            {/* Draggable center ring */}
            <div
              className="slide-handle-wrap"
              style={{
                transform: `translate(-50%, calc(-50% + ${dragY}px))`,
                transition: dragging ? "none" : "transform 0.32s cubic-bezier(0.22, 1, 0.36, 1)",
              }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              <span className="slide-arc up" />
              <div className="slide-ring" />
              <span className="slide-arc down" />
            </div>

            {/* Answer target (Slide DOWN or Tap) */}
            <button
              className={`slide-target-btn ${acceptActive ? "active" : ""}`}
              aria-label="Answer call"
              onClick={() => {
                triggerHaptic(16, haptics);
                onAccept();
              }}
            >
              <PhoneSolidIcon size={30} color="#12C457" />
            </button>
          </div>

          <div className="incoming-bottom-row">
            <button className="incoming-corner-btn" onClick={onReminder}>
              <ReminderClockIcon size={24} />
              <span>Reminder</span>
            </button>
            <button
              className="incoming-corner-btn"
              onClick={() => setShowReplySheet(true)}
            >
              <ReplyBubbleIcon size={24} />
              <span>Reply</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="incall-controls-wrap">
          {showKeypad ? (
            <div
              style={{
                background: isPastel ? "rgba(255,255,255,0.78)" : "rgba(0,0,0,0.28)",
                backdropFilter: "blur(16px)",
                borderRadius: 24,
                padding: "12px 14px",
              }}
            >
              <div
                style={{
                  textAlign: "center",
                  minHeight: 24,
                  fontSize: 18,
                  fontWeight: 600,
                  marginBottom: 8,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {dtmfBuffer || "Keypad"}
              </div>
              <div className="keypad-grid">
                {DTMF_KEYS.map((d) => (
                  <button
                    key={d}
                    className="keypad-key"
                    style={{ height: 46, color: "inherit" }}
                    onClick={() => {
                      playDtmfTone(d, dialpadTones);
                      triggerHaptic(8, haptics);
                      setDtmfBuffer((p) => p + d);
                    }}
                  >
                    <span className="keypad-digit" style={{ fontSize: 24, color: "inherit" }}>
                      {d}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="incall-grid">
              <button
                className={`incall-action ${call.note ? "active-toggle" : ""}`}
                onClick={() => setShowNotesSheet(true)}
              >
                <NotesCallIcon size={27} />
                <span>Notes</span>
              </button>

              <button
                className="incall-action"
                disabled={!isConnected}
                onClick={onAddCallToast}
              >
                <AddCallIcon size={27} />
                <span>Add call</span>
              </button>

              <button
                className={`incall-action ${call.muted ? "active-toggle" : ""}`}
                disabled={!isConnected}
                onClick={onToggleMute}
              >
                <MuteCallIcon size={27} muted={call.muted} />
                <span>Mute</span>
              </button>

              <button
                className={`incall-action ${call.recording ? "active-toggle" : ""}`}
                onClick={onToggleRecord}
              >
                <RecordReelIcon size={27} />
                <span>{call.recording ? "Stop rec" : "Record"}</span>
              </button>

              <button
                className={`incall-action ${call.videoEnabled ? "active-toggle" : ""}`}
                disabled={!isConnected}
                onClick={onToggleVideo}
              >
                <VideoCallIcon size={27} />
                <span>Video call</span>
              </button>

              <button
                className={`incall-action ${call.onHold ? "active-toggle" : ""}`}
                disabled={!isConnected}
                onClick={onToggleHold}
              >
                <HoldCallIcon size={27} />
                <span>{call.onHold ? "On hold" : "Hold"}</span>
              </button>
            </div>
          )}

          {/* Bottom Row: Keypad | Red End Call | Speaker */}
          <div className="incall-bottom-bar">
            <button
              className={`incall-bottom-icon ${showKeypad ? "active" : ""}`}
              aria-label="In-call keypad"
              onClick={() => setShowKeypad((v) => !v)}
            >
              <DialpadDotsIcon size={24} color="currentColor" />
            </button>

            <button
              className="end-call-btn"
              aria-label="End call"
              onClick={() => {
                triggerHaptic(18, haptics);
                onEndCall();
              }}
            >
              <PhoneHangupIcon size={30} color="#FFFFFF" />
            </button>

            <button
              className={`incall-bottom-icon ${call.speaker ? "active" : ""}`}
              aria-label="Toggle speaker"
              onClick={onToggleSpeaker}
            >
              <SpeakerCallIcon size={26} />
            </button>
          </div>
        </div>
      )}

      {/* Quick Reply Sheet (Incoming) */}
      {showReplySheet && (
        <div className="sheet-backdrop" onClick={() => setShowReplySheet(false)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3 className="sheet-title">Decline with quick reply</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {QUICK_REPLIES.map((text) => (
                <button
                  key={text}
                  className="sheet-btn secondary"
                  style={{ height: "auto", padding: "12px 14px", textAlign: "left", fontWeight: 500 }}
                  onClick={() => {
                    setShowReplySheet(false);
                    onDecline("reply", text);
                  }}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* In-Call Notes Sheet */}
      {showNotesSheet && (
        <div className="sheet-backdrop" onClick={() => setShowNotesSheet(false)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3 className="sheet-title">Call Notes · {call.peerName}</h3>
            <div className="form-field">
              <textarea
                className="form-textarea"
                placeholder="Write notes during your call..."
                value={call.note}
                onChange={(e) => onUpdateNote(e.target.value)}
                autoFocus
              />
            </div>
            <div className="sheet-btn-row">
              <button className="sheet-btn primary" onClick={() => setShowNotesSheet(false)}>
                Save Note
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

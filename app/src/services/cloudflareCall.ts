import type { OnlineUser } from "../types";

export interface IncomingCallPayload {
  callId: string;
  from: string;
  fromName: string;
  callerRegion?: string;
  video?: boolean;
  sdpOffer?: RTCSessionDescriptionInit;
}

export interface CallEngineCallbacks {
  onConnectionChange: (status: "connecting" | "connected" | "disconnected") => void;
  onPresenceUpdate: (users: OnlineUser[]) => void;
  onIncomingCall: (payload: IncomingCallPayload) => void;
  onCallRinging: (callId: string) => void;
  onCallAccepted: (callId: string) => void;
  onCallDeclined: (callId: string, reason: string, replyText?: string) => void;
  onCallUnavailable: (callId: string, to: string) => void;
  onCallEnded: (callId: string, reason?: string) => void;
  onRemoteState: (callId: string, state: { muted?: boolean; onHold?: boolean; video?: boolean }) => void;
  onRemoteStream: (stream: MediaStream | null) => void;
  onLocalStream: (stream: MediaStream | null) => void;
}

export class CloudflareCallEngine {
  private ws: WebSocket | null = null;
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private pendingOffer: RTCSessionDescriptionInit | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private activeCallId: string | null = null;
  private activePeerPhone: string | null = null;
  private workerUrl = "";
  private myPhone = "";
  private myName = "";
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private closedManually = false;
  private iceServers: RTCIceServer[] = [
    { urls: ["stun:stun.cloudflare.com:3478"] },
    { urls: ["stun:stun.l.google.com:19302"] },
  ];
  private callbacks: CallEngineCallbacks;

  private recorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private recStopPromise: Promise<Blob | null> | null = null;
  private audioCtx: AudioContext | null = null;
  private recDest: MediaStreamAudioDestinationNode | null = null;
  private recSources: MediaStreamAudioSourceNode[] = [];
  private recStreams = new Set<MediaStream>();

  constructor(callbacks: CallEngineCallbacks) {
    this.callbacks = callbacks;
  }

  async connect(workerUrl: string, phone: string, name: string): Promise<void> {
    this.workerUrl = workerUrl.replace(/\/+$/, "");
    this.myPhone = phone;
    this.myName = name;
    this.closedManually = false;

    this.fetchIceServers();
    this.openSocket();
  }

  private async fetchIceServers(): Promise<void> {
    try {
      const res = await fetch(`${this.workerUrl}/api/ice-servers`);
      if (res.ok) {
        const data = (await res.json()) as { iceServers?: RTCIceServer[] };
        if (data.iceServers?.length) {
          this.iceServers = data.iceServers;
        }
      }
    } catch {
      // Keep Cloudflare STUN default
    }
  }

  private openSocket(): void {
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    this.callbacks.onConnectionChange("connecting");
    const wsBase = this.workerUrl.replace(/^http/, "ws");
    const params = new URLSearchParams({ phone: this.myPhone, name: this.myName });
    const ws = new WebSocket(`${wsBase}/ws?${params.toString()}`);
    this.ws = ws;

    ws.onopen = () => {
      this.callbacks.onConnectionChange("connected");
      this.pingTimer = window.setInterval(() => {
        this.send({ type: "ping" });
      }, 25_000);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        this.handleSignal(msg);
      } catch {
        // ignore malformed frames
      }
    };

    ws.onerror = () => {
      // handled by onclose
    };

    ws.onclose = () => {
      this.clearTimers();
      this.callbacks.onConnectionChange("disconnected");
      if (!this.closedManually) {
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), 2500);
      }
    };
  }

  disconnect(): void {
    this.closedManually = true;
    this.clearTimers();
    this.cleanupMedia();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  updateProfile(name: string): void {
    this.myName = name;
    this.send({ type: "profile:update", name });
  }

  async startOutgoingCall(params: {
    callId: string;
    to: string;
    callerName: string;
    callerRegion: string;
    video?: boolean;
  }): Promise<void> {
    this.activeCallId = params.callId;
    this.activePeerPhone = params.to;
    this.pendingIce = [];

    await this.prepareMedia(Boolean(params.video));
    this.createPeerConnection(params.callId, params.to);

    if (this.pc) {
      const offer = await this.pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: Boolean(params.video),
      });
      await this.pc.setLocalDescription(offer);

      this.send({
        type: "call:initiate",
        callId: params.callId,
        to: params.to,
        callerName: params.callerName,
        callerRegion: params.callerRegion,
        video: Boolean(params.video),
        sdpOffer: offer,
      });
    }
  }

  async acceptIncomingCall(callId: string, fromPhone: string, video = false): Promise<void> {
    this.activeCallId = callId;
    this.activePeerPhone = fromPhone;

    await this.prepareMedia(video);
    this.createPeerConnection(callId, fromPhone);

    if (this.pc && this.pendingOffer) {
      await this.pc.setRemoteDescription(new RTCSessionDescription(this.pendingOffer));
      this.pendingOffer = null;

      for (const candidate of this.pendingIce) {
        try {
          await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // ignore stale candidate
        }
      }
      this.pendingIce = [];

      const answer = await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);

      this.send({
        type: "call:accept",
        callId,
        to: fromPhone,
        sdpAnswer: answer,
      });
    }
  }

  declineIncomingCall(callId: string, fromPhone: string, reason = "declined", replyText?: string): void {
    this.send({
      type: "call:decline",
      callId,
      to: fromPhone,
      reason,
      replyText,
    });
    this.cleanupMedia();
  }

  endCall(): void {
    if (this.activeCallId && this.activePeerPhone) {
      this.send({
        type: "call:hangup",
        callId: this.activeCallId,
        to: this.activePeerPhone,
      });
    }
    this.cleanupMedia();
  }

  setMuted(muted: boolean): void {
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = !muted;
      });
    }
    if (this.activeCallId && this.activePeerPhone) {
      this.send({
        type: "call:state",
        callId: this.activeCallId,
        to: this.activePeerPhone,
        muted,
      });
    }
  }

  setHold(onHold: boolean): void {
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = !onHold;
      });
    }
    if (this.remoteStream) {
      this.remoteStream.getAudioTracks().forEach((track) => {
        track.enabled = !onHold;
      });
    }
    if (this.activeCallId && this.activePeerPhone) {
      this.send({
        type: "call:state",
        callId: this.activeCallId,
        to: this.activePeerPhone,
        onHold,
      });
    }
  }

  async toggleVideo(enable: boolean): Promise<boolean> {
    try {
      if (enable) {
        const camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
        const videoTrack = camStream.getVideoTracks()[0];
        if (!videoTrack) return false;
        if (!this.localStream) {
          this.localStream = new MediaStream();
        }
        this.localStream.getVideoTracks().forEach((t) => {
          t.stop();
          this.localStream?.removeTrack(t);
        });
        this.localStream.addTrack(videoTrack);
        this.callbacks.onLocalStream(new MediaStream(this.localStream.getTracks()));

        if (this.pc) {
          const sender = this.pc.getSenders().find((s) => s.track?.kind === "video");
          if (sender) {
            await sender.replaceTrack(videoTrack);
          } else {
            this.pc.addTrack(videoTrack, this.localStream);
          }
          if (this.activeCallId && this.activePeerPhone) {
            const offer = await this.pc.createOffer();
            await this.pc.setLocalDescription(offer);
            this.send({
              type: "call:renegotiate",
              callId: this.activeCallId,
              to: this.activePeerPhone,
              sdpOffer: offer,
            });
          }
        }
        return true;
      } else {
        if (this.localStream) {
          this.localStream.getVideoTracks().forEach((t) => {
            t.stop();
            this.localStream?.removeTrack(t);
          });
          this.callbacks.onLocalStream(new MediaStream(this.localStream.getTracks()));
        }
        return false;
      }
    } catch {
      return false;
    }
  }

  startRecording(): boolean {
    if (typeof MediaRecorder === "undefined" || typeof AudioContext === "undefined") {
      return false;
    }
    if (this.recorder) return true;

    try {
      if (!this.audioCtx) this.audioCtx = new AudioContext();
      if (this.audioCtx.state === "suspended") {
        void this.audioCtx.resume().catch(() => {});
      }
      if (!this.recDest) {
        this.recDest = this.audioCtx.createMediaStreamDestination();
      }
      this.recStreams.clear();
      this.connectRecordingSource(this.localStream);
      this.connectRecordingSource(this.remoteStream);

      this.recordedChunks = [];
      this.recStopPromise = null;
      this.recorder = new MediaRecorder(this.recDest.stream);
      this.recorder.ondataavailable = (e) => {
        if (e.data.size > 0) this.recordedChunks.push(e.data);
      };
      this.recorder.start();
      return true;
    } catch {
      return false;
    }
  }

  private connectRecordingSource(stream: MediaStream | null): void {
    if (
      !stream ||
      !this.audioCtx ||
      !this.recDest ||
      this.recStreams.has(stream) ||
      stream.getAudioTracks().length === 0
    ) {
      return;
    }
    try {
      const src = this.audioCtx.createMediaStreamSource(stream);
      src.connect(this.recDest);
      this.recSources.push(src);
      this.recStreams.add(stream);
    } catch {
      // ignore
    }
  }

  stopRecording(): Promise<Blob | null> {
    if (this.recStopPromise) return this.recStopPromise;
    const rec = this.recorder;
    if (!rec) return Promise.resolve(null);

    this.recStopPromise = new Promise<Blob | null>((resolve) => {
      const finish = () => {
        const blob =
          this.recordedChunks.length > 0
            ? new Blob(this.recordedChunks, { type: "audio/webm" })
            : null;
        this.recordedChunks = [];
        resolve(blob);
      };
      if (rec.state === "inactive") {
        window.setTimeout(finish, 0);
        return;
      }
      rec.onstop = finish;
      try {
        rec.stop();
      } catch {
        finish();
      }
    });
    this.recStopPromise.finally(() => {
      this.recorder = null;
      this.recStopPromise = null;
    });
    return this.recStopPromise;
  }

  private async prepareMedia(video: boolean): Promise<void> {
    if (this.localStream) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return;
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: video ? { facingMode: "user" } : false,
      });
      this.callbacks.onLocalStream(this.localStream);
      this.connectRecordingSource(this.localStream);
    } catch {
      // Allow UI call signaling to proceed even if browser has no mic permission
      this.localStream = null;
    }
  }

  private createPeerConnection(callId: string, peerPhone: string): void {
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.pc = pc;

    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => {
        pc.addTrack(track, this.localStream!);
      });
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.send({
          type: "call:ice",
          callId,
          to: peerPhone,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (event) => {
      const [stream] = event.streams;
      if (stream) {
        this.remoteStream = stream;
        this.connectRecordingSource(stream);
        this.callbacks.onRemoteStream(stream);
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        // leave hangup to signaling unless disconnected
      }
    };
  }

  private async handleSignal(msg: Record<string, unknown>): Promise<void> {
    const type = String(msg.type || "");

    switch (type) {
      case "registered":
      case "presence:update": {
        const list = Array.isArray(msg.online) ? (msg.online as OnlineUser[]) : [];
        this.callbacks.onPresenceUpdate(list);
        break;
      }

      case "call:initiate": {
        const callId = String(msg.callId || "");
        const from = String(msg.from || "");
        const fromName = String(msg.fromName || from);
        const callerRegion = typeof msg.callerRegion === "string" ? msg.callerRegion : "Cloudflare VoLTE";
        const video = Boolean(msg.video);
        this.pendingOffer = (msg.sdpOffer as RTCSessionDescriptionInit) || null;
        this.pendingIce = [];
        this.activeCallId = callId;
        this.activePeerPhone = from;

        this.send({ type: "call:ringing", callId, to: from });
        this.callbacks.onIncomingCall({
          callId,
          from,
          fromName,
          callerRegion,
          video,
          sdpOffer: this.pendingOffer ?? undefined,
        });
        break;
      }

      case "call:ringing": {
        this.callbacks.onCallRinging(String(msg.callId || ""));
        break;
      }

      case "call:accept": {
        const callId = String(msg.callId || "");
        const answer = msg.sdpAnswer as RTCSessionDescriptionInit | undefined;
        if (this.pc && answer) {
          try {
            await this.pc.setRemoteDescription(new RTCSessionDescription(answer));
            for (const candidate of this.pendingIce) {
              await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
            }
            this.pendingIce = [];
          } catch {
            // ignore
          }
        }
        this.callbacks.onCallAccepted(callId);
        break;
      }

      case "call:renegotiate": {
        const callId = String(msg.callId || "");
        const from = String(msg.from || "");
        if (this.pc && msg.sdpOffer) {
          await this.pc.setRemoteDescription(
            new RTCSessionDescription(msg.sdpOffer as RTCSessionDescriptionInit)
          );
          const answer = await this.pc.createAnswer();
          await this.pc.setLocalDescription(answer);
          this.send({ type: "call:renegotiate", callId, to: from, sdpAnswer: answer });
        } else if (this.pc && msg.sdpAnswer) {
          await this.pc.setRemoteDescription(
            new RTCSessionDescription(msg.sdpAnswer as RTCSessionDescriptionInit)
          );
        }
        break;
      }

      case "call:ice": {
        const candidate = msg.candidate as RTCIceCandidateInit | undefined;
        if (!candidate) break;
        if (this.pc && this.pc.remoteDescription) {
          try {
            await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch {
            // ignore
          }
        } else {
          this.pendingIce.push(candidate);
        }
        break;
      }

      case "call:decline": {
        const callId = String(msg.callId || "");
        const reason = String(msg.reason || "declined");
        const replyText = typeof msg.replyText === "string" ? msg.replyText : undefined;
        this.cleanupMedia();
        this.callbacks.onCallDeclined(callId, reason, replyText);
        break;
      }

      case "call:unavailable": {
        const callId = String(msg.callId || "");
        const to = String(msg.to || "");
        this.callbacks.onCallUnavailable(callId, to);
        break;
      }

      case "call:hangup": {
        const callId = String(msg.callId || "");
        this.cleanupMedia();
        this.callbacks.onCallEnded(callId, "remote-hangup");
        break;
      }

      case "call:state": {
        const callId = String(msg.callId || "");
        this.callbacks.onRemoteState(callId, {
          muted: typeof msg.muted === "boolean" ? msg.muted : undefined,
          onHold: typeof msg.onHold === "boolean" ? msg.onHold : undefined,
          video: typeof msg.video === "boolean" ? msg.video : undefined,
        });
        break;
      }
    }
  }

  cleanupMedia(): void {
    void this.stopRecording();
    for (const src of this.recSources) {
      try {
        src.disconnect();
      } catch {
        // ignore
      }
    }
    this.recSources = [];
    this.recStreams.clear();
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
      this.callbacks.onLocalStream(null);
    }
    if (this.remoteStream) {
      this.remoteStream = null;
      this.callbacks.onRemoteStream(null);
    }
    this.pendingOffer = null;
    this.pendingIce = [];
    this.activeCallId = null;
    this.activePeerPhone = null;
  }

  private send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}

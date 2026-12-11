export interface Env {
  CALL_HUB: DurableObjectNamespace;
  CF_TURN_KEY_ID?: string;
  CF_TURN_API_TOKEN?: string;
}

interface SessionMeta {
  id: string;
  phone: string;
  key: string;
  name: string;
  connectedAt: number;
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function normalizeKey(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return digits || raw.trim().toLowerCase();
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...CORS_HEADERS,
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (url.pathname === "/health" || url.pathname === "/") {
      return jsonResponse({
        ok: true,
        service: "odialer-call-worker",
        cloudflareTurnConfigured: Boolean(env.CF_TURN_KEY_ID && env.CF_TURN_API_TOKEN),
        timestamp: Date.now(),
      });
    }

    if (url.pathname === "/api/ice-servers") {
      if (env.CF_TURN_KEY_ID && env.CF_TURN_API_TOKEN) {
        try {
          const cfRes = await fetch(
            `https://rtc.live.cloudflare.com/v1/turn/keys/${env.CF_TURN_KEY_ID}/credentials/generate-ice-servers`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${env.CF_TURN_API_TOKEN}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ ttl: 86400 }),
            }
          );
          if (cfRes.ok) {
            const payload = (await cfRes.json()) as {
              iceServers?: Array<{ urls: string | string[]; username?: string; credential?: string }>;
            };
            if (payload.iceServers && payload.iceServers.length > 0) {
              return jsonResponse({
                provider: "cloudflare-realtime-turn",
                iceServers: payload.iceServers,
              });
            }
          }
        } catch {
          // Fall through to Cloudflare public STUN
        }
      }

      return jsonResponse({
        provider: "cloudflare-stun",
        iceServers: [
          { urls: ["stun:stun.cloudflare.com:3478"] },
          { urls: ["stun:stun.l.google.com:19302"] },
        ],
      });
    }

    if (url.pathname === "/ws" || url.pathname === "/api/online") {
      const id = env.CALL_HUB.idFromName("global-call-hub");
      const stub = env.CALL_HUB.get(id);
      return stub.fetch(request);
    }

    return jsonResponse({ error: "Not found" }, 404);
  },
};

export class CallHub implements DurableObject {
  private state: DurableObjectState;

  constructor(state: DurableObjectState) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/online") {
      return jsonResponse({ users: this.getOnlineUsers() });
    }

    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return jsonResponse({ error: "Expected WebSocket upgrade" }, 426);
      }

      const phone = (url.searchParams.get("phone") || "").trim();
      const name = (url.searchParams.get("name") || "Unknown").trim().slice(0, 64);
      if (!phone) {
        return jsonResponse({ error: "Missing phone query parameter" }, 400);
      }

      const key = normalizeKey(phone);
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);

      const meta: SessionMeta = {
        id: crypto.randomUUID(),
        phone,
        key,
        name,
        connectedAt: Date.now(),
      };

      this.state.acceptWebSocket(server, [key]);
      server.serializeAttachment(meta);

      // Send welcome + current online list to newly connected client
      this.safeSend(server, {
        type: "registered",
        sessionId: meta.id,
        phone: meta.phone,
        key: meta.key,
        name: meta.name,
        online: this.getOnlineUsers(),
      });

      this.broadcastPresence();

      return new Response(null, { status: 101, webSocket: client });
    }

    return jsonResponse({ error: "Not found" }, 404);
  }

  async webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    if (typeof rawMessage !== "string") return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(rawMessage) as Record<string, unknown>;
    } catch {
      return;
    }

    const sender = ws.deserializeAttachment() as SessionMeta | null;
    if (!sender) return;

    const type = String(msg.type || "");

    if (type === "ping") {
      this.safeSend(ws, { type: "pong", ts: Date.now() });
      return;
    }

    if (type === "profile:update") {
      const nextName = String(msg.name || sender.name).trim().slice(0, 64);
      const updated: SessionMeta = { ...sender, name: nextName };
      ws.serializeAttachment(updated);
      this.broadcastPresence();
      return;
    }

    const toRaw = typeof msg.to === "string" ? msg.to : "";
    if (!toRaw) return;

    const targetKey = normalizeKey(toRaw);
    const targets = this.state.getWebSockets(targetKey).filter((sock) => sock !== ws);

    if (targets.length === 0) {
      if (type === "call:initiate") {
        this.safeSend(ws, {
          type: "call:unavailable",
          callId: msg.callId,
          to: toRaw,
          reason: "offline",
        });
      }
      return;
    }

    const envelope = {
      ...msg,
      from: sender.phone,
      fromKey: sender.key,
      fromName: msg.callerName || sender.name,
      serverTs: Date.now(),
    };

    for (const target of targets) {
      this.safeSend(target, envelope);
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close();
    } catch {
      // ignore
    }
    this.broadcastPresence();
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close();
    } catch {
      // ignore
    }
    this.broadcastPresence();
  }

  private getOnlineUsers(): Array<{ phone: string; key: string; name: string }> {
    const seen = new Map<string, { phone: string; key: string; name: string }>();
    for (const sock of this.state.getWebSockets()) {
      const meta = sock.deserializeAttachment() as SessionMeta | null;
      if (meta) {
        seen.set(meta.key, { phone: meta.phone, key: meta.key, name: meta.name });
      }
    }
    return Array.from(seen.values());
  }

  private broadcastPresence(): void {
    const payload = {
      type: "presence:update",
      online: this.getOnlineUsers(),
    };
    for (const sock of this.state.getWebSockets()) {
      this.safeSend(sock, payload);
    }
  }

  private safeSend(ws: WebSocket, data: unknown): void {
    try {
      ws.send(JSON.stringify(data));
    } catch {
      // socket closed
    }
  }
}

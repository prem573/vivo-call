import { put } from "@vercel/blob";

export interface Env {
  CALL_HUB: DurableObjectNamespace;
  DB: D1Database;
  BLOB_READ_WRITE_TOKEN?: string;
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

async function requireSyncAuth(env: Env, ownerKey: string, request: Request): Promise<boolean> {
  const token = (request.headers.get("X-Sync-Token") || "").trim();
  if (!ownerKey || !token) return false;
  const row = await env.DB.prepare(
    "SELECT 1 AS ok FROM auth_tokens WHERE owner_key = ? AND token = ? LIMIT 1"
  )
    .bind(ownerKey, token)
    .first();
  return Boolean(row);
}

async function handleRegister(request: Request, env: Env): Promise<Response> {
  let body: { phone?: string; token?: string };
  try {
    body = (await request.json()) as { phone?: string; token?: string };
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const ownerKey = normalizeKey(String(body.phone || ""));
  const token = String(body.token || "").trim();
  if (!ownerKey || token.length < 8 || token.length > 128) {
    return jsonResponse({ error: "Invalid phone or token" }, 400);
  }

  const existing = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM auth_tokens WHERE owner_key = ?"
  )
    .bind(ownerKey)
    .first<{ n: number }>();

  if ((existing?.n ?? 0) > 0 && !(await requireSyncAuth(env, ownerKey, request))) {
    return jsonResponse({ error: "Pairing requires a token from an existing device" }, 401);
  }

  await env.DB.prepare(
    "INSERT OR IGNORE INTO auth_tokens (owner_key, token, created_at) VALUES (?, ?, ?)"
  )
    .bind(ownerKey, token, Date.now())
    .run();
  return jsonResponse({ ok: true });
}

interface SyncContactInput {
  name?: string;
  phone?: string;
  region?: string;
  group?: string;
  favorite?: boolean;
}

async function handleContactsSync(request: Request, env: Env): Promise<Response> {
  let body: { phone?: string; contacts?: SyncContactInput[] };
  try {
    body = (await request.json()) as { phone?: string; contacts?: SyncContactInput[] };
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const ownerKey = normalizeKey(String(body.phone || ""));
  if (!ownerKey) return jsonResponse({ error: "Missing phone" }, 400);
  if (!(await requireSyncAuth(env, ownerKey, request))) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const list = Array.isArray(body.contacts) ? body.contacts.slice(0, 5000) : [];
  const now = Date.now();
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare("DELETE FROM contacts WHERE owner_key = ?").bind(ownerKey),
  ];
  for (const c of list) {
    const phone = String(c?.phone || "").trim();
    if (!phone) continue;
    stmts.push(
      env.DB.prepare(
        "INSERT OR REPLACE INTO contacts (owner_key, phone_key, name, phone, region, grp, favorite, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(
        ownerKey,
        normalizeKey(phone),
        String(c?.name || phone).slice(0, 120),
        phone.slice(0, 48),
        String(c?.region || "").slice(0, 80),
        String(c?.group || "").slice(0, 80),
        c?.favorite ? 1 : 0,
        now
      )
    );
  }
  for (let i = 0; i < stmts.length; i += 50) {
    await env.DB.batch(stmts.slice(i, i + 50));
  }
  return jsonResponse({ ok: true, count: stmts.length - 1 });
}

async function handleContactsGet(url: URL, request: Request, env: Env): Promise<Response> {
  const ownerKey = normalizeKey(url.searchParams.get("phone") || "");
  if (!ownerKey || !(await requireSyncAuth(env, ownerKey, request))) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }
  const rows = await env.DB.prepare(
    "SELECT name, phone, region, grp, favorite FROM contacts WHERE owner_key = ? ORDER BY name COLLATE NOCASE"
  )
    .bind(ownerKey)
    .all();
  return jsonResponse({ ok: true, contacts: rows.results || [] });
}

async function handleRecordingUpload(
  url: URL,
  request: Request,
  env: Env
): Promise<Response> {
  const ownerKey = normalizeKey(url.searchParams.get("phone") || "");
  if (!ownerKey || !(await requireSyncAuth(env, ownerKey, request))) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }
  if (!env.BLOB_READ_WRITE_TOKEN) {
    return jsonResponse({ error: "Blob storage not configured" }, 503);
  }

  const data = await request.arrayBuffer();
  if (!data.byteLength) return jsonResponse({ error: "Empty recording" }, 400);
  if (data.byteLength > 100 * 1024 * 1024) {
    return jsonResponse({ error: "Recording too large" }, 413);
  }

  const callId = (url.searchParams.get("callId") || crypto.randomUUID()).replace(
    /[^a-zA-Z0-9_-]/g,
    ""
  );
  const blob = await put(`recordings/${ownerKey}/${callId}.webm`, data, {
    access: "public",
    token: env.BLOB_READ_WRITE_TOKEN,
    contentType: "audio/webm",
    addRandomSuffix: true,
  });

  const id = crypto.randomUUID();
  const durationSec = Number(url.searchParams.get("durationSec") || 0) || 0;
  await env.DB.prepare(
    "INSERT INTO recordings (id, owner_key, call_id, peer_phone, peer_name, direction, duration_sec, size, blob_url, download_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(
      id,
      ownerKey,
      callId,
      String(url.searchParams.get("peer") || "").slice(0, 48),
      String(url.searchParams.get("peerName") || "").slice(0, 120),
      String(url.searchParams.get("direction") || "").slice(0, 12),
      durationSec,
      data.byteLength,
      blob.url,
      blob.downloadUrl,
      Date.now()
    )
    .run();

  return jsonResponse({ ok: true, id, url: blob.url, downloadUrl: blob.downloadUrl });
}

async function handleRecordingsList(
  url: URL,
  request: Request,
  env: Env
): Promise<Response> {
  const ownerKey = normalizeKey(url.searchParams.get("phone") || "");
  if (!ownerKey || !(await requireSyncAuth(env, ownerKey, request))) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }
  const rows = await env.DB.prepare(
    "SELECT id, call_id, peer_phone, peer_name, direction, duration_sec, size, blob_url, download_url, created_at FROM recordings WHERE owner_key = ? ORDER BY created_at DESC LIMIT 500"
  )
    .bind(ownerKey)
    .all();
  return jsonResponse({ ok: true, recordings: rows.results || [] });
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

    if (url.pathname === "/api/auth/register" && request.method === "POST") {
      return handleRegister(request, env);
    }

    if (url.pathname === "/api/contacts/sync" && request.method === "POST") {
      return handleContactsSync(request, env);
    }

    if (url.pathname === "/api/contacts" && request.method === "GET") {
      return handleContactsGet(url, request, env);
    }

    if (url.pathname === "/api/recordings" && request.method === "POST") {
      return handleRecordingUpload(url, request, env);
    }

    if (url.pathname === "/api/recordings" && request.method === "GET") {
      return handleRecordingsList(url, request, env);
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

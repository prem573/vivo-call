import { Capacitor, registerPlugin } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";
import type { CallLogEntry, Contact } from "../types";
import { formatCallTime } from "../data/seed";

export interface PermissionStatus {
  contacts: boolean;
  callLog: boolean;
  phone: boolean;
  audio: boolean;
  camera: boolean;
}

export interface DeviceSimInfo {
  slot: number;
  label: string;
}

export interface DeviceInfoResult {
  sims: DeviceSimInfo[];
  phoneNumber: string;
  deviceModel: string;
}

export interface AppVersionInfo {
  versionName: string;
  versionCode: number;
}

interface RawContact {
  id: string;
  name: string;
  phone: string;
  favorite?: boolean;
  syncedGoogle?: boolean;
}

interface RawCallLog {
  id: string;
  name: string;
  phone: string;
  region?: string;
  direction: "incoming" | "outgoing" | "missed";
  timestamp: number;
  durationSec: number;
  volte?: boolean;
  hd?: boolean;
}

interface DevicePhonePluginInterface {
  requestAllPermissions(): Promise<PermissionStatus>;
  requestCameraPermission(): Promise<{ granted: boolean }>;
  getPermissionStatus(): Promise<PermissionStatus>;
  getAppVersion(): Promise<AppVersionInfo>;
  downloadAndInstallApk(options: { url: string }): Promise<{ status: string }>;
  getContacts(): Promise<{ contacts: RawContact[] }>;
  addContact(options: { name: string; phone: string }): Promise<{ ok: boolean }>;
  setFavorite(options: { contactId: string; favorite: boolean }): Promise<{ ok: boolean }>;
  getCallLogs(options?: { limit?: number }): Promise<{ logs: RawCallLog[] }>;
  deleteCallLogs(options: { ids: string[] }): Promise<{ deleted: number }>;
  getDeviceInfo(): Promise<DeviceInfoResult>;
  addListener(
    eventName: "contactsChanged" | "callLogsChanged",
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: "updateProgress",
    listenerFunc: (data: { percent: number }) => void
  ): Promise<PluginListenerHandle>;
}

const DevicePhone = registerPlugin<DevicePhonePluginInterface>("DevicePhone");

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

export async function getNativePermissionStatus(): Promise<PermissionStatus> {
  if (!isNativeAndroid()) {
    return { contacts: false, callLog: false, phone: false, audio: true, camera: true };
  }
  return DevicePhone.getPermissionStatus();
}

export async function requestNativePermissions(): Promise<PermissionStatus> {
  if (!isNativeAndroid()) {
    return { contacts: false, callLog: false, phone: false, audio: true, camera: true };
  }
  return DevicePhone.requestAllPermissions();
}

export async function requestNativeCameraPermission(): Promise<boolean> {
  if (!isNativeAndroid()) return true;
  try {
    const res = await DevicePhone.requestCameraPermission();
    return Boolean(res.granted);
  } catch {
    return false;
  }
}

export async function getNativeAppVersion(): Promise<AppVersionInfo | null> {
  if (!isNativeAndroid()) return null;
  try {
    return await DevicePhone.getAppVersion();
  } catch {
    return null;
  }
}

export async function installNativeApkUpdate(
  url: string,
  onProgress?: (percent: number) => void
): Promise<"installing" | "permission_required" | "failed"> {
  if (!isNativeAndroid()) return "failed";
  let handle: PluginListenerHandle | null = null;
  try {
    if (onProgress) {
      handle = await DevicePhone.addListener("updateProgress", (d) => {
        onProgress(d.percent || 0);
      });
    }
    const res = await DevicePhone.downloadAndInstallApk({ url });
    return res.status === "permission_required" ? "permission_required" : "installing";
  } catch {
    return "failed";
  } finally {
    if (handle) {
      try {
        await handle.remove();
      } catch {
        // ignore
      }
    }
  }
}

export async function fetchDeviceContacts(): Promise<Contact[]> {
  if (!isNativeAndroid()) return [];
  const { contacts } = await DevicePhone.getContacts();
  return (contacts || []).map((c) => ({
    id: String(c.id),
    name: c.name || c.phone,
    phone: c.phone,
    syncedGoogle: Boolean(c.syncedGoogle),
    favorite: Boolean(c.favorite),
  }));
}

export async function fetchDeviceCallLogs(limit = 150): Promise<CallLogEntry[]> {
  if (!isNativeAndroid()) return [];
  const { logs } = await DevicePhone.getCallLogs({ limit });
  return (logs || []).map((l) => ({
    id: String(l.id),
    name: l.name || l.phone || "Unknown",
    phone: l.phone || "",
    region: l.region || "",
    direction: l.direction,
    timestamp: l.timestamp,
    timeLabel: formatCallTime(l.timestamp),
    durationSec: l.durationSec || 0,
    volte: l.volte ?? true,
    hd: Boolean(l.hd),
  }));
}

export async function addDeviceContact(name: string, phone: string): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await DevicePhone.addContact({ name, phone });
    return Boolean(res.ok);
  } catch {
    return false;
  }
}

export async function setDeviceFavorite(contactId: string, favorite: boolean): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await DevicePhone.setFavorite({ contactId, favorite });
    return Boolean(res.ok);
  } catch {
    return false;
  }
}

export async function deleteDeviceCallLogs(ids: string[]): Promise<number> {
  if (!isNativeAndroid() || ids.length === 0) return 0;
  try {
    const res = await DevicePhone.deleteCallLogs({ ids });
    return res.deleted || 0;
  } catch {
    return 0;
  }
}

export async function fetchDeviceInfo(): Promise<DeviceInfoResult | null> {
  if (!isNativeAndroid()) return null;
  try {
    return await DevicePhone.getDeviceInfo();
  } catch {
    return null;
  }
}

export async function subscribeDeviceChanges(handlers: {
  onContactsChanged: () => void;
  onCallLogsChanged: () => void;
}): Promise<() => void> {
  if (!isNativeAndroid()) return () => {};
  const handles: PluginListenerHandle[] = [];
  try {
    handles.push(await DevicePhone.addListener("contactsChanged", handlers.onContactsChanged));
    handles.push(await DevicePhone.addListener("callLogsChanged", handlers.onCallLogsChanged));
  } catch {
    // ignore
  }
  return () => {
    handles.forEach((h) => {
      try {
        h.remove();
      } catch {
        // ignore
      }
    });
  };
}

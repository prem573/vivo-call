import { APP_VERSION, GITHUB_REPO } from "../version";
import { getNativeAppVersion, isNativeAndroid } from "./devicePhone";

export interface UpdateInfo {
  available: boolean;
  currentVersion: string;
  latestVersion: string;
  apkUrl: string | null;
  releaseUrl: string;
  notes: string;
}

function parseVersion(raw: string): number[] {
  return raw
    .replace(/^v/i, "")
    .split(".")
    .map((p) => parseInt(p.replace(/\D/g, ""), 10) || 0);
}

export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const va = a[i] || 0;
    const vb = b[i] || 0;
    if (va > vb) return true;
    if (va < vb) return false;
  }
  return false;
}

export async function checkForAppUpdate(): Promise<UpdateInfo | null> {
  try {
    let currentVersion = APP_VERSION;
    if (isNativeAndroid()) {
      const nativeVer = await getNativeAppVersion();
      if (nativeVer?.versionName) {
        currentVersion = nativeVer.versionName;
      }
    }

    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      body?: string;
      assets?: Array<{ name: string; browser_download_url: string }>;
    };

    const latestVersion = (data.tag_name || "").replace(/^v/i, "");
    if (!latestVersion) return null;

    const apkAsset = (data.assets || []).find((a) => a.name.toLowerCase().endsWith(".apk"));
    return {
      available: isNewerVersion(latestVersion, currentVersion),
      currentVersion,
      latestVersion,
      apkUrl: apkAsset?.browser_download_url || null,
      releaseUrl: data.html_url || `https://github.com/${GITHUB_REPO}/releases`,
      notes: data.body || "",
    };
  } catch {
    return null;
  }
}

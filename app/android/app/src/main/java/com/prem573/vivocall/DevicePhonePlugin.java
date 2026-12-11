package com.prem573.vivocall;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.ContentProviderOperation;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.database.ContentObserver;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.CallLog;
import android.provider.ContactsContract;
import android.provider.Settings;
import android.telephony.SubscriptionInfo;
import android.telephony.SubscriptionManager;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "DevicePhone",
    permissions = {
        @Permission(
            alias = "contacts",
            strings = {
                Manifest.permission.READ_CONTACTS,
                Manifest.permission.WRITE_CONTACTS
            }
        ),
        @Permission(
            alias = "callLog",
            strings = {
                Manifest.permission.READ_CALL_LOG,
                Manifest.permission.WRITE_CALL_LOG
            }
        ),
        @Permission(
            alias = "phone",
            strings = {
                Manifest.permission.READ_PHONE_STATE
            }
        ),
        @Permission(
            alias = "audio",
            strings = {
                Manifest.permission.RECORD_AUDIO
            }
        ),
        @Permission(
            alias = "camera",
            strings = {
                Manifest.permission.CAMERA
            }
        )
    }
)
public class DevicePhonePlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private ContentObserver contactsObserver;
    private ContentObserver callLogObserver;
    private boolean observersRegistered = false;

    @Override
    public void load() {
        super.load();
        registerObserversIfPermitted();
    }

    @Override
    protected void handleOnDestroy() {
        unregisterObservers();
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    private boolean hasAndroidPermission(String perm) {
        return ContextCompat.checkSelfPermission(getContext(), perm) == PackageManager.PERMISSION_GRANTED;
    }

    private void registerObserversIfPermitted() {
        if (observersRegistered) return;
        ContentResolver resolver = getContext().getContentResolver();
        Handler handler = new Handler(Looper.getMainLooper());

        if (hasAndroidPermission(Manifest.permission.READ_CONTACTS)) {
            contactsObserver = new ContentObserver(handler) {
                @Override
                public void onChange(boolean selfChange) {
                    notifyListeners("contactsChanged", new JSObject());
                }
            };
            resolver.registerContentObserver(ContactsContract.Contacts.CONTENT_URI, true, contactsObserver);
        }

        if (hasAndroidPermission(Manifest.permission.READ_CALL_LOG)) {
            callLogObserver = new ContentObserver(handler) {
                @Override
                public void onChange(boolean selfChange) {
                    notifyListeners("callLogsChanged", new JSObject());
                }
            };
            resolver.registerContentObserver(CallLog.Calls.CONTENT_URI, true, callLogObserver);
        }

        observersRegistered = (contactsObserver != null || callLogObserver != null);
    }

    private void unregisterObservers() {
        ContentResolver resolver = getContext().getContentResolver();
        if (contactsObserver != null) {
            resolver.unregisterContentObserver(contactsObserver);
            contactsObserver = null;
        }
        if (callLogObserver != null) {
            resolver.unregisterContentObserver(callLogObserver);
            callLogObserver = null;
        }
        observersRegistered = false;
    }

    /** Request contacts + call log + phone + audio ONLY (never camera at startup). */
    @PluginMethod
    public void requestAllPermissions(PluginCall call) {
        requestPermissionForAliases(
            new String[] { "contacts", "callLog", "phone", "audio" },
            call,
            "permissionsCallback"
        );
    }

    @PermissionCallback
    private void permissionsCallback(PluginCall call) {
        unregisterObservers();
        registerObserversIfPermitted();

        JSObject res = new JSObject();
        res.put("contacts", getPermissionState("contacts") == PermissionState.GRANTED);
        res.put("callLog", getPermissionState("callLog") == PermissionState.GRANTED);
        res.put("phone", getPermissionState("phone") == PermissionState.GRANTED);
        res.put("audio", getPermissionState("audio") == PermissionState.GRANTED);
        res.put("camera", getPermissionState("camera") == PermissionState.GRANTED);
        call.resolve(res);
    }

    /** Request CAMERA only on-demand when user taps Video Call. */
    @PluginMethod
    public void requestCameraPermission(PluginCall call) {
        if (hasAndroidPermission(Manifest.permission.CAMERA)) {
            call.resolve(new JSObject().put("granted", true));
            return;
        }
        requestPermissionForAlias("camera", call, "cameraPermissionCallback");
    }

    @PermissionCallback
    private void cameraPermissionCallback(PluginCall call) {
        call.resolve(new JSObject().put("granted", getPermissionState("camera") == PermissionState.GRANTED));
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        JSObject res = new JSObject();
        res.put("contacts", hasAndroidPermission(Manifest.permission.READ_CONTACTS));
        res.put("callLog", hasAndroidPermission(Manifest.permission.READ_CALL_LOG));
        res.put("phone", hasAndroidPermission(Manifest.permission.READ_PHONE_STATE));
        res.put("audio", hasAndroidPermission(Manifest.permission.RECORD_AUDIO));
        res.put("camera", hasAndroidPermission(Manifest.permission.CAMERA));
        call.resolve(res);
    }

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        try {
            PackageInfo pInfo = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            JSObject res = new JSObject();
            res.put("versionName", pInfo.versionName != null ? pInfo.versionName : "1.0.0");
            long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? pInfo.getLongVersionCode()
                : pInfo.versionCode;
            res.put("versionCode", code);
            call.resolve(res);
        } catch (Exception e) {
            JSObject res = new JSObject();
            res.put("versionName", "1.0.0");
            res.put("versionCode", 1);
            call.resolve(res);
        }
    }

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        String apkUrl = call.getString("url");
        if (apkUrl == null || apkUrl.trim().isEmpty()) {
            call.reject("APK download URL is required");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject res = new JSObject();
            res.put("status", "permission_required");
            call.resolve(res);
            return;
        }

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                String currentUrl = apkUrl;
                int redirects = 0;
                while (redirects < 5) {
                    conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                    conn.setInstanceFollowRedirects(true);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(60000);
                    int code = conn.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_PERM ||
                        code == HttpURLConnection.HTTP_MOVED_TEMP ||
                        code == HttpURLConnection.HTTP_SEE_OTHER ||
                        code == 307 || code == 308) {
                        currentUrl = conn.getHeaderField("Location");
                        conn.disconnect();
                        redirects++;
                    } else {
                        break;
                    }
                }

                if (conn == null || conn.getResponseCode() != HttpURLConnection.HTTP_OK) {
                    call.reject("Failed to download APK");
                    return;
                }

                long total = conn.getContentLengthLong();
                File apkFile = new File(getContext().getCacheDir(), "vivo-call-update.apk");
                if (apkFile.exists()) apkFile.delete();

                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(apkFile)) {
                    byte[] buffer = new byte[16384];
                    long downloaded = 0;
                    int read;
                    int lastPercent = -1;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        downloaded += read;
                        if (total > 0) {
                            int pct = (int) ((downloaded * 100) / total);
                            if (pct != lastPercent) {
                                lastPercent = pct;
                                notifyListeners("updateProgress", new JSObject().put("percent", pct));
                            }
                        }
                    }
                }

                Uri contentUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    apkFile
                );

                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(contentUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getContext().startActivity(installIntent);

                JSObject res = new JSObject();
                res.put("status", "installing");
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Update failed: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    @PluginMethod
    public void getContacts(PluginCall call) {
        if (!hasAndroidPermission(Manifest.permission.READ_CONTACTS)) {
            call.reject("READ_CONTACTS permission not granted");
            return;
        }
        registerObserversIfPermitted();

        executor.execute(() -> {
            try {
                ContentResolver resolver = getContext().getContentResolver();

                Map<String, Boolean> googleMap = new HashMap<>();
                try (Cursor rawCursor = resolver.query(
                    ContactsContract.RawContacts.CONTENT_URI,
                    new String[] {
                        ContactsContract.RawContacts.CONTACT_ID,
                        ContactsContract.RawContacts.ACCOUNT_TYPE
                    },
                    null,
                    null,
                    null
                )) {
                    if (rawCursor != null) {
                        int idxId = rawCursor.getColumnIndex(ContactsContract.RawContacts.CONTACT_ID);
                        int idxAcct = rawCursor.getColumnIndex(ContactsContract.RawContacts.ACCOUNT_TYPE);
                        while (rawCursor.moveToNext()) {
                            String cid = idxId >= 0 ? rawCursor.getString(idxId) : null;
                            String acct = idxAcct >= 0 ? rawCursor.getString(idxAcct) : null;
                            if (cid != null && acct != null && acct.contains("google")) {
                                googleMap.put(cid, true);
                            }
                        }
                    }
                } catch (Exception ignored) {
                }

                Map<String, JSObject> dedup = new LinkedHashMap<>();
                String[] projection = new String[] {
                    ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME_PRIMARY,
                    ContactsContract.CommonDataKinds.Phone.NUMBER,
                    ContactsContract.CommonDataKinds.Phone.STARRED
                };

                try (Cursor cursor = resolver.query(
                    ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                    projection,
                    null,
                    null,
                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME_PRIMARY + " COLLATE NOCASE ASC"
                )) {
                    if (cursor != null) {
                        int idxCid = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.CONTACT_ID);
                        int idxName = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME_PRIMARY);
                        int idxNum = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER);
                        int idxStar = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.STARRED);

                        while (cursor.moveToNext()) {
                            String cid = idxCid >= 0 ? cursor.getString(idxCid) : null;
                            String name = idxName >= 0 ? cursor.getString(idxName) : "";
                            String number = idxNum >= 0 ? cursor.getString(idxNum) : "";
                            boolean starred = idxStar >= 0 && cursor.getInt(idxStar) == 1;

                            if (number == null || number.trim().isEmpty()) continue;
                            String cleanNum = number.trim();
                            String key = (cid != null ? cid : name) + ":" + cleanNum.replaceAll("\\s+", "");
                            if (dedup.containsKey(key)) continue;

                            JSObject item = new JSObject();
                            item.put("id", cid != null ? cid : key);
                            item.put("name", (name != null && !name.trim().isEmpty()) ? name.trim() : cleanNum);
                            item.put("phone", cleanNum);
                            item.put("favorite", starred);
                            item.put("syncedGoogle", Boolean.TRUE.equals(googleMap.get(cid)));
                            dedup.put(key, item);
                        }
                    }
                }

                JSArray list = new JSArray();
                for (JSObject obj : dedup.values()) {
                    list.put(obj);
                }

                JSObject result = new JSObject();
                result.put("contacts", list);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Failed to read contacts: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void addContact(PluginCall call) {
        if (!hasAndroidPermission(Manifest.permission.WRITE_CONTACTS)) {
            call.reject("WRITE_CONTACTS permission not granted");
            return;
        }
        String name = call.getString("name", "").trim();
        String phone = call.getString("phone", "").trim();
        if (name.isEmpty() || phone.isEmpty()) {
            call.reject("Name and phone are required");
            return;
        }

        executor.execute(() -> {
            try {
                ArrayList<ContentProviderOperation> ops = new ArrayList<>();
                ops.add(ContentProviderOperation.newInsert(ContactsContract.RawContacts.CONTENT_URI)
                    .withValue(ContactsContract.RawContacts.ACCOUNT_TYPE, null)
                    .withValue(ContactsContract.RawContacts.ACCOUNT_NAME, null)
                    .build());

                ops.add(ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                    .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0)
                    .withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.StructuredName.CONTENT_ITEM_TYPE)
                    .withValue(ContactsContract.CommonDataKinds.StructuredName.DISPLAY_NAME, name)
                    .build());

                ops.add(ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                    .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0)
                    .withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Phone.CONTENT_ITEM_TYPE)
                    .withValue(ContactsContract.CommonDataKinds.Phone.NUMBER, phone)
                    .withValue(ContactsContract.CommonDataKinds.Phone.TYPE, ContactsContract.CommonDataKinds.Phone.TYPE_MOBILE)
                    .build());

                getContext().getContentResolver().applyBatch(ContactsContract.AUTHORITY, ops);
                call.resolve(new JSObject().put("ok", true));
            } catch (Exception e) {
                call.reject("Failed to add contact: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void setFavorite(PluginCall call) {
        if (!hasAndroidPermission(Manifest.permission.WRITE_CONTACTS)) {
            call.reject("WRITE_CONTACTS permission not granted");
            return;
        }
        String contactId = call.getString("contactId");
        boolean favorite = Boolean.TRUE.equals(call.getBoolean("favorite", false));
        if (contactId == null || contactId.isEmpty()) {
            call.reject("contactId required");
            return;
        }

        executor.execute(() -> {
            try {
                ContentValues values = new ContentValues();
                values.put(ContactsContract.Contacts.STARRED, favorite ? 1 : 0);
                Uri uri = Uri.withAppendedPath(ContactsContract.Contacts.CONTENT_URI, contactId);
                getContext().getContentResolver().update(uri, values, null, null);
                call.resolve(new JSObject().put("ok", true));
            } catch (Exception e) {
                call.reject("Failed to update favorite: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void getCallLogs(PluginCall call) {
        if (!hasAndroidPermission(Manifest.permission.READ_CALL_LOG)) {
            call.reject("READ_CALL_LOG permission not granted");
            return;
        }
        registerObserversIfPermitted();
        int limit = call.getInt("limit", 150);

        executor.execute(() -> {
            try {
                ContentResolver resolver = getContext().getContentResolver();
                String[] projection = new String[] {
                    CallLog.Calls._ID,
                    CallLog.Calls.CACHED_NAME,
                    CallLog.Calls.NUMBER,
                    CallLog.Calls.TYPE,
                    CallLog.Calls.DATE,
                    CallLog.Calls.DURATION,
                    CallLog.Calls.GEOCODED_LOCATION,
                    CallLog.Calls.FEATURES
                };

                JSArray logs = new JSArray();
                try (Cursor cursor = resolver.query(
                    CallLog.Calls.CONTENT_URI,
                    projection,
                    null,
                    null,
                    CallLog.Calls.DATE + " DESC"
                )) {
                    if (cursor != null) {
                        int idxId = cursor.getColumnIndex(CallLog.Calls._ID);
                        int idxName = cursor.getColumnIndex(CallLog.Calls.CACHED_NAME);
                        int idxNum = cursor.getColumnIndex(CallLog.Calls.NUMBER);
                        int idxType = cursor.getColumnIndex(CallLog.Calls.TYPE);
                        int idxDate = cursor.getColumnIndex(CallLog.Calls.DATE);
                        int idxDur = cursor.getColumnIndex(CallLog.Calls.DURATION);
                        int idxLoc = cursor.getColumnIndex(CallLog.Calls.GEOCODED_LOCATION);
                        int idxFeat = cursor.getColumnIndex(CallLog.Calls.FEATURES);

                        int count = 0;
                        while (cursor.moveToNext() && count < limit) {
                            String id = idxId >= 0 ? cursor.getString(idxId) : String.valueOf(count);
                            String name = idxName >= 0 ? cursor.getString(idxName) : null;
                            String num = idxNum >= 0 ? cursor.getString(idxNum) : "";
                            int type = idxType >= 0 ? cursor.getInt(idxType) : CallLog.Calls.INCOMING_TYPE;
                            long date = idxDate >= 0 ? cursor.getLong(idxDate) : System.currentTimeMillis();
                            long duration = idxDur >= 0 ? cursor.getLong(idxDur) : 0;
                            String loc = idxLoc >= 0 ? cursor.getString(idxLoc) : "";
                            int features = idxFeat >= 0 ? cursor.getInt(idxFeat) : 0;

                            String direction = "incoming";
                            if (type == CallLog.Calls.OUTGOING_TYPE) {
                                direction = "outgoing";
                            } else if (type == CallLog.Calls.MISSED_TYPE || type == CallLog.Calls.REJECTED_TYPE) {
                                direction = "missed";
                            }

                            boolean hd = (features & CallLog.Calls.FEATURES_HD_CALL) != 0;

                            JSObject row = new JSObject();
                            row.put("id", id);
                            row.put("name", (name != null && !name.trim().isEmpty()) ? name.trim() : num);
                            row.put("phone", num != null ? num : "");
                            row.put("region", loc != null ? loc : "");
                            row.put("direction", direction);
                            row.put("timestamp", date);
                            row.put("durationSec", duration);
                            row.put("volte", true);
                            row.put("hd", hd);
                            logs.put(row);
                            count++;
                        }
                    }
                }

                JSObject res = new JSObject();
                res.put("logs", logs);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Failed to read call logs: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void deleteCallLogs(PluginCall call) {
        if (!hasAndroidPermission(Manifest.permission.WRITE_CALL_LOG)) {
            call.reject("WRITE_CALL_LOG permission not granted");
            return;
        }
        JSArray ids = call.getArray("ids");
        if (ids == null || ids.length() == 0) {
            call.resolve(new JSObject().put("deleted", 0));
            return;
        }

        executor.execute(() -> {
            int deleted = 0;
            try {
                ContentResolver resolver = getContext().getContentResolver();
                for (int i = 0; i < ids.length(); i++) {
                    String id = ids.optString(i, "");
                    if (!id.isEmpty()) {
                        deleted += resolver.delete(
                            CallLog.Calls.CONTENT_URI,
                            CallLog.Calls._ID + " = ?",
                            new String[] { id }
                        );
                    }
                }
                call.resolve(new JSObject().put("deleted", deleted));
            } catch (Exception e) {
                call.reject("Failed to delete call logs: " + e.getMessage());
            }
        });
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void getDeviceInfo(PluginCall call) {
        JSObject res = new JSObject();
        JSArray sims = new JSArray();
        String detectedPhone = "";

        try {
            if (hasAndroidPermission(Manifest.permission.READ_PHONE_STATE)) {
                SubscriptionManager sm = (SubscriptionManager) getContext().getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE);
                if (sm != null) {
                    List<SubscriptionInfo> list = sm.getActiveSubscriptionInfoList();
                    if (list != null) {
                        for (SubscriptionInfo info : list) {
                            JSObject s = new JSObject();
                            CharSequence carrier = info.getCarrierName();
                            CharSequence display = info.getDisplayName();
                            s.put("slot", info.getSimSlotIndex() + 1);
                            s.put("label", display != null && display.length() > 0 ? display.toString() : (carrier != null ? carrier.toString() : "SIM " + (info.getSimSlotIndex() + 1)));
                            sims.put(s);

                            if (detectedPhone.isEmpty()) {
                                String num = null;
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                    if (hasAndroidPermission(Manifest.permission.READ_PHONE_NUMBERS)) {
                                        num = sm.getPhoneNumber(info.getSubscriptionId());
                                    }
                                } else {
                                    num = info.getNumber();
                                }
                                if (num != null && !num.trim().isEmpty()) {
                                    detectedPhone = num.trim();
                                }
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }

        res.put("sims", sims);
        res.put("phoneNumber", detectedPhone);
        res.put("deviceModel", Build.MANUFACTURER + " " + Build.MODEL);
        call.resolve(res);
    }
}

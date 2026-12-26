#!/usr/bin/env bash
set -euo pipefail

# Build the current offline chess web app into a minimal Android WebView APK.
# The project is intentionally generated under /tmp; only the requested APK is
# left in /workspace.
ROOT="/workspace"
APP_HTML="$ROOT/satranc-akademi-app/web/index.html"
OUT_APK="$ROOT/satranc-ogren.apk"
VERSION_CODE=7
VERSION_NAME="1.1.5"
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$HOME/Android/Sdk}}"
BUILD_TOOLS="${ANDROID_BUILD_TOOLS:-$SDK/build-tools/35.0.0}"
PLATFORM="${ANDROID_PLATFORM:-$SDK/platforms/android-35/android.jar}"
WORK="$(mktemp -d /tmp/chess-apk-build.XXXXXX)"
trap 'rm -rf "$WORK"' EXIT

# Google ships the native SDK packaging tools as x86-64 binaries. On ARM64
# hosts (including this build environment), use the installed QEMU user-mode
# runner and its small x86-64 runtime if available.
run_native() {
  if [[ "$(uname -m)" == "aarch64" && "$(file -b "$1")" == *"x86-64"* ]]; then
    local qemu="$(command -v qemu-x86_64-static || true)"
    local root="${ANDROID_X86_RUNTIME:-/tmp/x86root}"
    if [[ -z "$qemu" || ! -e "$root/lib64/ld-linux-x86-64.so.2" ]]; then
      echo "ARM64 host needs qemu-x86_64-static and an x86-64 runtime at $root" >&2
      exit 1
    fi
    "$qemu" -L "$root" "$@"
  else
    "$@"
  fi
}

for f in "$APP_HTML" "$PLATFORM" "$BUILD_TOOLS/aapt2" "$BUILD_TOOLS/d8" "$BUILD_TOOLS/zipalign" "$BUILD_TOOLS/apksigner"; do
  if [[ ! -f "$f" || ! -x "$f" && "$f" != "$APP_HTML" && "$f" != "$PLATFORM" ]]; then
    echo "Missing required build file: $f" >&2
    exit 1
  fi
done

mkdir -p "$WORK/src/com/satranc/ogrenme" "$WORK/res/values" "$WORK/assets"
cp "$APP_HTML" "$WORK/assets/index.html"

mkdir -p "$WORK/res/xml"
cat > "$WORK/res/xml/file_paths.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <cache-path name="updates" path="updates/" />
</paths>
EOF

cat > "$WORK/AndroidManifest.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="com.satranc.ogrenme"
    android:versionCode="7"
    android:versionName="1.1.5">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />
    <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="35" />
    <application
        android:theme="@style/AppTheme"
        android:label="Satranç Öğrenme"
        android:allowBackup="false"
        android:supportsRtl="true"
        android:usesCleartextTraffic="false">
        <activity
            android:name=".MainActivity"
            android:screenOrientation="unspecified"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
        <provider
            android:name=".MainActivity$UpdateFileProvider"
            android:authorities="com.satranc.ogrenme.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/file_paths" />
        </provider>
    </application>
</manifest>
EOF

cat > "$WORK/res/values/styles.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="android:style/Theme.Material.Light.NoActionBar">
        <item name="android:fontFamily">sans</item>
        <item name="android:colorAccent">#1565C0</item>
        <item name="android:navigationBarColor">#000000</item>
        <item name="android:windowLightStatusBar">true</item>
        <item name="android:statusBarColor">#FFFFFF</item>
    </style>
</resources>
EOF

cat > "$WORK/src/com/satranc/ogrenme/MainActivity.java" <<'EOF'
package com.satranc.ogrenme;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.provider.Settings;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.atomic.AtomicBoolean;

public final class MainActivity extends Activity {
    private static final String UPDATE_URL_PATTERN = "https://github\\.com/satrancakademi2027/satranc-akademi/releases/download/v[0-9]+\\.[0-9]+\\.[0-9]+/(satranc-ogren|satranc-akademi)\\.apk";
    private static final long MAX_UPDATE_BYTES = 100L * 1024L * 1024L;
    private static final int MAX_REDIRECTS = 5;
    private static final String[] REDIRECT_HOSTS = { "github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com", "github-releases.githubusercontent.com" };
    private WebView webView;
    private final AtomicBoolean updating = new AtomicBoolean(false);
    private File pendingApk;

    public static final class UpdateFileProvider extends android.content.ContentProvider {
        private static final String AUTHORITY = "com.satranc.ogrenme.fileprovider";
        @Override public boolean onCreate() { return true; }
        @Override public android.database.Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) { return null; }
        @Override public String getType(Uri uri) { return "application/vnd.android.package-archive"; }
        @Override public Uri insert(Uri uri, android.content.ContentValues values) { return null; }
        @Override public int delete(Uri uri, String selection, String[] selectionArgs) { return 0; }
        @Override public int update(Uri uri, android.content.ContentValues values, String selection, String[] selectionArgs) { return 0; }
        @Override public android.os.ParcelFileDescriptor openFile(Uri uri, String mode) throws java.io.FileNotFoundException {
            File dir = new File(getContext().getCacheDir(), "updates");
            File file = new File(dir, "satranc-akademi.apk");
            if (!"/updates/satranc-akademi.apk".equals(uri.getPath())) throw new java.io.FileNotFoundException("invalid update path");
            if (!file.exists()) throw new java.io.FileNotFoundException("update apk");
            return android.os.ParcelFileDescriptor.open(file, android.os.ParcelFileDescriptor.MODE_READ_ONLY);
        }
        static Uri uriFor(File file) { return Uri.parse("content://" + AUTHORITY + "/updates/" + Uri.encode(file.getName())); }
    }

    public final class UpdateBridge {
        @JavascriptInterface
        public String installApk(String value) {
            if (!updating.compareAndSet(false, true)) return "busy";
            try {
                if (webView == null || !"file:///android_asset/index.html".equals(webView.getUrl())) { updating.set(false); return "unavailable"; }
                Uri uri = Uri.parse(value == null ? "" : value.trim());
                String requested = uri.toString();
                if (!requested.matches(UPDATE_URL_PATTERN) || uri.getQuery() != null || uri.getFragment() != null) {
                    updating.set(false);
                    return "invalid";
                }
                final boolean canInstall = Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls();
                if (!canInstall) {
                    updating.set(false);
                    runOnUiThread(() -> {
                        try {
                            Intent permission = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                            permission.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(permission);
                            setMessage("🔐 Kurulum iznini açıp ardından güncelleme düğmesine yeniden dokun.");
                        } catch (Exception e) {
                            setMessage("⚠️ Kurulum izni ekranı açılamadı.");
                        }
                    });
                    return "permission";
                }
                new Thread(() -> {
                    File out = null;
                    try {
                        File dir = new File(getCacheDir(), "updates");
                        if (!dir.exists()) dir.mkdirs();
                        out = new File(dir, "satranc-akademi.apk.part");
                        URL url = new URL(requested);
                        HttpURLConnection connection = null;
                        for (int redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
                            if (!"https".equalsIgnoreCase(url.getProtocol()) || !isApprovedHost(url.getHost())) throw new Exception("unapproved host");
                            connection = (HttpURLConnection) url.openConnection();
                            connection.setInstanceFollowRedirects(false);
                            connection.setConnectTimeout(20000); connection.setReadTimeout(60000);
                            connection.setRequestProperty("User-Agent", "Satranç Öğrenme/1.1.5");
                            int status = connection.getResponseCode();
                            if (status >= 200 && status < 300) break;
                            if (status < 300 || status >= 400 || redirects == MAX_REDIRECTS) throw new Exception("bad http status");
                            String location = connection.getHeaderField("Location");
                            if (location == null) throw new Exception("missing redirect");
                            url = new URL(url, location); connection.disconnect(); connection = null;
                        }
                        if (connection == null) throw new Exception("no connection");
                        long declared = connection.getContentLengthLong();
                        if (declared < 1 || declared > MAX_UPDATE_BYTES) throw new Exception("invalid size");
                        InputStream input = connection.getInputStream();
                        FileOutputStream output = new FileOutputStream(out);
                        byte[] buffer = new byte[8192];
                        int read;
                        long total = 0;
                        while ((read = input.read(buffer)) != -1) { total += read; if (total > MAX_UPDATE_BYTES) throw new Exception("too large"); output.write(buffer, 0, read); }
                        output.flush();
                        output.close();
                        input.close();
                        connection.disconnect();
                        File apk = new File(dir, "satranc-akademi.apk");
                        if (!out.renameTo(apk)) throw new Exception("cannot finalize download");
                        android.content.pm.PackageInfo info = getPackageManager().getPackageArchiveInfo(apk.getAbsolutePath(), 0);
                        if (info == null || !getPackageName().equals(info.packageName) || info.versionCode < 7) throw new Exception("invalid apk version");
                        pendingApk = apk;
                        runOnUiThread(() -> { updating.set(false); openInstaller(apk); });
                    } catch (Exception e) {
                        if (out != null) out.delete();
                        updating.set(false);
                        runOnUiThread(() -> setMessage("⚠️ Güncelleme indirilemedi — internet bağlantını kontrol edip yeniden dene."));
                    }
                }).start();
                return "started";
            } catch (Exception e) {
                updating.set(false);
                return "invalid";
            }
        }

        private boolean isApprovedHost(String host) {
            for (String approved : REDIRECT_HOSTS) if (approved.equalsIgnoreCase(host)) return true;
            return false;
        }

        private void openInstaller(File apk) {
            try {
                Uri uri = UpdateFileProvider.uriFor(apk);
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(uri, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
                setMessage("📦 Kurulum ekranı açıldı. Kurulumu onaylaman yeterli.");
            } catch (Exception e) {
                setMessage("⚠️ Kurulum ekranı açılamadı. Bir kez daha dene.");
            }
        }

        private void setMessage(String text) {
            if (webView != null) webView.evaluateJavascript("window.__setUpdateMessage&&window.__setUpdateMessage(" + org.json.JSONObject.quote(text) + ")", null);
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        webView = new WebView(this);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri uri = Uri.parse(url);
                if ("http".equals(uri.getScheme()) || "https".equals(uri.getScheme())) {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    return true;
                }
                // Yalnızca paket içindeki başlangıç sayfasına izin ver.
                return !"file:///android_asset/index.html".equals(url);
            }
        });
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccessFromFileURLs(false);
        // Keep file:// cross-origin access for the existing online/GitHub flows.
        settings.setAllowUniversalAccessFromFileURLs(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        webView.addJavascriptInterface(new UpdateBridge(), "AndroidAppUpdater");
        setContentView(webView);
        webView.loadUrl("file:///android_asset/index.html");
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
EOF

# Compile resources and manifest.
mkdir -p "$WORK/compiled-res" "$WORK/gen" "$WORK/linked"
run_native "$BUILD_TOOLS/aapt2" compile --dir "$WORK/res" -o "$WORK/compiled-res/resources.zip"
run_native "$BUILD_TOOLS/aapt2" link \
  -o "$WORK/linked/base.apk" \
  -I "$PLATFORM" \
  --manifest "$WORK/AndroidManifest.xml" \
  --java "$WORK/gen" \
  --min-sdk-version 24 \
  --target-sdk-version 35 \
  --auto-add-overlay \
  "$WORK/compiled-res/resources.zip"

# Compile the tiny Activity and dex it with the platform's dx libraries.
mkdir -p "$WORK/classes"
javac -encoding UTF-8 -source 8 -target 8 -classpath "$PLATFORM" -d "$WORK/classes" \
  "$WORK/src/com/satranc/ogrenme/MainActivity.java"
mkdir -p "$WORK/dex"
"$BUILD_TOOLS/d8" --min-api 24 --lib "$PLATFORM" --output "$WORK/dex" \
  $(find "$WORK/classes" -name '*.class' -print)

# Add dex and the current HTML asset, then align and debug-sign. aapt2's
# command set differs across SDK releases, so use the standard ZIP tool here.
# classes.dex must be at the APK root; the web app remains under assets/.
(cd "$WORK/dex" && zip -q "$WORK/linked/base.apk" classes.dex)
(cd "$WORK" && zip -q "$WORK/linked/base.apk" assets/index.html)
run_native "$BUILD_TOOLS/zipalign" -f -p 4 "$WORK/linked/base.apk" "$WORK/aligned.apk"
mkdir -p "$ROOT/.satranc-apk-signing"
chmod 700 "$ROOT/.satranc-apk-signing"
keystore="$ROOT/.satranc-apk-signing/debug.keystore"
if [[ ! -f "$keystore" ]]; then
  echo "Required signing keystore is missing: $keystore" >&2
  exit 1
fi
chmod 600 "$keystore"
SIGNED_APK="$WORK/satranc-ogren.apk"
run_native "$BUILD_TOOLS/apksigner" sign --ks "$keystore" --ks-pass pass:android --ks-key-alias androiddebugkey \
  --out "$SIGNED_APK" "$WORK/aligned.apk"
run_native "$BUILD_TOOLS/apksigner" verify --verbose "$SIGNED_APK"
cp "$SIGNED_APK" "$OUT_APK"

echo "Built: $OUT_APK ($(stat -c '%s bytes' "$OUT_APK"))"

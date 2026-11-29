package com.ripple.mobile;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ActivityInfo;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioManager;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    private static final int AUDIO_PERMISSION_REQUEST = 41;
    private static final int NOTIFICATION_PERMISSION_REQUEST = 42;
    private static final int LRC_PICKER_REQUEST = 43;
    private WebView webView;
    private boolean pageReady;
    private volatile boolean libraryScanning;
    private volatile long lastLibraryScan;
    private String pendingLibrary = "[]";
    private final ExecutorService lyricExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService coverExecutor = Executors.newFixedThreadPool(2);
    private final BroadcastReceiver playbackReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            String state = intent.getStringExtra("state");
            if (state != null) callJs("window.RippleMobile&&RippleMobile.onPlaybackState(" + state + ")");
        }
    };

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureWindow();
        webView = new WebView(this);
        webView.setBackgroundColor(0xff070812);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setTextZoom(100);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.addJavascriptInterface(new MobileBridge(), "Mobile");
        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri target = request.getUrl();
                if (target.toString().startsWith("file:///android_asset/mobile/")) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, target)); } catch (Exception ignored) { }
                return true;
            }
            @Override public void onPageFinished(WebView view, String url) {
                pageReady = true;
                callJs("window.RippleMobile&&RippleMobile.receiveLibrary(" + pendingLibrary + ")");
                callJs("window.RippleMobile&&RippleMobile.onPlaybackState(" + PlaybackService.currentStateJson() + ")");
                ensurePermissions();
            }
        });
        webView.setWebChromeClient(new WebChromeClient());
        setContentView(webView);
        webView.loadUrl("file:///android_asset/mobile/index.html");
        registerPlaybackReceiver();
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
    }

    private void configureWindow() {
        Window window = getWindow();
        window.setStatusBarColor(android.graphics.Color.TRANSPARENT);
        window.setNavigationBarColor(0xff070812);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false);
        } else {
            window.getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
    }

    @SuppressLint("UnspecifiedRegisterReceiverFlag")
    private void registerPlaybackReceiver() {
        IntentFilter filter = new IntentFilter(PlaybackService.ACTION_STATE);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(playbackReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(playbackReceiver, filter);
    }

    private String audioPermission() {
        return Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_AUDIO : Manifest.permission.READ_EXTERNAL_STORAGE;
    }

    private void ensurePermissions() {
        if (checkSelfPermission(audioPermission()) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{audioPermission()}, AUDIO_PERMISSION_REQUEST);
            return;
        }
        scanLibrary();
        requestNotificationPermission();
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_PERMISSION_REQUEST);
        }
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == AUDIO_PERMISSION_REQUEST) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                scanLibrary();
                requestNotificationPermission();
            }
            else callJs("window.RippleMobile&&RippleMobile.permissionDenied()");
        }
    }

    private void scanLibrary() {
        if (libraryScanning) return;
        if (System.currentTimeMillis() - lastLibraryScan < 3000 && !"[]".equals(pendingLibrary)) {
            callJs("window.RippleMobile&&RippleMobile.receiveLibrary(" + pendingLibrary + ")"); return;
        }
        libraryScanning = true;
        new Thread(() -> {
            JSONArray tracks = new JSONArray();
            Uri collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
            String[] projection = {
                MediaStore.Audio.Media._ID, MediaStore.Audio.Media.TITLE, MediaStore.Audio.Media.ARTIST,
                MediaStore.Audio.Media.ALBUM, MediaStore.Audio.Media.DURATION, MediaStore.Audio.Media.ALBUM_ID,
                MediaStore.Audio.Media.DATE_ADDED, MediaStore.Audio.Media.DISPLAY_NAME, MediaStore.Audio.Media.MIME_TYPE
            };
            String selection = MediaStore.Audio.Media.IS_MUSIC + "!=0 AND " + MediaStore.Audio.Media.DURATION + ">15000";
            try (Cursor cursor = getContentResolver().query(collection, projection, selection, null,
                    MediaStore.Audio.Media.DATE_ADDED + " DESC")) {
                if (cursor != null) {
                    int idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
                    int titleCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE);
                    int artistCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST);
                    int albumCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM);
                    int durationCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION);
                    int albumIdCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM_ID);
                    int dateCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DATE_ADDED);
                    int fileCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DISPLAY_NAME);
                    int mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.MIME_TYPE);
                    while (cursor.moveToNext() && tracks.length() < 5000) {
                        long id = cursor.getLong(idCol);
                        JSONObject item = new JSONObject();
                        item.put("id", String.valueOf(id));
                        item.put("uri", Uri.withAppendedPath(collection, String.valueOf(id)).toString());
                        item.put("title", clean(cursor.getString(titleCol), "未知歌曲"));
                        item.put("artist", cleanArtist(cursor.getString(artistCol)));
                        item.put("album", clean(cursor.getString(albumCol), "本地音乐"));
                        item.put("duration", cursor.getLong(durationCol));
                        item.put("albumId", cursor.getLong(albumIdCol));
                        item.put("added", cursor.getLong(dateCol));
                        item.put("fileName", clean(cursor.getString(fileCol), ""));
                        item.put("mime", clean(cursor.getString(mimeCol), "audio/*"));
                        tracks.put(item);
                    }
                }
            } catch (Exception ignored) { }
            pendingLibrary = tracks.toString();
            lastLibraryScan = System.currentTimeMillis();
            libraryScanning = false;
            callJs("window.RippleMobile&&RippleMobile.receiveLibrary(" + pendingLibrary + ")");
        }, "Ripple-library-scan").start();
    }

    private String clean(String value, String fallback) {
        if (value == null || value.trim().isEmpty() || "<unknown>".equalsIgnoreCase(value)) return fallback;
        return value.trim();
    }

    private String cleanArtist(String value) {
        return clean(value, "未知歌手");
    }

    private void callJs(String script) {
        if (webView == null || !pageReady) return;
        webView.post(() -> webView.evaluateJavascript(script, null));
    }

    private String coverData(long albumId) {
        if (albumId <= 0) return "";
        File coverDir = new File(getCacheDir(), "album-covers");
        File cached = new File(coverDir, albumId + ".jpg");
        if (cached.isFile()) {
            try (InputStream input = new java.io.FileInputStream(cached)) {
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192]; int read;
                while ((read = input.read(buffer)) > 0) output.write(buffer, 0, read);
                return "data:image/jpeg;base64," + Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP);
            } catch (Exception ignored) { }
        }
        Uri uri = Uri.parse("content://media/external/audio/albumart/" + albumId);
        try (InputStream input = getContentResolver().openInputStream(uri)) {
            if (input == null) return "";
            Bitmap bitmap = BitmapFactory.decodeStream(input);
            if (bitmap == null) return "";
            int max = 320;
            if (bitmap.getWidth() > max || bitmap.getHeight() > max) {
                float scale = Math.min((float) max / bitmap.getWidth(), (float) max / bitmap.getHeight());
                Bitmap scaled = Bitmap.createScaledBitmap(bitmap, Math.max(1, Math.round(bitmap.getWidth() * scale)),
                        Math.max(1, Math.round(bitmap.getHeight() * scale)), true);
                if (scaled != bitmap) bitmap.recycle();
                bitmap = scaled;
            }
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.JPEG, 78, output);
            bitmap.recycle();
            byte[] bytes = output.toByteArray();
            try {
                if (!coverDir.exists()) coverDir.mkdirs();
                try (FileOutputStream file = new FileOutputStream(cached)) { file.write(bytes); }
            } catch (Exception ignored) { }
            return "data:image/jpeg;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP);
        } catch (Exception ignored) {
            return "";
        }
    }

    private String coverForData(String trackJson) {
        MediaMetadataRetriever retriever = new MediaMetadataRetriever();
        try {
            JSONObject track = new JSONObject(trackJson == null ? "{}" : trackJson);
            long albumId = track.optLong("albumId", 0);
            String albumCover = coverData(albumId);
            if (!albumCover.isEmpty()) return albumCover;
            String id = track.optString("id", String.valueOf(Math.abs(track.optString("uri").hashCode())));
            File coverDir = new File(getCacheDir(), "album-covers");
            File cached = new File(coverDir, "track-" + id.replaceAll("[^a-zA-Z0-9]", "") + ".jpg");
            if (cached.isFile()) {
                byte[] bytes = java.nio.file.Files.readAllBytes(cached.toPath());
                return "data:image/jpeg;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP);
            }
            retriever.setDataSource(this, Uri.parse(track.optString("uri")));
            byte[] embedded = retriever.getEmbeddedPicture();
            if (embedded == null || embedded.length == 0) return "";
            Bitmap bitmap = BitmapFactory.decodeByteArray(embedded, 0, embedded.length);
            if (bitmap == null) return "";
            int max = 420;
            if (bitmap.getWidth() > max || bitmap.getHeight() > max) {
                float scale = Math.min((float) max / bitmap.getWidth(), (float) max / bitmap.getHeight());
                Bitmap resized = Bitmap.createScaledBitmap(bitmap, Math.max(1, Math.round(bitmap.getWidth() * scale)), Math.max(1, Math.round(bitmap.getHeight() * scale)), true);
                if (resized != bitmap) bitmap.recycle(); bitmap = resized;
            }
            ByteArrayOutputStream output = new ByteArrayOutputStream(); bitmap.compress(Bitmap.CompressFormat.JPEG, 80, output); bitmap.recycle();
            byte[] bytes = output.toByteArray(); if (!coverDir.exists()) coverDir.mkdirs();
            try (FileOutputStream file = new FileOutputStream(cached)) { file.write(bytes); }
            return "data:image/jpeg;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP);
        } catch (Exception ignored) { return ""; }
        finally { try { retriever.release(); } catch (Exception ignored) { } }
    }

    private void openLyricsPicker() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.setType("text/*");
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        startActivityForResult(intent, LRC_PICKER_REQUEST);
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != LRC_PICKER_REQUEST || resultCode != RESULT_OK || data == null) return;
        int imported = 0;
        ClipData clip = data.getClipData();
        if (clip != null) {
            for (int index = 0; index < clip.getItemCount(); index++) imported += importLyric(clip.getItemAt(index).getUri()) ? 1 : 0;
        } else if (data.getData() != null) {
            imported += importLyric(data.getData()) ? 1 : 0;
        }
        callJs("window.RippleMobile&&RippleMobile.lyricsImported(" + imported + ")");
    }

    private boolean importLyric(Uri uri) {
        try {
            String name = "";
            try (Cursor cursor = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) name = cursor.getString(0);
            }
            if (!name.toLowerCase(Locale.ROOT).endsWith(".lrc")) return false;
            try (InputStream input = getContentResolver().openInputStream(uri)) {
                if (input == null) return false;
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int read;
                while ((read = input.read(buffer)) > 0 && output.size() < 1024 * 1024) output.write(buffer, 0, read);
                String lyric = output.toString(StandardCharsets.UTF_8.name());
                getSharedPreferences("lyrics", MODE_PRIVATE).edit().putString(normalizeKey(name.replaceFirst("(?i)\\.lrc$", "")), lyric).apply();
                return true;
            }
        } catch (Exception ignored) {
            return false;
        }
    }

    private String normalizeKey(String input) {
        return input == null ? "" : input.toLowerCase(Locale.ROOT).replaceAll("[\\s._\\-—()（）]+", "");
    }

    private String lyricKey(JSONObject track) {
        return normalizeKey(track.optString("artist") + "-" + track.optString("title"));
    }

    private void matchLyrics(String trackJson, boolean force) {
        lyricExecutor.execute(() -> {
            JSONObject callback = new JSONObject();
            try {
                JSONObject track = new JSONObject(trackJson == null ? "{}" : trackJson);
                String title = track.optString("title").trim();
                String artist = track.optString("artist").trim();
                String album = track.optString("album").trim();
                long duration = Math.max(1, Math.round(track.optLong("duration", 0) / 1000d));
                String key = lyricKey(track);
                callback.put("key", key);
                callback.put("title", title);
                String cached = getSharedPreferences("lyrics", MODE_PRIVATE).getString(key, "");
                if (!cached.isEmpty() && !force) {
                    callback.put("status", "cached"); callback.put("lyric", cached); deliverLyricResult(callback); return;
                }
                long missedAt = getSharedPreferences("lyric_misses", MODE_PRIVATE).getLong(key, 0);
                if (!force && System.currentTimeMillis() - missedAt < 7L * 24 * 60 * 60 * 1000) {
                    callback.put("status", "not_found"); deliverLyricResult(callback); return;
                }
                callback.put("status", "matching"); deliverLyricResult(callback);
                JSONObject result = requestExactLyrics(title, artist, album, duration);
                if (result == null) {
                    Thread.sleep(350);
                    result = searchBestLyrics(title, artist, duration);
                }
                if (result == null) {
                    getSharedPreferences("lyric_misses", MODE_PRIVATE).edit().putLong(key, System.currentTimeMillis()).apply();
                    callback.put("status", "not_found"); deliverLyricResult(callback); return;
                }
                boolean instrumental = result.optBoolean("instrumental", false);
                String lyric = result.optString("syncedLyrics");
                if (lyric.isEmpty()) lyric = result.optString("plainLyrics");
                if (instrumental) lyric = "__INSTRUMENTAL__";
                if (lyric.isEmpty()) {
                    callback.put("status", "not_found"); deliverLyricResult(callback); return;
                }
                getSharedPreferences("lyrics", MODE_PRIVATE).edit()
                    .putString(key, lyric).putString(normalizeKey(title), lyric).apply();
                getSharedPreferences("lyric_misses", MODE_PRIVATE).edit().remove(key).apply();
                callback.put("status", instrumental ? "instrumental" : "matched");
                callback.put("lyric", lyric);
                callback.put("source", "LRCLIB");
                deliverLyricResult(callback);
            } catch (Exception error) {
                try { callback.put("status", "offline"); callback.put("message", error.getClass().getSimpleName()); } catch (Exception ignored) { }
                deliverLyricResult(callback);
            }
        });
    }

    private JSONObject requestExactLyrics(String title, String artist, String album, long duration) throws Exception {
        String query = "track_name=" + encode(title) + "&artist_name=" + encode(artist) +
            "&album_name=" + encode(album) + "&duration=" + duration;
        String json = httpGet("https://lrclib.net/api/get?" + query);
        return json == null || json.trim().isEmpty() ? null : new JSONObject(json);
    }

    private void searchLyricCandidates(String trackJson) {
        lyricExecutor.execute(() -> {
            JSONObject callback = new JSONObject();
            try {
                JSONObject track = new JSONObject(trackJson == null ? "{}" : trackJson);
                callback.put("status", "candidates"); callback.put("title", track.optString("title"));
                String response = httpGet("https://lrclib.net/api/search?track_name=" + encode(cleanMatchText(track.optString("title"))) + "&artist_name=" + encode(cleanMatchText(track.optString("artist"))));
                JSONArray source = response == null ? new JSONArray() : new JSONArray(response);
                JSONArray candidates = new JSONArray();
                for (int index = 0; index < source.length() && candidates.length() < 8; index++) {
                    JSONObject row = source.optJSONObject(index); if (row == null) continue;
                    JSONObject item = new JSONObject();
                    item.put("id", row.optLong("id")); item.put("title", row.optString("trackName"));
                    item.put("artist", row.optString("artistName")); item.put("album", row.optString("albumName"));
                    item.put("duration", Math.round(row.optDouble("duration", 0)));
                    item.put("synced", !row.optString("syncedLyrics").isEmpty()); candidates.put(item);
                }
                callback.put("candidates", candidates); deliverLyricResult(callback);
            } catch (Exception error) {
                try { callback.put("status", "offline"); } catch (Exception ignored) { }
                deliverLyricResult(callback);
            }
        });
    }

    private void selectLyricCandidate(String trackJson, long id) {
        lyricExecutor.execute(() -> {
            JSONObject callback = new JSONObject();
            try {
                JSONObject track = new JSONObject(trackJson == null ? "{}" : trackJson);
                JSONObject result = new JSONObject(httpGet("https://lrclib.net/api/get/" + id));
                String lyric = result.optBoolean("instrumental", false) ? "__INSTRUMENTAL__" : result.optString("syncedLyrics");
                if (lyric.isEmpty()) lyric = result.optString("plainLyrics");
                if (lyric.isEmpty()) throw new java.io.IOException("Empty lyrics");
                getSharedPreferences("lyrics", MODE_PRIVATE).edit().putString(lyricKey(track), lyric)
                    .putString(normalizeKey(track.optString("title")), lyric).apply();
                callback.put("title", track.optString("title")); callback.put("status", result.optBoolean("instrumental", false) ? "instrumental" : "matched");
                callback.put("lyric", lyric); callback.put("source", "LRCLIB manual");
            } catch (Exception error) {
                try { callback.put("status", "offline"); } catch (Exception ignored) { }
            }
            deliverLyricResult(callback);
        });
    }

    private JSONObject searchBestLyrics(String title, String artist, long duration) throws Exception {
        String json = httpGet("https://lrclib.net/api/search?track_name=" + encode(cleanMatchText(title)) + "&artist_name=" + encode(cleanMatchText(artist)));
        if (json == null || json.trim().isEmpty()) return null;
        JSONArray rows = new JSONArray(json); JSONObject best = null; double bestScore = -1;
        for (int index = 0; index < rows.length(); index++) {
            JSONObject row = rows.optJSONObject(index); if (row == null) continue;
            long difference = Math.abs(Math.round(row.optDouble("duration", duration)) - duration);
            double score = difference <= 2 ? 60 : difference <= 6 ? 35 : difference <= 15 ? 10 : -25;
            String rowTitle = normalizeKey(row.optString("trackName"));
            String rowArtist = normalizeKey(row.optString("artistName"));
            if (rowTitle.equals(normalizeKey(cleanMatchText(title)))) score += 45;
            else if (rowTitle.contains(normalizeKey(cleanMatchText(title)))) score += 22;
            if (rowArtist.contains(normalizeKey(cleanMatchText(artist)))) score += 28;
            if (!row.optString("syncedLyrics").isEmpty()) score += 8;
            if (score > bestScore) { bestScore = score; best = row; }
        }
        return bestScore >= 25 ? best : null;
    }

    private String cleanMatchText(String value) {
        return value == null ? "" : value.replaceAll("(?i)[\\[(（].*?(live|remaster|伴奏|现场|翻唱|版).*?[\\])）]", "").trim();
    }

    private String encode(String value) throws Exception { return URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8.name()); }

    private String httpGet(String address) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        connection.setConnectTimeout(7000); connection.setReadTimeout(12000);
        connection.setRequestProperty("User-Agent", "Ripple-Mobile/1.5.0 (Android; com.ripple.mobile)");
        connection.setRequestProperty("Accept", "application/json");
        try {
            int code = connection.getResponseCode();
            if (code == 404) return null;
            if (code == 429) throw new java.io.IOException("Rate limited");
            if (code < 200 || code >= 300) return null;
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
                StringBuilder result = new StringBuilder(); String line;
                while ((line = reader.readLine()) != null && result.length() < 1024 * 1024) result.append(line);
                return result.toString();
            }
        } finally { connection.disconnect(); }
    }

    private void deliverLyricResult(JSONObject result) {
        callJs("window.RippleMobile&&RippleMobile.onLyricMatched(" + result.toString() + ")");
    }

    private void handleBack() {
        callJs("window.RippleMobile&&RippleMobile.back()");
    }

    @SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed() { handleBack(); }

    @Override protected void onDestroy() {
        pageReady = false;
        lyricExecutor.shutdownNow();
        coverExecutor.shutdownNow();
        try { unregisterReceiver(playbackReceiver); } catch (Exception ignored) { }
        if (webView != null) { webView.destroy(); webView = null; }
        super.onDestroy();
    }

    @Override protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    public final class MobileBridge {
        @JavascriptInterface public void ready() { scanLibraryIfAllowed(); }
        @JavascriptInterface public void requestLibrary() { runOnUiThread(MainActivity.this::ensurePermissions); }
        @JavascriptInterface public String cover(long albumId) { return coverData(albumId); }
        @JavascriptInterface public String coverFor(String trackJson) { return coverForData(trackJson); }
        @JavascriptInterface public void requestCover(String trackJson) {
            coverExecutor.execute(() -> {
                JSONObject result = new JSONObject();
                try {
                    JSONObject track = new JSONObject(trackJson == null ? "{}" : trackJson);
                    result.put("key", track.optString("id", track.optString("uri")));
                    result.put("data", coverForData(trackJson));
                } catch (Exception ignored) { }
                callJs("window.onRippleCover&&onRippleCover(" + result.toString() + ")");
            });
        }
        @JavascriptInterface public void play(String queueJson, int index) {
            PlaybackService.prepareQueue(queueJson, index);
            Intent intent = new Intent(MainActivity.this, PlaybackService.class).setAction(PlaybackService.ACTION_LOAD);
            startForegroundService(intent);
        }
        @JavascriptInterface public void restoreSession() {
            startService(new Intent(MainActivity.this, PlaybackService.class).setAction(PlaybackService.ACTION_RESTORE));
        }
        @JavascriptInterface public String sessionQueue() {
            return getSharedPreferences("playback_session", MODE_PRIVATE).getString("queue", "[]");
        }
        @JavascriptInterface public void toggle() { sendPlaybackAction(PlaybackService.ACTION_TOGGLE); }
        @JavascriptInterface public void next() { sendPlaybackAction(PlaybackService.ACTION_NEXT); }
        @JavascriptInterface public void previous() { sendPlaybackAction(PlaybackService.ACTION_PREVIOUS); }
        @JavascriptInterface public void seek(long position) {
            Intent intent = new Intent(MainActivity.this, PlaybackService.class).setAction(PlaybackService.ACTION_SEEK);
            intent.putExtra("position", position); startService(intent);
        }
        @JavascriptInterface public void setEq(String preset) {
            Intent intent = new Intent(MainActivity.this, PlaybackService.class).setAction(PlaybackService.ACTION_EQ);
            intent.putExtra("preset", preset); startService(intent);
        }
        @JavascriptInterface public void setEqBands(String levels) {
            Intent intent = new Intent(MainActivity.this, PlaybackService.class).setAction(PlaybackService.ACTION_EQ_BANDS);
            intent.putExtra("levels", levels); startService(intent);
        }
        @JavascriptInterface public void sleep(int minutes) {
            Intent intent = new Intent(MainActivity.this, PlaybackService.class).setAction(PlaybackService.ACTION_SLEEP);
            intent.putExtra("minutes", minutes); startService(intent);
        }
        @JavascriptInterface public void setShuffle(boolean enabled) {
            Intent intent = new Intent(MainActivity.this, PlaybackService.class).setAction(PlaybackService.ACTION_SHUFFLE);
            intent.putExtra("enabled", enabled); startService(intent);
        }
        @JavascriptInterface public void setRepeat(String mode) {
            Intent intent = new Intent(MainActivity.this, PlaybackService.class).setAction(PlaybackService.ACTION_REPEAT);
            intent.putExtra("mode", mode); startService(intent);
        }
        @JavascriptInterface public void adjustVolume(int direction) {
            AudioManager audio = (AudioManager) getSystemService(AUDIO_SERVICE);
            if (audio == null) return;
            audio.adjustStreamVolume(AudioManager.STREAM_MUSIC,
                direction >= 0 ? AudioManager.ADJUST_RAISE : AudioManager.ADJUST_LOWER,
                AudioManager.FLAG_REMOVE_SOUND_AND_VIBRATE);
        }
        @JavascriptInterface public void openAudioOutput() {
            runOnUiThread(() -> {
                try { startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS)); }
                catch (Exception ignored) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
            });
        }
        @JavascriptInterface public void playNext(String trackJson) {
            Intent intent = new Intent(MainActivity.this, PlaybackService.class).setAction(PlaybackService.ACTION_PLAY_NEXT);
            intent.putExtra("track", trackJson); startService(intent);
        }
        @JavascriptInterface public void importLyrics() { runOnUiThread(MainActivity.this::openLyricsPicker); }
        @JavascriptInterface public String lyric(String title) {
            return getSharedPreferences("lyrics", MODE_PRIVATE).getString(normalizeKey(title), "");
        }
        @JavascriptInterface public String lyricFor(String trackJson) {
            try {
                JSONObject track = new JSONObject(trackJson == null ? "{}" : trackJson);
                String full = getSharedPreferences("lyrics", MODE_PRIVATE).getString(lyricKey(track), "");
                return full.isEmpty() ? getSharedPreferences("lyrics", MODE_PRIVATE).getString(normalizeKey(track.optString("title")), "") : full;
            } catch (Exception ignored) { return ""; }
        }
        @JavascriptInterface public void matchLyrics(String trackJson, boolean force) { MainActivity.this.matchLyrics(trackJson, force); }
        @JavascriptInterface public void searchLyricCandidates(String trackJson) { MainActivity.this.searchLyricCandidates(trackJson); }
        @JavascriptInterface public void selectLyricCandidate(String trackJson, long id) { MainActivity.this.selectLyricCandidate(trackJson, id); }
        @JavascriptInterface public void haptic(int strength) {
            Vibrator vibrator = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (vibrator == null) return;
            long duration = Math.max(8, Math.min(45, strength));
            vibrator.vibrate(VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE));
        }
        @JavascriptInterface public String cacheStats() {
            JSONObject result = new JSONObject();
            try {
                File dir = new File(getCacheDir(), "album-covers");
                File[] covers = dir.listFiles();
                result.put("covers", covers == null ? 0 : covers.length);
                result.put("lyrics", getSharedPreferences("lyrics", MODE_PRIVATE).getAll().size());
            } catch (Exception ignored) { }
            return result.toString();
        }
        @JavascriptInterface public void clearOfflineCache() {
            getSharedPreferences("lyrics", MODE_PRIVATE).edit().clear().apply();
            File[] covers = new File(getCacheDir(), "album-covers").listFiles();
            if (covers != null) for (File file : covers) file.delete();
        }
        @JavascriptInterface public void openMusicSearch(String platform, String query) {
            String keyword = Uri.encode(query == null ? "" : query.trim());
            String url;
            if ("qq".equals(platform)) url = "https://y.qq.com/n/ryqq/search?w=" + keyword;
            else if ("netease".equals(platform)) url = "https://music.163.com/#/search/m/?s=" + keyword;
            else if ("kugou".equals(platform)) url = "https://www.kugou.com/yy/html/search.html#searchType=song&searchKeyWord=" + keyword;
            else url = "https://www.baidu.com/s?wd=" + keyword + "%20%E9%9F%B3%E4%B9%90";
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) { }
        }
        @JavascriptInterface public void setImmersive(boolean enabled, boolean landscape) {
            runOnUiThread(() -> {
                if (enabled) {
                    if (Build.VERSION.SDK_INT >= 30) {
                        WindowInsetsController controller = getWindow().getInsetsController();
                        if (controller != null) {
                            controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                            controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                        }
                    } else getWindow().getDecorView().setSystemUiVisibility(5894);
                    if (landscape) setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                    if (Build.VERSION.SDK_INT >= 30) {
                        WindowInsetsController controller = getWindow().getInsetsController();
                        if (controller != null) controller.show(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                    } else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
                    getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }
        @JavascriptInterface public void keepScreenOn(boolean enabled) {
            runOnUiThread(() -> { if (enabled) getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); });
        }
        @JavascriptInterface public void shareTrack(String trackJson) {
            try {
                JSONObject track = new JSONObject(trackJson == null ? "{}" : trackJson);
                String text = "我正在用 Ripple 听《" + track.optString("title") + "》— " + track.optString("artist");
                Intent share = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(share, "分享歌曲"));
            } catch (Exception ignored) { }
        }
        @JavascriptInterface public String version() { return "1.5.0"; }
        @JavascriptInterface public void exitApp() { runOnUiThread(MainActivity.this::finish); }
    }

    private void scanLibraryIfAllowed() {
        if (checkSelfPermission(audioPermission()) == PackageManager.PERMISSION_GRANTED) scanLibrary();
    }

    private void sendPlaybackAction(String action) {
        startService(new Intent(this, PlaybackService.class).setAction(action));
    }
}

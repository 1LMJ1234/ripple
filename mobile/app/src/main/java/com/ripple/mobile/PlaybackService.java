package com.ripple.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.MediaMetadataRetriever;
import android.media.audiofx.Equalizer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.LruCache;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

public class PlaybackService extends Service implements MediaPlayer.OnPreparedListener,
        MediaPlayer.OnCompletionListener, MediaPlayer.OnErrorListener {
    public static final String ACTION_LOAD = "com.ripple.mobile.LOAD";
    public static final String ACTION_TOGGLE = "com.ripple.mobile.TOGGLE";
    public static final String ACTION_NEXT = "com.ripple.mobile.NEXT";
    public static final String ACTION_PREVIOUS = "com.ripple.mobile.PREVIOUS";
    public static final String ACTION_SEEK = "com.ripple.mobile.SEEK";
    public static final String ACTION_EQ = "com.ripple.mobile.EQ";
    public static final String ACTION_EQ_BANDS = "com.ripple.mobile.EQ_BANDS";
    public static final String ACTION_SLEEP = "com.ripple.mobile.SLEEP";
    public static final String ACTION_SHUFFLE = "com.ripple.mobile.SHUFFLE";
    public static final String ACTION_REPEAT = "com.ripple.mobile.REPEAT";
    public static final String ACTION_PLAY_NEXT = "com.ripple.mobile.PLAY_NEXT";
    public static final String ACTION_RESTORE = "com.ripple.mobile.RESTORE";
    public static final String ACTION_STOP = "com.ripple.mobile.STOP";
    public static final String ACTION_STATE = "com.ripple.mobile.STATE";
    private static final String CHANNEL_ID = "ripple_playback";
    private static final int NOTIFICATION_ID = 7701;
    private static String pendingQueueJson = "[]";
    private static int pendingIndex;
    private static volatile String lastState = "{\"ready\":false,\"playing\":false}";

    private final List<Track> queue = new ArrayList<>();
    private final Handler handler = new Handler(Looper.getMainLooper());
    private MediaPlayer player;
    private MediaSession mediaSession;
    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;
    private Equalizer equalizer;
    private final LruCache<String, Bitmap> artworkCache = new LruCache<>(8);
    private int currentIndex = -1;
    private long pendingSeekPosition;
    private long lastPersistAt;
    private boolean prepared;
    private boolean autoPlayOnPrepared;
    private boolean resumeAfterFocus;
    private boolean shuffle;
    private String repeatMode = "list";
    private String eqPreset = "flat";
    private int[] customEqLevels;
    private Runnable sleepAction;
    private final Runnable ticker = new Runnable() {
        @Override public void run() {
            publishState();
            handler.postDelayed(this, 500);
        }
    };
    private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) pause();
        }
    };

    public static synchronized void prepareQueue(String json, int index) {
        pendingQueueJson = json == null ? "[]" : json;
        pendingIndex = Math.max(0, index);
    }

    public static String currentStateJson() { return lastState; }

    @Override public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        audioManager = (AudioManager) getSystemService(AUDIO_SERVICE);
        mediaSession = new MediaSession(this, "RippleMobile");
        mediaSession.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        Intent activity = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        mediaSession.setSessionActivity(PendingIntent.getActivity(this, 50, activity, pendingFlags()));
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { play(); }
            @Override public void onPause() { pause(); }
            @Override public void onSkipToNext() { next(); }
            @Override public void onSkipToPrevious() { previous(); }
            @Override public void onSeekTo(long pos) { seek(pos); }
            @Override public void onStop() { stopPlayback(); }
        });
        mediaSession.setActive(true);
        IntentFilter noisy = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(noisyReceiver, noisy, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(noisyReceiver, noisy);
        eqPreset = getSharedPreferences("audio", MODE_PRIVATE).getString("eq", "flat");
        if ("custom".equals(eqPreset)) {
            try {
                JSONArray values = new JSONArray(getSharedPreferences("audio", MODE_PRIVATE).getString("customEq", "[]"));
                customEqLevels = new int[Math.max(1, values.length())];
                for (int index = 0; index < values.length(); index++) customEqLevels[index] = values.optInt(index, 0) * 100;
            } catch (Exception ignored) { }
        }
        handler.post(ticker);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? "" : intent.getAction();
        if (ACTION_LOAD.equals(action)) loadPendingQueue();
        else if (ACTION_TOGGLE.equals(action)) { if (isPlaying()) pause(); else play(); }
        else if (ACTION_NEXT.equals(action)) next();
        else if (ACTION_PREVIOUS.equals(action)) previous();
        else if (ACTION_SEEK.equals(action)) seek(intent.getLongExtra("position", 0));
        else if (ACTION_EQ.equals(action)) setEq(intent.getStringExtra("preset"));
        else if (ACTION_EQ_BANDS.equals(action)) setCustomEq(intent.getStringExtra("levels"));
        else if (ACTION_SLEEP.equals(action)) setSleepTimer(intent.getIntExtra("minutes", 0));
        else if (ACTION_SHUFFLE.equals(action)) { shuffle = intent.getBooleanExtra("enabled", false); publishState(); }
        else if (ACTION_REPEAT.equals(action)) { repeatMode = intent.getStringExtra("mode"); if (repeatMode == null) repeatMode = "list"; publishState(); }
        else if (ACTION_PLAY_NEXT.equals(action)) enqueueNext(intent.getStringExtra("track"));
        else if (ACTION_RESTORE.equals(action)) restoreSession();
        else if (ACTION_STOP.equals(action)) stopPlayback();
        return START_NOT_STICKY;
    }

    private void loadPendingQueue() {
        String json;
        int target;
        synchronized (PlaybackService.class) { json = pendingQueueJson; target = pendingIndex; }
        queue.clear();
        try {
            JSONArray rows = new JSONArray(json);
            for (int i = 0; i < rows.length() && i < 1000; i++) {
                JSONObject row = rows.optJSONObject(i);
                if (row == null || row.optString("uri").isEmpty()) continue;
                queue.add(new Track(row));
            }
        } catch (Exception ignored) { }
        if (queue.isEmpty()) { publishState(); return; }
        currentIndex = Math.min(target, queue.size() - 1);
        pendingSeekPosition = 0;
        persistSession(true);
        prepareCurrent(true);
    }

    private void restoreSession() {
        if (!queue.isEmpty()) { publishState(); return; }
        android.content.SharedPreferences saved = getSharedPreferences("playback_session", MODE_PRIVATE);
        String json = saved.getString("queue", "[]");
        try {
            JSONArray rows = new JSONArray(json);
            for (int index = 0; index < rows.length() && index < 300; index++) {
                JSONObject row = rows.optJSONObject(index);
                if (row != null && !row.optString("uri").isEmpty()) queue.add(new Track(row));
            }
        } catch (Exception ignored) { }
        if (queue.isEmpty()) { stopSelf(); return; }
        currentIndex = Math.max(0, Math.min(saved.getInt("index", 0), queue.size() - 1));
        pendingSeekPosition = Math.max(0, saved.getLong("position", 0));
        shuffle = saved.getBoolean("shuffle", false);
        repeatMode = saved.getString("repeatMode", "list");
        prepareCurrent(false);
    }

    private void prepareCurrent(boolean autoPlay) {
        releasePlayer();
        if (currentIndex < 0 || currentIndex >= queue.size()) return;
        prepared = false;
        player = new MediaPlayer();
        player.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);
        player.setAudioAttributes(new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
        player.setOnPreparedListener(this);
        player.setOnCompletionListener(this);
        player.setOnErrorListener(this);
        player.setOnInfoListener((mp, what, extra) -> { publishState(); return false; });
        try {
            player.setDataSource(this, Uri.parse(queue.get(currentIndex).uri));
            autoPlayOnPrepared = autoPlay;
            startForeground(NOTIFICATION_ID, buildNotification(true));
            updateSessionState(PlaybackState.STATE_BUFFERING);
            player.prepareAsync();
            persistSession(true);
            publishState();
        } catch (Exception error) {
            next();
        }
    }

    @Override public void onPrepared(MediaPlayer mp) {
        prepared = true;
        attachEqualizer();
        updateMetadata();
        if (pendingSeekPosition > 0) {
            try { mp.seekTo((int) Math.min(pendingSeekPosition, Math.max(0, mp.getDuration() - 1000))); } catch (Exception ignored) { }
            pendingSeekPosition = 0;
        }
        if (autoPlayOnPrepared) play();
        else { updateSessionState(PlaybackState.STATE_PAUSED); notifyPlayback(); publishState(); }
    }

    private boolean requestAudioFocus() {
        if (focusRequest == null) {
            focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                .setOnAudioFocusChangeListener(this::onAudioFocusChanged).build();
        }
        return audioManager.requestAudioFocus(focusRequest) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
    }

    private void onAudioFocusChanged(int change) {
        if (change == AudioManager.AUDIOFOCUS_LOSS) {
            resumeAfterFocus = false;
            pause();
        } else if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            resumeAfterFocus = isPlaying();
            pause();
        } else if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
            if (player != null) player.setVolume(.2f, .2f);
        } else if (change == AudioManager.AUDIOFOCUS_GAIN) {
            if (player != null) player.setVolume(1f, 1f);
            if (resumeAfterFocus) { resumeAfterFocus = false; play(); }
        }
    }

    private void play() {
        if (player != null && !prepared) { autoPlayOnPrepared = true; return; }
        if (player == null || !requestAudioFocus()) return;
        player.setVolume(1f, 1f);
        try { player.start(); } catch (Exception ignored) { return; }
        updateSessionState(PlaybackState.STATE_PLAYING);
        notifyPlayback();
        persistSession(true);
        publishState();
    }

    private void pause() {
        if (player != null && prepared && player.isPlaying()) player.pause();
        updateSessionState(PlaybackState.STATE_PAUSED);
        notifyPlayback();
        publishState();
    }

    private void next() {
        if (queue.isEmpty()) return;
        currentIndex = shuffle && queue.size() > 1 ? new java.util.Random().nextInt(queue.size()) : (currentIndex + 1) % queue.size();
        prepareCurrent(true);
    }

    private void enqueueNext(String json) {
        try {
            Track track = new Track(new JSONObject(json == null ? "{}" : json));
            if (track.uri.isEmpty()) return;
            queue.add(Math.min(queue.size(), Math.max(0, currentIndex + 1)), track);
            persistSession(true);
            publishState();
        } catch (Exception ignored) { }
    }

    private void previous() {
        if (player != null && prepared && player.getCurrentPosition() > 5000) { seek(0); return; }
        if (queue.isEmpty()) return;
        currentIndex = (currentIndex - 1 + queue.size()) % queue.size();
        prepareCurrent(true);
    }

    private void seek(long position) {
        if (player == null || !prepared) return;
        player.seekTo((int) Math.max(0, Math.min(position, player.getDuration())));
        persistSession(true);
        publishState();
    }

    @Override public void onCompletion(MediaPlayer mp) {
        if ("one".equals(repeatMode)) { seek(0); play(); return; }
        if ("sequential".equals(repeatMode) && currentIndex >= queue.size() - 1) { pause(); seek(0); return; }
        next();
    }

    @Override public boolean onError(MediaPlayer mp, int what, int extra) {
        handler.postDelayed(this::next, 250);
        return true;
    }

    private boolean isPlaying() {
        try { return player != null && prepared && player.isPlaying(); } catch (Exception ignored) { return false; }
    }

    private void updateSessionState(int state) {
        long position = player != null && prepared ? player.getCurrentPosition() : 0;
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE |
            PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO |
            PlaybackState.ACTION_STOP;
        mediaSession.setPlaybackState(new PlaybackState.Builder().setActions(actions)
            .setState(state, position, state == PlaybackState.STATE_PLAYING ? 1f : 0f).build());
    }

    private void updateMetadata() {
        Track track = currentTrack();
        if (track == null) return;
        MediaMetadata.Builder metadata = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, track.title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, track.artist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, track.album)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, player != null ? player.getDuration() : track.duration);
        Bitmap art = loadAlbumArt(track, 512);
        if (art != null) metadata.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, art);
        mediaSession.setMetadata(metadata.build());
    }

    private Notification buildNotification(boolean buffering) {
        Track track = currentTrack();
        boolean playing = isPlaying();
        PendingIntent previous = serviceIntent(ACTION_PREVIOUS, 61);
        PendingIntent toggle = serviceIntent(ACTION_TOGGLE, 62);
        PendingIntent next = serviceIntent(ACTION_NEXT, 63);
        PendingIntent content = PendingIntent.getActivity(this, 64,
            new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), pendingFlags());
        Notification.Builder builder = new Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_ripple)
            .setContentTitle(track == null ? "Ripple" : track.title)
            .setContentText(track == null ? "准备声音空间" : track.artist + " · " + track.album)
            .setContentIntent(content)
            .setDeleteIntent(serviceIntent(ACTION_STOP, 65))
            .setOngoing(playing || buffering)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setColor(0xff8ea8ff)
            .setOnlyAlertOnce(true)
            .addAction(new Notification.Action.Builder(R.drawable.ic_prev, "上一首", previous).build())
            .addAction(new Notification.Action.Builder(playing ? R.drawable.ic_pause : R.drawable.ic_play,
                playing ? "暂停" : "播放", toggle).build())
            .addAction(new Notification.Action.Builder(R.drawable.ic_next, "下一首", next).build())
            .setStyle(new Notification.MediaStyle().setMediaSession(mediaSession.getSessionToken())
                .setShowActionsInCompactView(0, 1, 2));
        if (track != null) {
            Bitmap art = loadAlbumArt(track, 384);
            if (art != null) builder.setLargeIcon(art);
        }
        return builder.build();
    }

    private void notifyPlayback() {
        if (currentTrack() == null) return;
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        manager.notify(NOTIFICATION_ID, buildNotification(false));
    }

    private PendingIntent serviceIntent(String action, int request) {
        return PendingIntent.getService(this, request, new Intent(this, PlaybackService.class).setAction(action), pendingFlags());
    }

    private int pendingFlags() { return PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE; }

    private void createNotificationChannel() {
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID, getString(R.string.notification_channel), NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("后台播放、锁屏信息和耳机控制");
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }

    private Bitmap loadAlbumArt(Track track, int max) {
        if (track == null) return null;
        String key = track.uri + "@" + max;
        Bitmap cached = artworkCache.get(key); if (cached != null && !cached.isRecycled()) return cached;
        Bitmap bitmap = null;
        if (track.albumId > 0) {
            try (InputStream input = getContentResolver().openInputStream(Uri.parse("content://media/external/audio/albumart/" + track.albumId))) {
                bitmap = BitmapFactory.decodeStream(input);
            } catch (Exception ignored) { }
        }
        if (bitmap == null) {
            MediaMetadataRetriever retriever = new MediaMetadataRetriever();
            try {
                retriever.setDataSource(this, Uri.parse(track.uri));
                byte[] embedded = retriever.getEmbeddedPicture();
                if (embedded != null) bitmap = BitmapFactory.decodeByteArray(embedded, 0, embedded.length);
            } catch (Exception ignored) { }
            finally { try { retriever.release(); } catch (Exception ignored) { } }
        }
        if (bitmap == null) return null;
        if (bitmap.getWidth() > max || bitmap.getHeight() > max) {
            float scale = Math.min((float) max / bitmap.getWidth(), (float) max / bitmap.getHeight());
            Bitmap resized = Bitmap.createScaledBitmap(bitmap, Math.max(1, Math.round(bitmap.getWidth() * scale)), Math.max(1, Math.round(bitmap.getHeight() * scale)), true);
            if (resized != bitmap) bitmap.recycle(); bitmap = resized;
        }
        artworkCache.put(key, bitmap); return bitmap;
    }

    private void attachEqualizer() {
        try {
            if (equalizer != null) equalizer.release();
            equalizer = new Equalizer(0, player.getAudioSessionId());
            equalizer.setEnabled(true);
            applyEqPreset();
        } catch (Exception ignored) { equalizer = null; }
    }

    private void setEq(String preset) {
        eqPreset = preset == null ? "flat" : preset;
        getSharedPreferences("audio", MODE_PRIVATE).edit().putString("eq", eqPreset).apply();
        applyEqPreset();
        publishState();
    }

    private void setCustomEq(String levels) {
        try {
            JSONArray values = new JSONArray(levels == null ? "[]" : levels);
            customEqLevels = new int[Math.max(1, values.length())];
            for (int index = 0; index < values.length(); index++) customEqLevels[index] = values.optInt(index, 0) * 100;
            eqPreset = "custom";
            getSharedPreferences("audio", MODE_PRIVATE).edit().putString("eq", eqPreset).putString("customEq", levels).apply();
            applyEqPreset(); publishState();
        } catch (Exception ignored) { }
    }

    private void applyEqPreset() {
        if (equalizer == null) return;
        short bands = equalizer.getNumberOfBands();
        short min = equalizer.getBandLevelRange()[0];
        short max = equalizer.getBandLevelRange()[1];
        for (short band = 0; band < bands; band++) {
            int hz = equalizer.getCenterFreq(band) / 1000;
            int level = 0;
            if ("custom".equals(eqPreset) && customEqLevels != null) level = customEqLevels[Math.min(customEqLevels.length - 1, Math.round((float) band * (customEqLevels.length - 1) / Math.max(1, bands - 1)))];
            else if ("bass".equals(eqPreset)) level = hz < 300 ? 700 : hz < 1000 ? 250 : -100;
            else if ("vocal".equals(eqPreset)) level = hz >= 400 && hz <= 4500 ? 500 : -120;
            else if ("detail".equals(eqPreset)) level = hz > 3500 ? 550 : hz < 180 ? -100 : 120;
            else if ("warm".equals(eqPreset)) level = hz < 500 ? 420 : hz > 5000 ? -180 : 120;
            else if ("pop".equals(eqPreset)) level = hz < 180 || hz > 5000 ? 360 : hz > 700 && hz < 2500 ? 220 : 0;
            else if ("rock".equals(eqPreset)) level = hz < 250 ? 520 : hz > 3000 ? 420 : -120;
            else if ("electronic".equals(eqPreset)) level = hz < 180 ? 650 : hz > 6000 ? 480 : -80;
            else if ("classical".equals(eqPreset)) level = hz < 150 ? 120 : hz > 2500 ? 260 : 60;
            else if ("jazz".equals(eqPreset)) level = hz < 300 ? 330 : hz > 1800 && hz < 7000 ? 280 : 80;
            else if ("night".equals(eqPreset)) level = hz < 220 ? -250 : hz < 3500 ? 220 : -180;
            equalizer.setBandLevel(band, (short) Math.max(min, Math.min(max, level)));
        }
    }

    private void setSleepTimer(int minutes) {
        if (sleepAction != null) handler.removeCallbacks(sleepAction);
        sleepAction = null;
        if (minutes > 0) {
            sleepAction = this::fadeOutAndPause;
            handler.postDelayed(sleepAction, minutes * 60_000L);
        }
        publishState();
    }

    private void fadeOutAndPause() {
        final int steps = 15;
        for (int step = 1; step <= steps; step++) {
            final int current = step;
            handler.postDelayed(() -> {
                if (player == null || !isPlaying()) return;
                float volume = Math.max(0f, 1f - (float) current / steps);
                player.setVolume(volume, volume);
                if (current == steps) { pause(); stopForeground(false); }
            }, step * 1000L);
        }
    }

    private void publishState() {
        Track track = currentTrack();
        JSONObject state = new JSONObject();
        try {
            state.put("ready", track != null && prepared);
            state.put("playing", isPlaying());
            state.put("index", currentIndex);
            state.put("count", queue.size());
            state.put("position", player != null && prepared ? player.getCurrentPosition() : 0);
            state.put("duration", player != null && prepared ? player.getDuration() : track == null ? 0 : track.duration);
            state.put("eq", eqPreset);
            state.put("shuffle", shuffle);
            state.put("repeatMode", repeatMode);
            if (track != null) state.put("track", track.json);
        } catch (Exception ignored) { }
        lastState = state.toString();
        Intent update = new Intent(ACTION_STATE).setPackage(getPackageName()).putExtra("state", lastState);
        sendBroadcast(update);
        persistSession(false);
    }

    private void persistSession(boolean force) {
        long now = System.currentTimeMillis();
        if (!force && now - lastPersistAt < 5000) return;
        lastPersistAt = now;
        if (queue.isEmpty()) return;
        JSONArray rows = new JSONArray();
        for (int index = 0; index < queue.size() && index < 300; index++) rows.put(queue.get(index).json);
        long position = player != null && prepared ? player.getCurrentPosition() : 0;
        getSharedPreferences("playback_session", MODE_PRIVATE).edit()
            .putString("queue", rows.toString()).putInt("index", currentIndex)
            .putLong("position", position).putBoolean("shuffle", shuffle)
            .putString("repeatMode", repeatMode).apply();
    }

    private Track currentTrack() {
        return currentIndex >= 0 && currentIndex < queue.size() ? queue.get(currentIndex) : null;
    }

    private void stopPlayback() {
        pause();
        releasePlayer();
        queue.clear();
        getSharedPreferences("playback_session", MODE_PRIVATE).edit().clear().apply();
        currentIndex = -1;
        mediaSession.setActive(false);
        stopForeground(true);
        publishState();
        stopSelf();
    }

    private void releasePlayer() {
        prepared = false;
        if (equalizer != null) { try { equalizer.release(); } catch (Exception ignored) { } equalizer = null; }
        if (player != null) { try { player.reset(); player.release(); } catch (Exception ignored) { } player = null; }
    }

    @Override public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        try { unregisterReceiver(noisyReceiver); } catch (Exception ignored) { }
        releasePlayer();
        if (mediaSession != null) { mediaSession.setActive(false); mediaSession.release(); }
        if (focusRequest != null) audioManager.abandonAudioFocusRequest(focusRequest);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    private static final class Track {
        final JSONObject json;
        final String uri, title, artist, album;
        final long duration, albumId;
        Track(JSONObject row) {
            json = row;
            uri = row.optString("uri");
            title = row.optString("title", "未知歌曲");
            artist = row.optString("artist", "未知歌手");
            album = row.optString("album", "本地音乐");
            duration = row.optLong("duration", 0);
            albumId = row.optLong("albumId", 0);
        }
    }
}

self.addEventListener('message', (event) => {
  const raw = typeof event.data?.raw === 'string' ? event.data.raw : '[]';
  const maxTracks = Math.max(1, Math.min(5000, Number(event.data?.maxTracks) || 5000));
  let tracks = [];
  let valid = false;
  try {
    const parsed = JSON.parse(raw);
    // Accept the legacy array and a future versioned envelope. Unknown newer
    // schemas trigger the existing backup recovery path rather than a reset.
    const list = Array.isArray(parsed) ? parsed : parsed?.version <= 2 && Array.isArray(parsed?.tracks) ? parsed.tracks : null;
    if (list) {
      valid = true;
      tracks = list
        .filter((track) => track?.id && track?.title && (track.url || track.source))
        .map((track) => track.path && String(track.coverUrl || '').startsWith('file:') && !track.coverCacheScope
          ? { ...track, coverCacheScope: 'offline' }
          : track)
        .slice(0, maxTracks);
    }
  } catch {
    tracks = [];
  }
  self.postMessage({ tracks, valid });
});

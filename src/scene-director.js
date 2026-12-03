(function (root) {
  'use strict';

  const node = typeof module === 'object' && module.exports;
  const lyrics = node ? require('./lyric-presentation') : root.LyricPresentation;
  const profiles = Object.freeze({
    quiet: Object.freeze({ residence: 42, steady: 5, contrast: .092, space: .56 }),
    follow: Object.freeze({ residence: 34, steady: 3.6, contrast: .072, space: .8 }),
    vivid: Object.freeze({ residence: 24, steady: 2.6, contrast: .056, space: 1 })
  });
  const profile = name => Object.hasOwn(profiles, name) ? profiles[name] : profiles.follow;
  const smooth = value => {
    const x = Math.max(0, Math.min(1, value));
    return x * x * (3 - 2 * x);
  };
  const wordEnd = line => line?.words?.at(-1)?.endTime;

  function readingMoment(lines, index, time, mediaEnd, pure = false, noLyrics = false) {
    const line = lines[index], next = lines[index + 1];
    let tail = line, previousIndex = index - 1;
    let endsKnown = !line || Number.isFinite(wordEnd(line)) && wordEnd(line) >= line.t;
    while (line && lines[previousIndex]?.t === line.t) {
      const peer = lines[previousIndex--];
      if (!Number.isFinite(wordEnd(peer)) || wordEnd(peer) < peer.t) endsKnown = false;
      else if (wordEnd(peer) > wordEnd(tail)) tail = peer;
    }
    const previous = lines[previousIndex];
    const section = pure && !lines.length ? 'instrumental'
      : endsKnown ? lyrics.lyricSection(tail, next, time, mediaEnd) : 'singing';
    const release = section === 'prelude' && next.t < 2.8 ? 0 : lyrics.lyricRestWeight(section, tail, next, time);
    // Land the reading composition before the next line, including camera damping.
    const space = release * (next ? smooth((next.t - time - .3) / 1.1) : 1);
    const lineAge = time - (line?.t ?? Infinity);
    const paragraph = section === 'singing' && line && previous
      && /[。！？.!?…][”’」』"']?\s*$/u.test(previous.text || '')
      && line.t - previous.t >= 5.5 && lineAge >= .8 && lineAge <= 1.45
      && (next?.t ?? mediaEnd) - time >= 1.8;
    const timeLeft = Number.isFinite(mediaEnd) ? mediaEnd - time : Infinity;
    return { section, space, safeCut: timeLeft >= 2 && Boolean(space >= .55 || paragraph || noLyrics && !lines.length) };
  }

  function create() {
    let key, lastTime, started, reference, candidate, since, lastChange, first;
    function reset() {
      key = undefined;
      lastTime = started = since = lastChange = 0;
      reference = null;
      candidate = '';
      first = true;
    }
    reset();

    function sample(input) {
      const { time, active, features, safeCut } = input;
      if (!active || !features?.playing || !Number.isFinite(time)) {
        if (key !== undefined) reset();
        return '';
      }
      const delta = time - lastTime;
      if (key !== input.key || delta < 0 || delta > 1.8) {
        reset();
        key = input.key;
        lastTime = started = lastChange = time;
        return '';
      }
      if (delta < .19) return '';
      lastTime = time;
      const energy = features.slowEnergy;
      if (features.silence > .58 || !Number.isFinite(energy) || energy < .032) {
        candidate = '';
        return '';
      }
      reference ??= energy;
      const selected = profile(input.response);
      if (time - started < 10) {
        reference += (energy - reference) * (1 - Math.exp(-delta / 4));
        return '';
      }
      const tuned = Number(input.contrast);
      const contrast = tuned >= .04 && tuned <= .14 ? tuned : selected.contrast;
      const stronger = energy - reference >= Math.max(contrast, reference * .26);
      const quieter = reference - energy >= Math.max(contrast, reference * .22);
      const next = stronger || first && energy >= .34 ? 'surge' : quieter || first && energy <= .075 ? 'quiet' : '';
      if (candidate !== next) {
        candidate = next;
        since = time;
      }
      const override = Number(input.residence);
      const residence = override >= 20 && override <= 45 ? override : selected.residence;
      if (!candidate || time - since < selected.steady || time - lastChange < residence || !safeCut) return '';
      first = false;
      reference = energy;
      lastChange = time;
      candidate = '';
      return next;
    }

    return { sample, reset };
  }

  const api = { profiles, profile, readingMoment, create };
  if (node) module.exports = api;
  else root.SceneDirector = api;
})(typeof window === 'object' ? window : globalThis);

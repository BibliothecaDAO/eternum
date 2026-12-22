# Sound Engineering Guide for Eternum

## Audio Hierarchy & Mixing Philosophy

### 1. Volume Hierarchy (Importance)

```
Priority 1: UI Feedback (immediate user actions)
Priority 2: Combat/Events (gameplay critical)
Priority 3: Buildings/Resources (gameplay actions)
Priority 4: Music (background emotional layer)
Priority 5: Environment (weather, effects)
Priority 6: Ambient (subtle atmosphere)
```

### 2. Recommended Category Volumes

```typescript
categoryVolumes: {
  [AudioCategory.UI]: 0.2,          // Kept present, but well below overwhelming
  [AudioCategory.COMBAT]: 0.1,      // Reserved for clearer, more isolated impact cues
  [AudioCategory.BUILDING]: 0.2,    // Construction remains audible without crowding the mix
  [AudioCategory.RESOURCE]: 0.25,   // Slightly above UI because gathering is a core gameplay loop
  [AudioCategory.MUSIC]: 0.08,      // Very low bed under active gameplay
  [AudioCategory.ENVIRONMENT]: 0.2, // Present enough for weather texture
  [AudioCategory.AMBIENT]: 0.15,    // Subtle atmosphere
}
```

### 3. Individual Sound Volume Guidelines

**Individual volumes should be normalized to similar loudness:**

- **UI Sounds**: 0.5-0.6 (frequent feedback)
  - Clicks/hovers: 0.4-0.5 (very frequent)
  - Actions: 0.5-0.6 (frequent)
  - Events: 0.6-0.7 (occasional)

- **Building Sounds**: 0.5-0.6 (can be frequent)

- **Resource Sounds**: 0.5-0.6 (very frequent)

- **Combat Sounds**: 0.6-0.8 (important, occasional)

- **Music**: 1.0 (controlled by category volume)

- **Ambient**: 0.4-0.6 (very subtle, controlled by AmbienceManager); Frontier's beds take the volume that plays each at
  its planned level

### 4. Audio Ducking System

Implement ducking to automatically lower background layers when foreground sounds play:

```typescript
interface DuckingConfig {
  category: AudioCategory;
  duckCategories: AudioCategory[]; // Which categories to duck
  duckAmount: number; // 0-1, how much to reduce volume
  fadeTime: number; // seconds to fade down/up
}

const DUCKING_RULES: DuckingConfig[] = [
  {
    category: AudioCategory.UI,
    duckCategories: [AudioCategory.MUSIC, AudioCategory.AMBIENT],
    duckAmount: 0.7, // Reduce to 70% of current volume
    fadeTime: 0.1,
  },
  {
    category: AudioCategory.COMBAT,
    duckCategories: [AudioCategory.MUSIC, AudioCategory.AMBIENT, AudioCategory.ENVIRONMENT],
    duckAmount: 0.5, // Reduce to 50%
    fadeTime: 0.2,
  },
];
```

### 5. Spatial Audio Improvements

For spatial sounds (buildings, resources, combat):

- **Distance attenuation**: Max distance should vary by importance
  - UI: No spatial (always full volume)
  - Combat: 50 units
  - Building: 40 units
  - Resource: 35 units
  - Ambient: No spatial (global atmosphere)

### 6. Anti-Spam System

Prevent audio fatigue from repetitive actions:

```typescript
interface AntiSpamConfig {
  category: AudioCategory;
  maxConcurrent: number; // Max simultaneous sounds
  minInterval: number; // Min ms between same sound
  volumeReduction: number; // Reduce volume for rapid repeats
}

const ANTI_SPAM_RULES: AntiSpamConfig[] = [
  {
    category: AudioCategory.RESOURCE,
    maxConcurrent: 3,
    minInterval: 100,
    volumeReduction: 0.8, // Each rapid repeat plays at 80% of previous
  },
  {
    category: AudioCategory.BUILDING,
    maxConcurrent: 2,
    minInterval: 200,
    volumeReduction: 0.9,
  },
];
```

### 7. Dynamic Range Compression

Apply gentle compression to prevent jarring peaks:

- **Threshold**: -12dB
- **Ratio**: 3:1
- **Attack**: 5ms
- **Release**: 50ms

This keeps the mix cohesive without squashing dynamics.

### 8. Ambient Sound Design

**Frontier** plays beds: the area's (the Realm board's by the level of the realm in view, the Deep's own in the day's
last hour), rain under rain and storms, and a storm layer over it in a storm, at most three at once.
`src/ui/features/frontier/ambience/frontier-ambience-rule.ts` names them and moves their levels: a change of place
crossfades over 3 s, as the music does, and rain and storm follow the weather's strength down as well as up. Each bed
loops on a buffer source of its own (`AudioManager.loopBed`), decoded only while it plays and outside the effects'
playback policy, so a bed's file is cut to an exact loop that Chrome's `decodeAudioData` returns sample for sample.

The **Ambient** slider sets `AMBIENT` and `ENVIRONMENT`; **Effects** sets every other category but music.

**Blitz and Eternum** keep `AmbienceManager` (`src/three/managers/ambience-manager.ts`); the HUD scene runs one or the
other by the game's mode. Its key principles:

- ✅ Random intervals prevent mechanical loops
- ✅ Low volume (0.125-0.3 base)
- ✅ Long intervals (25-225 seconds)
- ✅ Multiple variations for each sound type

**Improvements:**

- Add more variations per sound type (currently 1-3, aim for 4-6)
- Consider time-of-day intensity curves (birds louder at dawn, quieter at noon)
- Add seasonal variations

### 9. Music System

Current preferred music volume is very low, with category volume set around `0.08`.

**Recommendations:**

- Keep category near 0.08 unless a calmer scene specifically needs a fuller music bed
- Implement dynamic music intensity based on gameplay state
- Duck music during important events
- Crossfade between tracks (500ms-1000ms)

#### Playlists and streaming

- `MusicRouter` (`src/audio/providers/music-router.tsx`) plays one playlist: the app's outside a match, Blitz's or
  Eternum's inside one. The lists live in `src/audio/config/playlists.ts`, with Frontier's pools beside them, and every
  registered music track belongs to at least one (`playlists.test.ts`). Another playlist wanted plays at once over 3 s,
  from its start. Both it and Frontier's music stream through one hook (`use-music-stream.ts`).
- Music streams through a media element (`AudioManager.streamMusic`) and is never decoded whole; `AudioManager.play`
  refuses a music track.
- Every music file follows one encoding: MP3, 44.1 kHz, stereo, 160 kbps, -16 LUFS. `pnpm --dir apps/game music:encode`
  applies it and keeps files that already meet it; `playlists.test.ts` fails a music entry that is not an MP3.
- Frontier's music is decided in one place, `decideFrontierMusic`
  (`src/ui/features/frontier/music/frontier-music-rule.ts`), for every event that can start, stop or keep a track: a
  moment of play, a track's crossfade or failure, a deadline passing, playback becoming possible. The pool for an area
  and an hour: the Realm board and the Surface share one, the Veil and the Hollow one, the Deep its own; in the day's
  first hour the first-hour pool replaces all but the Deep's, and in its last hour the last-hour pool replaces every
  area's, the Deep's adding its own last-hour tracks, No Time and Signal, after Last Light. A pool left resumes at its
  track and second; an hour pool only within its own day, so each day's last hour opens with Sunrise I'll Never See. A
  song that no longer belongs where the player is plays on until its crossfade (the next track then comes from where the
  player is), an immediate switch (between the Realm board and the map to another pool, a first-hour song entering the
  Deep, one of the Deep's own last-hour tracks leaving it or the season ending on it), or 8 s out of place. From a day's
  turn (its number changing, or a live day's end) until dawn, or 8 s for a viewer with no day's end, the song playing
  carries on, and a song ending is followed from the outgoing day's last hour, never the Deep's own tracks; a summary
  opened later carries it too, its successors from where the player is, never those tracks.
  `frontier-pool-music.test.tsx` holds it to a model of the rule over seeded walks. Each track crossfades into the next
  over its last 3 s.
- Stingers (`AudioManager.playStinger`) dip the music by half for their length.
- The audio context is suspended and music paused while the page is hidden or muted, and resumed when it shows again.
  The page keeps the browser's default audio mode, so the iPhone's silent switch mutes the game and a player's own music
  in another app keeps playing.
- Every refusal or error notice in the feed plays `ui.tx_fail` (`notify.ts`), whether the game or the client refused.

### 10. Implementation Priority

**Phase 1** (Quick wins):

1. Rebalance category volumes (5 min)
2. Normalize individual sound volumes (30 min)
3. Reduce music volume (1 min)

**Phase 2** (Medium effort):

1. Implement basic ducking for UI sounds (2 hours)
2. Add anti-spam for resource collection (1 hour)
3. Adjust spatial audio distances (30 min)

**Phase 3** (Advanced):

1. Full ducking system for all categories (4 hours)
2. Dynamic range compression (6 hours)
3. Advanced anti-spam with volume reduction (3 hours)

## Testing Checklist

After implementing changes, test these scenarios:

- [ ] Rapid clicking doesn't create wall of noise
- [ ] Resource collection at multiple locations sounds clear
- [ ] Music doesn't overpower gameplay sounds
- [ ] Combat sounds are clearly audible during battles
- [ ] Ambient sounds are noticeable but not distracting
- [ ] UI feedback is immediate and clear
- [ ] Multiple buildings constructing simultaneously sounds balanced
- [ ] Day/night transitions feel smooth and natural

## Measurement Tools

Add these debug metrics to AudioManager:

```typescript
getAudioMetrics(): {
  peakLevel: number;        // Current peak in dB
  rmsLevel: number;         // RMS loudness
  activeByCategory: Map<AudioCategory, number>;
  duckingActive: boolean;
  clipping: boolean;        // Warn if clipping occurs
}
```

---

**Note**: The current system has a solid foundation. These improvements will make the audio feel more polished and
professional without requiring a complete rewrite.

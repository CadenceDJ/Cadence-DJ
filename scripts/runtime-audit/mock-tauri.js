// scripts/runtime-audit/mock-tauri.js
// Mocked Tauri IPC shim for the runtime-audit harness.
//
// Injected via Playwright addInitScript() BEFORE app boot. Provides
// deterministic fixtures for the IPC commands Cadence calls during
// initial render (App preload + AppShell + per-panel renders) so the
// Vite dev UI can be screenshotted without a real rekordbox/Serato
// library on disk. Unmocked IPCs return null with a console.warn,
// never throw — the harness should never crash the app.
//
// Read by scripts/runtime-audit/run.mjs as a string and addInitScripted.
//
// Safety: this file never accesses real files, never spawns a process,
// never writes to disk. All "paths" in fixtures are illustrative
// /Users/dj/... strings that the mocked invoke handler never touches.

(() => {
  // Onboarding-vs-shell routing for the harness:
  //
  //   App.tsx:169 reads `cadence_force_onboarding` from localStorage to
  //   override its DEV-mode "skip onboarding" shortcut:
  //     const devSkip = DEV && !localStorage.getItem("cadence_force_onboarding");
  //     const alreadyOnboarded = _hasBooted || !!localStorage.getItem("cadence_onboarded") || devSkip;
  //
  //   So the harness's onboarding pass MUST set
  //   `cadence_force_onboarding = "1"` to flip devSkip off, AND must NOT
  //   set `cadence_onboarded`. The shell pass does the inverse: leaves
  //   `cadence_force_onboarding` unset and seeds `cadence_onboarded` so
  //   the app routes straight to AppShell after splash.
  //
  //   The driver decides which pass we're in by setting the
  //   `cadence_force_onboarding` localStorage key BEFORE this shim runs
  //   (via an earlier addInitScript). The shim reads the same key the
  //   app reads — single source of truth, no window-flag drift.
  const FORCE_ONBOARDING = (() => {
    try { return localStorage.getItem("cadence_force_onboarding") === "1"; }
    catch { return false; }
  })();

  if (!FORCE_ONBOARDING) {
    try {
      if (!localStorage.getItem("cadence_prefs")) {
        // Seed theme: "auto" so App.tsx's strict `prefs.theme === "auto"`
        // check resolves via matchMedia(prefers-color-scheme), which honors
        // Playwright's per-context colorScheme. Without this, prefs.theme is
        // undefined and the auto-resolve branch is skipped, leaving
        // data-theme unset and both light and dark passes rendering the
        // default-dark CSS.
        localStorage.setItem(
          "cadence_prefs",
          JSON.stringify({ theme: "auto", density: "default", displaySize: "default", keyFormat: "camelot" })
        );
      }
      localStorage.setItem("cadence_onboarded", "1");
      localStorage.setItem("cadence_cmdk_hint_shown", "1");
    } catch { /* localStorage may be unavailable in some contexts */ }
  }

  // ── Deterministic fixture seeds ──────────────────────────────────

  const seedTracks = (n, source) =>
    Array.from({ length: n }, (_, i) => ({
      id: `${source}-${i}`,
      file_path: `/Users/dj/Music/${source}/track-${i}.mp3`,
      title: `Track ${i}`,
      artist: i % 2 === 0 ? "Kaito North" : "Circuit Choir",
      genre: ["House", "Garage", "Breaks"][i % 3],
      bpm: 118 + (i % 17),
      key: ["10A", "4B", "5A", "11B"][i % 4],
      duration_sec: 300 + (i % 200),
      rating: 5,
      date_added: new Date(2026, 0, 1 + i).toISOString(),
      source,
    }));

  const allTracks = [...seedTracks(60, "rekordbox"), ...seedTracks(40, "serato")];

  // HealthTrack shape (per src-tauri/src/lib.rs:1224-1240 with serde renames):
  // { title, artist, genre, bpm, key, bitrate, filePath, source, missingFields,
  //   playCount?, dateAdded?, cleanedTitle? }
  const seedHealthTracks = (n, source, missingFields = []) =>
    Array.from({ length: n }, (_, i) => ({
      title: `Track ${i}`,
      artist: i % 2 === 0 ? "Kaito North" : "Circuit Choir",
      genre: ["House", "Garage", "Breaks"][i % 3],
      bpm: String(118 + (i % 17)),
      key: ["10A", "4B", "5A", "11B"][i % 4],
      bitrate: [320, 256, 192, null][i % 4],
      filePath: `/Users/dj/Music/${source}/track-${i}.mp3`,
      source,
      missingFields,
      playCount: i,
      dateAdded: new Date(2026, 0, 1 + i).toISOString(),
      cleanedTitle: null,
    }));

  const detectedLibraries = [
    { type: "rekordbox", path: "/Users/dj/Music/rekordbox", trackCount: 60, available: true },
    { type: "serato", path: "/Users/dj/Music/_Serato_", trackCount: 40, available: true },
  ];

  // PlaylistResultRaw (from list_library_playlists) requires `playlists`
  // (PlaylistDTO[]) and `memberships` (Record<string, string[]>). The
  // memberships map is { playlistId -> [filePath, ...] }; AppShell uses
  // `memberships[playlist.id]` directly so missing keys must crash-soft.
  const playlists = {
    playlists: [
      { id: "pl-rb-1", name: "Peak Hour Prep", source: "rekordbox", parent_id: null, kind: "smart" },
      { id: "pl-sr-1", name: "Late Night",     source: "serato",    parent_id: null, kind: "playlist" },
    ],
    memberships: {
      "pl-rb-1": ["/Users/dj/Music/rekordbox/track-0.mp3", "/Users/dj/Music/rekordbox/track-1.mp3"],
      "pl-sr-1": ["/Users/dj/Music/serato/track-0.mp3"],
    },
  };

  const backups = [
    {
      id: "rb-2026-04-25-04",
      source: "rekordbox",
      path: "/Users/dj/Music/Cadence/Backups/rb-2026-04-25-04",
      date: "2026-04-25T04:00:00Z",
      size_bytes: 12_345_678,
      kind: "rekordbox",
    },
    {
      id: "sr-2026-04-25-04",
      source: "serato",
      path: "/Users/dj/Music/Cadence/Backups/sr-2026-04-25-04",
      date: "2026-04-25T04:00:00Z",
      size_bytes: 4_567_890,
      kind: "serato",
    },
  ];

  // ── IPC fixtures ────────────────────────────────────────────────

  const fixtures = {
    // App preload
    detect_libraries: () => detectedLibraries,
    list_library_tracks: () => allTracks,
    list_library_playlists: () => playlists,
    get_top_tracks: () => allTracks.slice(0, 10),
    show_window_gentle: () => null,

    // AppShell glue — list_playlists returns the PlaylistTree
    // ({ rekordbox: PlaylistNode[], serato: PlaylistNode[] }) per
    // src/types/playlist.ts; consumers read .rekordbox.length /
    // .serato.length, so missing keys crash the sidebar render.
    list_playlists: () => ({ rekordbox: [], serato: [] }),
    set_active_library_filter: () => null,
    start_window_drag: () => null,
    toggle_maximize: () => null,
    open_url_fallback: () => null,

    // Health
    analyze_libraries: () => ({
      duplicates: 3,
      quality: 12,
      missingTags: 8,
      missingFiles: 4,
      orphans: 0,
      metadata: 2,
    }),
    get_health_summary: () => ({
      score: 86,
      missing_files: 4,
      duplicates: 3,
      low_quality: 12,
      missing_tags: 8,
      sync_conflicts: 2,
      stale_tracks: 0,
    }),

    // Health drilldowns — each returns Vec<HealthTrack> per src-tauri/src/lib.rs.
    // Shapes match the per-category render contract in HealthPanel/HealthDrillComponents.
    get_low_quality_tracks: () => seedHealthTracks(4, "rekordbox"),
    get_missing_tags_tracks: () => seedHealthTracks(3, "rekordbox", ["genre", "key"]),
    get_stale_tracks: () => seedHealthTracks(2, "serato"),
    get_metadata_issues: () => seedHealthTracks(2, "rekordbox", ["bpm"]),
    get_missing_files_with_groups: () => ({
      tracks: seedHealthTracks(2, "rekordbox"),
      folder_groups: [
        { old_prefix: "/Users/dj/Music/old-archive", track_count: 2 },
      ],
    }),
    // DuplicateResult — see src/lib/duplicates.ts
    detect_duplicates: () => ({
      clusters: [
        {
          id: "dup-1",
          match_type: "content",
          tracks: Array.from({ length: 2 }, (_, i) => ({
            title: "Padam Padam",
            artist: "Kylie Minogue",
            bpm: "124",
            key: "6B",
            duration: "3:24",
            genre: "Pop",
            bitrate: i === 0 ? 320 : 256,
            file_path: `/Users/dj/Music/${i === 0 ? "rekordbox" : "serato"}/padam-${i}.mp3`,
            sources: i === 0 ? ["rb"] : ["sr"],
            sampleRate: 44100,
            dateAdded: "2026-01-01T00:00:00Z",
            fileSize: 10_000_000 + i,
            pathDepth: 4,
          })),
          recommendedKeepIdx: 0,
        },
      ],
      totalScanned: 100,
    }),
    get_last_relocate_batch: () => ({ entries: [], timestamp: null }),

    // Backups
    list_backups: () => backups,

    // Organize
    consolidation_preview: ({ source } = {}) => ({
      total: source === "rekordbox" ? 18 : 12,
      flagged_count: 2,
      conflict_count: 1,
      already_organized: source === "rekordbox" ? 14 : 9,
      missing: 0,
      dest_root: "/Users/dj/Music/Cadence/library",
      source: source ?? "rekordbox",
    }),
    consolidation_preview_page: ({ source, offset = 0, limit = 50 } = {}) => ({
      rows: seedTracks(Math.min(limit, source === "rekordbox" ? 18 : 12), source ?? "rekordbox").map(
        (t, i) => ({
          track_id: offset + i,
          title: t.title,
          artist: t.artist,
          current_path: t.file_path,
          dest_path: `/Users/dj/Music/Cadence/library/${t.artist}/${t.title}.mp3`,
          artist_folder: t.artist,
          flagged_no_artist: false,
          filename: `${t.title}.mp3`,
          current_location: source ?? "rekordbox",
          has_conflict: i === 0,
          source: source ?? "rekordbox",
        })
      ),
      total: source === "rekordbox" ? 18 : 12,
      offset,
    }),

    // Sync
    cross_library_sync_preview: () => ({
      to_rb: seedTracks(3, "serato"),
      to_sr: seedTracks(5, "rekordbox"),
      playlists: [],
      conflicts: [],
    }),

    // Tray
    focus_main_window: () => null,
    show_tray_panel: () => null,

    // Auth / entitlements
    close_browser_auth_tab: () => null,
    set_entitlement_token: () => null,
    get_entitlement_state: () => ({ plan: "free", verified: false }),
    get_verified_plan: () => "free",
    get_device_fingerprint: () => "mock-device",
    get_device_name: () => "Mock Mac",

    // Settings — get_library_paths returns Record<String, String>; consumer
    // reads paths[pathKey] and paths[`${pathKey}_default`] (SettingsPanel.tsx:79-80).
    get_library_paths: () => ({
      rekordbox: "/Users/dj/Library/Pioneer/rekordbox",
      serato: "/Users/dj/Music/_Serato_",
      rekordbox_default: "/Users/dj/Library/Pioneer/rekordbox",
      serato_default: "/Users/dj/Music/_Serato_",
    }),
    set_quality_threshold: () => null,
    set_library_paths: () => null,
    clear_cache: () => null,
    get_cache_size: () => ({ bytes: 0, formatted: "0 B" }),

    // Stores — beatport_status returns { connected: boolean }
    // (src-tauri/src/core/beatport.rs:271). Default to disconnected for harness.
    beatport_status: () => ({ connected: false }),

    // App version
    get_app_version: () => ({ version: "0.9.6", build_sha: "mock-runtime" }),

    // Discovered via runtime — render crashes if these return null because
    // downstream code reads typed properties off the result without guards.
    get_playlist_counts: () => ({ rekordbox: 1, serato: 1 }),
    list_cadence_playlists: () => [],
    get_all_track_notes: () => ({}),
    get_last_analysis: () => null, // null is OK here — App.tsx guards this
    check_sqlcipher_status: () => ({ available: true, error: null }),
    poll_auth_callback: () => null, // null is OK — auth poll just keeps polling

    // Tauri v2 event-plugin surface. The SDK's listen() flow is:
    //   1. handlerId = transformCallback(handler)  // registers in callbacks Map
    //   2. invoke("plugin:event|listen", { event, target, handler: handlerId })
    //   3. (later) await unlisten()  → _unlisten(event, eventId) →
    //      window.__TAURI_EVENT_PLUGIN_INTERNALS__.unregisterListener(event, eventId)
    //      then invoke("plugin:event|unlisten", { event, eventId })
    // Returning args.handler as the eventId keeps the eventId stable
    // through to the unlisten path, mirroring the contract in
    // node_modules/@tauri-apps/api/mocks.js.
    "plugin:event|listen": (args = {}) =>
      typeof args.handler === "number" ? args.handler : 0,
    "plugin:event|unlisten": (args = {}) => {
      if (typeof args.eventId === "number") {
        try { window.__TAURI_INTERNALS__.unregisterCallback?.(args.eventId); } catch {}
      }
      return null;
    },
    "plugin:event|emit": () => null,
    "plugin:event|emit_to": () => null,
  };

  // Fall-through stub: warn but never throw, return null so any panel
  // that doesn't strictly need the call can render an empty/loading state.
  const handler = async (cmd, args) => {
    if (Object.prototype.hasOwnProperty.call(fixtures, cmd)) {
      try {
        return fixtures[cmd](args ?? {});
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error("[mock-tauri] fixture threw", cmd, e);
        throw e;
      }
    }
    // eslint-disable-next-line no-console
    console.warn("[mock-tauri] unhandled IPC", cmd, args ?? null);
    return null;
  };

  // ── Tauri v2 callback registry ──────────────────────────────────
  // Mirrors node_modules/@tauri-apps/api/mocks.js. The SDK registers a
  // handler via transformCallback(), then later tears it down via
  // __TAURI_EVENT_PLUGIN_INTERNALS__.unregisterListener(event, id) +
  // invoke("plugin:event|unlisten", { event, eventId }). Keeping the
  // surface complete is the only way AppShell's listen useEffects can
  // mount and unmount cleanly inside this harness.
  const callbacks = new Map();
  let nextCallbackId = 1;

  function registerCallback(handler) {
    const id = nextCallbackId++;
    callbacks.set(id, (data) => {
      try { return handler && handler(data); } catch (e) {
        // eslint-disable-next-line no-console
        console.error("[mock-tauri] callback threw", id, e);
      }
    });
    return id;
  }
  function unregisterCallback(id) {
    callbacks.delete(id);
  }
  function runCallback(id, data) {
    const cb = callbacks.get(id);
    if (cb) cb(data);
  }

  window.__TAURI_INTERNALS__ = {
    invoke: handler,
    transformCallback: registerCallback,
    unregisterCallback,
    runCallback,
    callbacks,
    metadata: {
      currentWindow: { label: "main" },
      currentWebview: { windowLabel: "main", label: "main" },
      plugins: [],
    },
  };

  // The event plugin keeps its own internals object — the SDK's
  // _unlisten() reads .unregisterListener directly off this global,
  // so the mere presence of the function is what unblocks teardown.
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: (_event, id) => unregisterCallback(id),
  };

  // Legacy `window.__TAURI__` shape kept for any code that still reads
  // it directly (the modern SDK uses __TAURI_INTERNALS__ via imports).
  window.__TAURI__ = {
    invoke: handler,
    event: {
      listen: () => Promise.resolve(() => {}),
      emit: () => Promise.resolve(),
      once: () => Promise.resolve(() => {}),
    },
    fs: {},
    path: {},
    window: {
      getCurrent: () => ({ label: "main", listen: () => Promise.resolve(() => {}) }),
    },
  };
})();

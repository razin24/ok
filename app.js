// =========================================================================
// ORBIT INTELLIGENCE CRM — COMPLETE PRODUCTION APPLICATION (app.js)
// Single Supabase Instance | OSRM Road-Snapping | All 11 Modules Active
// =========================================================================

const SUPABASE_URL = "https://kmpmwsqljcnbuuttuide.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_0-6LGSWXEdOckKggatevKg_nBrBsEs3";

// 1. SINGLETON SUPABASE CLIENT (PREVENTS MULTIPLE GOTRUECLIENT WARNINGS)
if (!window.orbitDB && window.supabase) {
  window.orbitDB = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,
      storage: window.sessionStorage
    }
  });
}
const db = window.orbitDB;

// Centralized Application State
const state = {
  user: null,
  records: [],
  controls: [],
  geofences: [],
  alerts: [],
  settings: null,
  activeDeviceId: null,
  activeTab: "overview",
  historyPage: 1,
  historyPageSize: 25,
  playbackPoints: [],
  playbackIndex: 0,
  playbackPlaying: false,
  playbackSpeed: 1,
  selectedGeoCoords: [22.70601, 90.37114] // Default: Barishal
};

// Map, Chart & Timer References
const refs = {
  overviewPulseChart: null,
  liveMap: null,
  fullMap: null,
  routeMap: null,
  geoMap: null,
  liveMarker: null,
  fullMarker: null,
  liveRouteLine: null,
  fullRouteLine: null,
  routeLayer: null,
  movingMarker: null,
  geoMarker: null,
  geoCircle: null,
  biTrendChart: null,
  biTrendChart: null,
  biMovementChart: null,
  biHourlyChart: null,
  realtimeChannel: null,
  syncInterval: null,
  playbackInterval: null,
  idleTimeout: null
};

// =========================================================================
// 2. STARTUP & EVENT LISTENER BINDING
// =========================================================================
document.addEventListener("DOMContentLoaded", async () => {
  startBDClock();
  bindStaticEventListeners();
  setupIdleAutoLock();

  if (!db) {
    showToast("Supabase library failed to load.", true);
    return;
  }

  try {
    const { data, error } = await db.auth.getSession();
    if (error) throw error;
    if (data && data.session) {
      await unlockDashboard(data.session.user);
    }
  } catch (err) {
    console.error("[ORBIT Auth] Session check error:", err.message);
  }
});

function bindStaticEventListeners() {
  document.getElementById("btn-copy-coords")?.addEventListener("click", () => {
    const latest = getActiveDeviceRecords()[0];
    if (!latest) return;
    const text = `${Number(latest.latitude).toFixed(5)}, ${Number(latest.longitude).toFixed(5)}`;
    navigator.clipboard?.writeText(text);
    showToast(`Copied coordinates: ${text}`);
  });
  document.getElementById("login-form")?.addEventListener("submit", handleAdminLogin);

  const menuBtn = document.getElementById("mobile-menu-btn");
  const sidebar = document.getElementById("app-sidebar");
  if (menuBtn && sidebar) {
    menuBtn.addEventListener("click", () => sidebar.classList.toggle("drawer-open"));
  }

  document.querySelectorAll(".nav-btn[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchTab(btn.dataset.tab);
      if (sidebar) sidebar.classList.remove("drawer-open");
    });
  });

  document.getElementById("device-selector")?.addEventListener("change", onDeviceSelected);

  document.getElementById("topbar-refresh-btn")?.addEventListener("click", async () => {
    await fetchAllData();
    showToast("Telemetry refreshed");
  });

  document.getElementById("topbar-bell-btn")?.addEventListener("click", () => switchTab("notifications"));

  const globalSearch = document.getElementById("topbar-search-input");
  if (globalSearch) {
    globalSearch.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleGlobalSearch(globalSearch.value.trim());
      }
    });
  }

  // Live Map & Overview Action Buttons
  document.getElementById("btn-go-live")?.addEventListener("click", goLive);
  document.getElementById("btn-center-map")?.addEventListener("click", goLive);
  document.getElementById("btn-fullmap-golive")?.addEventListener("click", goLive);
  document.getElementById("btn-fullmap-fullscreen")?.addEventListener("click", () => {
    toggleMapFullscreen("tab-livemap", refs.fullMap);
  });

  // Remote Device Controls
  document.getElementById("ctrl-tracking-enabled")?.addEventListener("change", sendRemoteControlUpdate);
  document.getElementById("ctrl-tracking-mode")?.addEventListener("change", sendRemoteControlUpdate);
  document.getElementById("ctrl-ping-btn")?.addEventListener("click", triggerForcePing);
  document.getElementById("delete-device-btn")?.addEventListener("click", deleteSelectedDevice);

  // Movement Route Playback Controls
  document.getElementById("route-range-select")?.addEventListener("change", renderMovementRoute);
  document.getElementById("route-play-btn")?.addEventListener("click", toggleRoutePlayback);
  document.getElementById("route-replay-btn")?.addEventListener("click", replayRoutePlayback);
  document.getElementById("route-fullscreen-btn")?.addEventListener("click", () => {
    toggleMapFullscreen("route-panel-card", refs.routeMap);
  });

  document.getElementById("route-speed-select")?.addEventListener("change", (e) => {
    state.playbackSpeed = Number(e.target.value) || 1;
    if (state.playbackPlaying) {
      stopPlaybackTimer();
      startPlaybackTimer();
    }
  });

  document.getElementById("route-slider")?.addEventListener("input", (e) => {
    stopPlaybackTimer();
    state.playbackIndex = Number(e.target.value) || 0;
    updatePlaybackMarker();
  });

  // Location History Filters & Pagination
  document.getElementById("hist-search-input")?.addEventListener("input", () => {
    state.historyPage = 1;
    renderLocationHistory();
  });

  document.getElementById("hist-movement-filter")?.addEventListener("change", () => {
    state.historyPage = 1;
    renderLocationHistory();
  });

  document.getElementById("hist-prev-btn")?.addEventListener("click", () => {
    if (state.historyPage > 1) {
      state.historyPage--;
      renderLocationHistory();
    }
  });

  document.getElementById("hist-next-btn")?.addEventListener("click", () => {
    state.historyPage++;
    renderLocationHistory();
  });

  document.getElementById("hist-export-btn")?.addEventListener("click", exportHistoryCSV);

  // Geofence Manager Controls
  document.getElementById("geo-search-btn")?.addEventListener("click", searchGeofenceLocation);
  document.getElementById("geo-save-btn")?.addEventListener("click", saveGeofenceZone);

  const geoRadiusSel = document.getElementById("geo-radius");
  if (geoRadiusSel) {
    geoRadiusSel.addEventListener("change", () => {
      if (refs.geoCircle) refs.geoCircle.setRadius(Number(geoRadiusSel.value) || 200);
    });
  }

  // Reports & Analytics Export
  document.getElementById("bi-export-csv-btn")?.addEventListener("click", exportHistoryCSV);
  document.getElementById("bi-print-btn")?.addEventListener("click", () => window.print());
  document.getElementById("bi-range-select")?.addEventListener("change", renderReportsBI);

  // Notifications Actions
  document.getElementById("notif-mark-read-btn")?.addEventListener("click", markAllNotificationsRead);

  // Settings & Profile Forms
  document.getElementById("settings-form")?.addEventListener("submit", saveSystemSettings);
  document.getElementById("profile-form")?.addEventListener("submit", updateAdminProfile);
  document.getElementById("logout-btn")?.addEventListener("click", logoutAdmin);

  window.addEventListener("resize", invalidateAllMaps);
}

// =========================================================================
// 3. AUTHENTICATION & SESSION MANAGEMENT
// =========================================================================
async function handleAdminLogin(e) {
  e.preventDefault();
  const email = document.getElementById("admin-email")?.value.trim() || "";
  const password = document.getElementById("admin-password")?.value || "";
  const errEl = document.getElementById("login-error");
  const btn = document.getElementById("login-btn");

  if (errEl) errEl.classList.add("hidden");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Authenticating...";
  }

  try {
    const { data, error } = await db.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await unlockDashboard(data.user);
  } catch (err) {
    if (errEl) {
      errEl.textContent = err.message || "Authentication failed.";
      errEl.classList.remove("hidden");
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Authenticate & Enter CRM";
    }
  }
}

async function unlockDashboard(user) {
  state.user = user;
  document.getElementById("login-screen")?.classList.add("hidden");
  document.getElementById("dashboard-app")?.classList.remove("hidden");

  setText("admin-email-display", user?.email || "Admin");
  setText("profile-email-display", user?.email || "Admin");

  initMaps();
  await fetchAllData();
  setupRealtimeSubscription();
  startSyncPolling();
}

async function logoutAdmin() {
  if (refs.syncInterval) clearInterval(refs.syncInterval);
  if (refs.realtimeChannel && db) await db.removeChannel(refs.realtimeChannel);
  if (db) await db.auth.signOut();
  location.reload();
}

function setupIdleAutoLock() {
  const reset = () => {
    clearTimeout(refs.idleTimeout);
    refs.idleTimeout = setTimeout(() => {
      if (!document.getElementById("dashboard-app")?.classList.contains("hidden")) {
        logoutAdmin();
      }
    }, 5 * 60 * 1000);
  };
  ["mousemove", "keydown", "click", "touchstart"].forEach((ev) =>
    window.addEventListener(ev, reset, { passive: true })
  );
  reset();
}

// =========================================================================
// 4. GLOBAL NAVIGATION & HANDLERS (INCLUDING goLive)
// =========================================================================
function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll(".tab-panel").forEach((el) => el.classList.add("hidden"));
  document.getElementById(`tab-${tabName}`)?.classList.remove("hidden");

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("nav-active", btn.dataset.tab === tabName);
  });

  setTimeout(() => {
    invalidateAllMaps();
    if (tabName === "route") renderMovementRoute();
    if (tabName === "reports") renderReportsBI();
  }, 80);
}

function goLive() {
  const targetRecords = getActiveDeviceRecords();
  if (!targetRecords.length) {
    showToast("No live GPS coordinates available for this device.", true);
    return;
  }

  const latest = targetRecords[0];
  const coords = [Number(latest.latitude), Number(latest.longitude)];

  if (refs.liveMap) {
    refs.liveMap.invalidateSize();
    refs.liveMap.setView(coords, 16, { animate: true });
    if (refs.liveMarker) refs.liveMarker.openPopup();
  }
  if (refs.fullMap) {
    refs.fullMap.invalidateSize();
    refs.fullMap.setView(coords, 16, { animate: true });
    if (refs.fullMarker) refs.fullMarker.openPopup();
  }

  showToast(`Centered on live position (${coords[0].toFixed(5)}, ${coords[1].toFixed(5)})`);
}

function toggleMapFullscreen(containerId, mapInstance) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.classList.toggle("panel-fullscreen");
  setTimeout(() => {
    if (mapInstance) mapInstance.invalidateSize();
  }, 100);
}

function handleGlobalSearch(query) {
  if (!query) return;
  const q = query.toLowerCase();
  const match = state.records.find(
    (r) =>
      (r.device_name || "").toLowerCase().includes(q) ||
      (r.device_id || "").toLowerCase().includes(q) ||
      `${r.latitude},${r.longitude}`.includes(q)
  );
  if (match) {
    state.activeDeviceId = match.device_id;
    const sel = document.getElementById("device-selector");
    if (sel) sel.value = match.device_id;
    renderAllModules();
    goLive();
  } else {
    showToast("No matching device or coordinate found.", true);
  }
}

function onDeviceSelected() {
  const sel = document.getElementById("device-selector");
  if (!sel) return;
  state.activeDeviceId = sel.value === "ALL" ? null : sel.value;
  state.historyPage = 1;
  renderAllModules();
}

window.goLive = goLive;
window.switchTab = switchTab;
window.logoutAdmin = logoutAdmin;
window.deleteGeofenceZone = deleteGeofenceZone;

// =========================================================================
// 5. CORE DATA FETCHING & SINGLE REALTIME SUBSCRIPTION
// =========================================================================
async function fetchAllData() {
  if (!db) return;
  try {
    const [locRes, ctrlRes, geoRes, alertRes, settingsRes] = await Promise.all([
      db.from("device_locations").select("*").order("recorded_at", { ascending: false }).limit(600),
      db.from("device_controls").select("*"),
      db.from("geofences").select("*").order("created_at", { ascending: false }),
      db.from("geofence_alerts").select("*").order("created_at", { ascending: false }).limit(100),
      state.user?.email
        ? db.from("crm_settings").select("*").eq("admin_email", state.user.email).maybeSingle()
        : Promise.resolve({ data: null })
    ]);

    if (locRes.error) console.error("[ORBIT DB] device_locations:", locRes.error.message);
    if (ctrlRes.error) console.error("[ORBIT DB] device_controls:", ctrlRes.error.message);
    if (geoRes.error) console.error("[ORBIT DB] geofences:", geoRes.error.message);
    if (alertRes.error) console.error("[ORBIT DB] geofence_alerts:", alertRes.error.message);

    state.records = locRes.data || [];
    state.controls = ctrlRes.data || [];
    state.geofences = geoRes.data || [];
    state.alerts = alertRes.data || [];
    if (settingsRes?.data) state.settings = settingsRes.data;

    populateDeviceSelector();
    renderAllModules();
  } catch (err) {
    console.error("[ORBIT DB] fetchAllData error:", err);
  }
}

function setupRealtimeSubscription() {
  if (!db || refs.realtimeChannel) return;

  refs.realtimeChannel = db
    .channel("orbit-singleton-stream")
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "device_locations" },
      (payload) => {
        if (payload.new) {
          state.records.unshift(payload.new);
          if (state.records.length > 700) state.records.pop();
          populateDeviceSelector();
          renderAllModules();
        }
      }
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "geofence_alerts" },
      (payload) => {
        if (payload.new) {
          state.alerts.unshift(payload.new);
          renderNotifications();
        }
      }
    )
    .subscribe();
}

function startSyncPolling() {
  if (refs.syncInterval) clearInterval(refs.syncInterval);
  const intervalMs = (Number(state.settings?.auto_refresh_sec) || 30) * 1000;
  refs.syncInterval = setInterval(fetchAllData, intervalMs);
}

function populateDeviceSelector() {
  const sel = document.getElementById("device-selector");
  if (!sel) return;

  const map = new Map();
  state.records.forEach((r) => {
    if (r.device_id && !map.has(r.device_id)) map.set(r.device_id, r.device_name || r.device_id);
  });
  state.controls.forEach((c) => {
    if (c.device_id && !map.has(c.device_id)) map.set(c.device_id, c.device_id);
  });

  const prev = sel.value;
  sel.innerHTML = `<option value="ALL">All Paired Devices (${map.size})</option>`;
  map.forEach((name, id) => {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = `${name} (${id})`;
    sel.appendChild(opt);
  });

  if (prev && (prev === "ALL" || map.has(prev))) {
    sel.value = prev;
  } else if (map.size > 0 && !state.activeDeviceId) {
    const firstId = Array.from(map.keys())[0];
    sel.value = firstId;
    state.activeDeviceId = firstId;
  }
}

function getActiveDeviceRecords() {
  if (!state.activeDeviceId) return state.records;
  return state.records.filter((r) => r.device_id === state.activeDeviceId);
}

// =========================================================================
// 6. MODULE RENDERERS & OSRM ROAD SNAPPING
// =========================================================================
function renderAllModules() {
  safeRun("Overview", renderOverview);
  safeRun("LiveMap", renderLiveMap);
  safeRun("MovementRoute", renderMovementRoute);
  safeRun("LocationHistory", renderLocationHistory);
  safeRun("GeofenceManager", renderGeofenceManager);
  safeRun("VisitAnalytics", renderVisitAnalytics);
  safeRun("ReportsBI", renderReportsBI);
  safeRun("SyncMonitor", renderSyncMonitor);
  safeRun("Notifications", renderNotifications);
  safeRun("SettingsProfile", renderSettingsAndProfile);
}

function safeRun(moduleName, fn) {
  try {
    fn();
  } catch (err) {
    console.error(`[ORBIT Module: ${moduleName}] Render error:`, err);
  }
}

function initMaps() {
  if (!window.L) return;

  const tileUrl = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
  const tileOpts = { maxZoom: 19, attribution: "&copy; OpenStreetMap" };

  if (!refs.liveMap && document.getElementById("live-map")) {
    refs.liveMap = L.map("live-map").setView(state.selectedGeoCoords, 15);
    L.tileLayer(tileUrl, tileOpts).addTo(refs.liveMap);
  }

  if (!refs.fullMap && document.getElementById("full-live-map")) {
    refs.fullMap = L.map("full-live-map").setView(state.selectedGeoCoords, 15);
    L.tileLayer(tileUrl, tileOpts).addTo(refs.fullMap);
  }

  if (!refs.routeMap && document.getElementById("route-map")) {
    refs.routeMap = L.map("route-map").setView(state.selectedGeoCoords, 15);
    L.tileLayer(tileUrl, tileOpts).addTo(refs.routeMap);
    refs.routeLayer = L.layerGroup().addTo(refs.routeMap);
  }

  if (!refs.geoMap && document.getElementById("geofence-map")) {
    refs.geoMap = L.map("geofence-map").setView(state.selectedGeoCoords, 15);
    L.tileLayer(tileUrl, tileOpts).addTo(refs.geoMap);
    refs.geoMarker = L.marker(state.selectedGeoCoords).addTo(refs.geoMap);
    refs.geoCircle = L.circle(state.selectedGeoCoords, {
      color: "#22d3ee",
      fillColor: "#06b6d4",
      fillOpacity: 0.2,
      radius: 200
    }).addTo(refs.geoMap);

    refs.geoMap.on("click", (e) => {
      updateGeofenceTarget(e.latlng.lat, e.latlng.lng, "Map Click");
    });
  }
}

function invalidateAllMaps() {
  [refs.liveMap, refs.fullMap, refs.routeMap, refs.geoMap].forEach((m) => {
    if (m) m.invalidateSize({ animate: false });
  });
}

async function getOSRMSnappedCoordinates(records) {
  if (!Array.isArray(records) || records.length < 2) return [];

  const sorted = [...records]
    .filter((r) => typeof r.latitude === "number" && typeof r.longitude === "number")
    .sort((a, b) => Number(a.recorded_at || 0) - Number(b.recorded_at || 0));

  if (sorted.length < 2) return [];

  const filtered = [[sorted[0].latitude, sorted[0].longitude]];
  for (let i = 1; i < sorted.length; i++) {
    const [prevLat, prevLng] = filtered[filtered.length - 1];
    const currLat = sorted[i].latitude;
    const currLng = sorted[i].longitude;
    if (Math.abs(currLat - prevLat) > 0.00005 || Math.abs(currLng - prevLng) > 0.00005) {
      filtered.push([currLat, currLng]);
    }
  }

  if (filtered.length < 2) return filtered;

  const maxWaypoints = 80;
  let waypoints = filtered;
  if (filtered.length > maxWaypoints) {
    const step = (filtered.length - 1) / (maxWaypoints - 1);
    waypoints = [];
    for (let i = 0; i < maxWaypoints; i++) {
      waypoints.push(filtered[Math.round(i * step)]);
    }
  }

  const coordString = waypoints.map(([lat, lng]) => `${lng.toFixed(6)},${lat.toFixed(6)}`).join(";");
  const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordString}?overview=full&geometries=geojson`;

  try {
    const res = await fetch(osrmUrl);
    if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
    const data = await res.json();
    if (data.code === "Ok" && data.routes?.[0]?.geometry?.coordinates) {
      return data.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    }
  } catch (err) {
    console.warn("[ORBIT OSRM] Fallback to straight segments:", err.message);
  }

  return waypoints;
}

async function renderOverview() {
  const deviceGroups = new Map();
  state.records.forEach((r) => {
    if (!deviceGroups.has(r.device_id)) deviceGroups.set(r.device_id, []);
    deviceGroups.get(r.device_id).push(r);
  });

  const now = Date.now();
  const offlineMs = (Number(state.settings?.offline_threshold_min) || 10) * 60000;
  let online = 0;

  deviceGroups.forEach((recs) => {
    const ts = Number(recs[0]?.recorded_at) || new Date(recs[0]?.created_at).getTime();
    if (now - ts < offlineMs) online++;
  });

  setText("stat-total-devices", deviceGroups.size);
  setText("stat-online-devices", online);
  setText("stat-offline-devices", Math.max(0, deviceGroups.size - online));

  const activeRecs = getActiveDeviceRecords();
  const latest = activeRecs[0] || null;

  if (!latest) {
    setText("stat-speed", "0.0 km/h");
    setText("stat-battery", "--%");
    setText("stat-last-update", "No data");
    setText("detail-device-name", "No Device Selected");
    return;
  }

  state.activeDeviceId = latest.device_id;
  const ts = Number(latest.recorded_at) || new Date(latest.created_at).getTime();
  const isOnline = now - ts < offlineMs;
  const speed = Number(latest.speed_kmh || 0).toFixed(1);

  setText("stat-speed", `${speed} km/h`);
  setText("stat-battery", `${latest.battery_percent ?? "--"}%`);
  setText("stat-last-update", formatTimeAgo(ts));

  setText("detail-device-name", latest.device_name || latest.device_id);
  setText("detail-device-id", `ID: ${latest.device_id}`);
  setText("detail-coords", `${Number(latest.latitude).toFixed(5)}, ${Number(latest.longitude).toFixed(5)}`);
  setText("detail-accuracy", latest.accuracy_meters ? `±${Math.round(latest.accuracy_meters)} m` : "--");
  setText("detail-speed", `${speed} km/h`);
  setText("detail-movement", latest.movement_type || "STILL");
  setText("detail-model", `${latest.device_model || "Android"} (${latest.android_version || "OS"})`);
  setText("detail-last-sync", `Last sync: ${formatTimeAgo(ts)}`);

  const badge = document.getElementById("detail-status-badge");
  if (badge) {
    badge.textContent = isOnline ? "Online" : "Offline";
    badge.style.color = isOnline ? "#34d399" : "#fb7185";
  }

  const gmapsLink = document.getElementById("open-google-maps-btn");
  if (gmapsLink) {
    gmapsLink.href = `https://www.google.com/maps?q=${latest.latitude},${latest.longitude}`;
  }

  const ctrl = state.controls.find((c) => c.device_id === latest.device_id);
  if (ctrl) {
    const toggle = document.getElementById("ctrl-tracking-enabled");
    const mode = document.getElementById("ctrl-tracking-mode");
    if (toggle) toggle.checked = ctrl.tracking_enabled !== false;
    if (mode && ctrl.tracking_mode) mode.value = ctrl.tracking_mode;
  }

  if (refs.liveMap && window.L) {
    const pos = [Number(latest.latitude), Number(latest.longitude)];
    const icon = L.divIcon({ className: "", html: '<div class="orbit-pulse-marker"></div>', iconSize: [18, 18] });
    if (refs.liveMarker) refs.liveMap.removeLayer(refs.liveMarker);
    refs.liveMarker = L.marker(pos, { icon })
      .addTo(refs.liveMap)
      .bindPopup(`<b>${esc(latest.device_name || latest.device_id)}</b><br>Speed: ${speed} km/h`);
    refs.liveMap.setView(pos, 15);

    const snapped = await getOSRMSnappedCoordinates(activeRecs.slice(0, 80));
    if (refs.liveRouteLine) refs.liveMap.removeLayer(refs.liveRouteLine);
    if (snapped.length >= 2) {
      refs.liveRouteLine = L.polyline(snapped, { color: "#22d3ee", weight: 4, opacity: 0.85 }).addTo(refs.liveMap);
      // Fix Leaflet tile rendering after login transition
  if (refs.liveMap) {
    setTimeout(() => {
      refs.liveMap.invalidateSize({ animate: false });
      refs.liveMap.setView([Number(latest.latitude), Number(latest.longitude)], 15);
    }, 180);
  }

  // Update Battery Bar
  const batBar = document.getElementById("stat-battery-bar");
  if (batBar && typeof latest.battery_percent === "number") {
    const pct = Math.min(100, Math.max(0, latest.battery_percent));
    batBar.style.width = `${pct}%`;
    batBar.style.background = pct > 40 ? "#10b981" : pct > 20 ? "#f59e0b" : "#f43f5e";
  }

  // Witty Dynamic Field Briefing (No Emojis)
  const wittyEl = document.getElementById("overview-witty-status");
  if (wittyEl) {
    const devLabel = latest.device_name || latest.device_id;
    const spdNum = Number(latest.speed_kmh || 0);
    const mv = (latest.movement_type || "STILL").toUpperCase();
    let msg = "";
    if (!isOnline) {
      msg = `${devLabel} is currently offline (${formatTimeAgo(ts)}). Either taking a secret nap or dodging satellite coverage.`;
    } else if (mv === "IN_VEHICLE" || spdNum > 15) {
      msg = `${devLabel} is cruising at ${spdNum.toFixed(1)} km/h. Road trip mode activated—satellites are struggling to keep up.`;
    } else if (mv === "WALKING" || spdNum >= 1.2) {
      msg = `${devLabel} is on foot at ${spdNum.toFixed(1)} km/h. Burning calories while ORBIT logs every step.`;
    } else {
      msg = `${devLabel} is stationary (0.0 km/h) with ±${Math.round(latest.accuracy_meters || 10)}m precision. Cha-biscuit break or deep work in progress.`;
    }
    wittyEl.textContent = msg;
  }

  // Recent Telemetry Stream (Latest 5 Pings)
  const feedEl = document.getElementById("overview-recent-feed");
  if (feedEl) {
    feedEl.innerHTML = activeRecs
      .slice(0, 5)
      .map((r) => {
        const rTs = Number(r.recorded_at) || new Date(r.created_at).getTime();
        return `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;border-radius:8px;background:rgba(6,11,22,0.7);border:1px solid var(--border-subtle);font-size:11.5px;">
            <div>
              <span class="font-mono" style="color:#22d3ee;font-weight:600;">${Number(r.latitude).toFixed(5)}, ${Number(r.longitude).toFixed(5)}</span>
              <span style="color:#64748b;margin-left:6px;">(${esc(r.movement_type || "STILL")})</span>
            </div>
            <div class="font-mono" style="color:#94a3b8;">${Number(r.speed_kmh || 0).toFixed(1)} km/h • ${formatTimeAgo(rTs)}</div>
          </div>`;
      })
      .join("");
  }

  // 24-Hour Signal Pulse Mini Chart
  const pulseCanvas = document.getElementById("overview-pulse-chart");
  if (pulseCanvas && window.Chart) {
    if (refs.overviewPulseChart) refs.overviewPulseChart.destroy();
    const buckets = new Array(24).fill(0);
    const dayAgo = Date.now() - 86400000;
    activeRecs.forEach((r) => {
      const rTs = Number(r.recorded_at) || new Date(r.created_at).getTime();
      if (rTs >= dayAgo) {
        const h = parseInt(new Date(rTs).toLocaleTimeString("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", hour12: false }), 10);
        if (!isNaN(h) && h >= 0 && h < 24) buckets[h]++;
      }
    });

    refs.overviewPulseChart = new Chart(pulseCanvas, {
      type: "bar",
      data: {
        labels: buckets.map((_, i) => `${i}h`),
        datasets: [{ data: buckets, backgroundColor: "rgba(34, 211, 238, 0.55)", borderRadius: 3 }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { color: "#64748b", font: { size: 9 } } },
          y: { beginAtZero: true, grid: { color: "rgba(148,163,184,0.08)" }, ticks: { color: "#64748b", font: { size: 9 } } }
        }
      }
    });
  }
    }
  }
}

async function renderLiveMap() {
  const activeRecs = getActiveDeviceRecords();
  const latest = activeRecs[0];
  if (!latest || !refs.fullMap || !window.L) return;

  const pos = [Number(latest.latitude), Number(latest.longitude)];
  const icon = L.divIcon({ className: "", html: '<div class="orbit-pulse-marker"></div>', iconSize: [18, 18] });
  if (refs.fullMarker) refs.fullMap.removeLayer(refs.fullMarker);
  refs.fullMarker = L.marker(pos, { icon })
    .addTo(refs.fullMap)
    .bindPopup(`<b>${esc(latest.device_name || latest.device_id)}</b><br>${pos[0].toFixed(5)}, ${pos[1].toFixed(5)}`);
  refs.fullMap.setView(pos, 15);

  const snapped = await getOSRMSnappedCoordinates(activeRecs.slice(0, 80));
  if (refs.fullRouteLine) refs.fullMap.removeLayer(refs.fullRouteLine);
  if (snapped.length >= 2) {
    refs.fullRouteLine = L.polyline(snapped, { color: "#22d3ee", weight: 4, opacity: 0.85 }).addTo(refs.fullMap);
  }
}

// =========================================================================
// 7. INTERACTIVE MOVEMENT ROUTE & PLAYBACK
// =========================================================================
function renderMovementRoute() {
  stopPlaybackTimer();
  if (!refs.routeMap || !refs.routeLayer) return;
  refs.routeLayer.clearLayers();
  if (refs.movingMarker) {
    refs.routeMap.removeLayer(refs.movingMarker);
    refs.movingMarker = null;
  }

  const hours = Number(document.getElementById("route-range-select")?.value) || 24;
  const cutoff = Date.now() - hours * 3600 * 1000;

  const pts = getActiveDeviceRecords()
    .map((r) => ({
      lat: Number(r.latitude),
      lng: Number(r.longitude),
      speed: Number(r.speed_kmh || 0),
      acc: r.accuracy_meters != null ? Number(r.accuracy_meters) : null,
      ts: Number(r.recorded_at) || new Date(r.created_at).getTime()
    }))
    .filter((p) => !isNaN(p.lat) && !isNaN(p.lng) && p.ts >= cutoff)
    .sort((a, b) => a.ts - b.ts);

  state.playbackPoints = pts;
  state.playbackIndex = 0;

  const slider = document.getElementById("route-slider");
  if (slider) {
    slider.max = Math.max(0, pts.length - 1);
    slider.value = 0;
  }

  if (pts.length === 0) {
    setText("route-stat-dist", "0.00 km");
    setText("route-stat-avg", "0.0 km/h");
    setText("route-stat-max", "0.0 km/h");
    setText("route-stat-pts", "0");
    setText("route-playback-info", "No GPS records in selected range");
    return;
  }

  let distM = 0;
  let maxSpd = 0;
  let spdSum = 0;

  pts.forEach((p, idx) => {
    if (p.speed > maxSpd) maxSpd = p.speed;
    spdSum += p.speed;
    if (idx > 0) {
      distM += haversineMeters(pts[idx - 1].lat, pts[idx - 1].lng, p.lat, p.lng);
    }
  });

  setText("route-stat-dist", `${(distM / 1000).toFixed(2)} km`);
  setText("route-stat-avg", `${(spdSum / pts.length).toFixed(1)} km/h`);
  setText("route-stat-max", `${maxSpd.toFixed(1)} km/h`);
  setText("route-stat-pts", String(pts.length));

  const latLngs = pts.map((p) => [p.lat, p.lng]);
  const line = L.polyline(latLngs, { color: "#22d3ee", weight: 4 }).addTo(refs.routeLayer);

  L.circleMarker(latLngs[0], { radius: 6, color: "#10b981", fillColor: "#10b981", fillOpacity: 1 })
    .bindPopup(`<b>Start Point</b><br>${formatBD(pts[0].ts)}`)
    .addTo(refs.routeLayer);
  L.circleMarker(latLngs[latLngs.length - 1], { radius: 6, color: "#f43f5e", fillColor: "#f43f5e", fillOpacity: 1 })
    .bindPopup(`<b>End Point</b><br>${formatBD(pts[pts.length - 1].ts)}`)
    .addTo(refs.routeLayer);

  refs.routeMap.invalidateSize();
  if (latLngs.length > 1) refs.routeMap.fitBounds(line.getBounds(), { padding: [28, 28] });
  else refs.routeMap.setView(latLngs[0], 16);

  updatePlaybackMarker();
}

function toggleRoutePlayback() {
  if (state.playbackPlaying) {
    stopPlaybackTimer();
  } else {
    if (state.playbackPoints.length < 2) return;
    if (state.playbackIndex >= state.playbackPoints.length - 1) state.playbackIndex = 0;
    startPlaybackTimer();
  }
}

function replayRoutePlayback() {
  stopPlaybackTimer();
  state.playbackIndex = 0;
  updatePlaybackMarker();
  if (state.playbackPoints.length >= 2) startPlaybackTimer();
}

function startPlaybackTimer() {
  state.playbackPlaying = true;
  const btn = document.getElementById("route-play-btn");
  if (btn) btn.textContent = "Pause";

  const stepMs = Math.max(100, Math.round(600 / state.playbackSpeed));
  refs.playbackInterval = setInterval(() => {
    if (state.playbackIndex < state.playbackPoints.length - 1) {
      state.playbackIndex++;
      updatePlaybackMarker();
    } else {
      stopPlaybackTimer();
    }
  }, stepMs);
}

function stopPlaybackTimer() {
  state.playbackPlaying = false;
  clearInterval(refs.playbackInterval);
  const btn = document.getElementById("route-play-btn");
  if (btn) btn.textContent = "Play";
}

function updatePlaybackMarker() {
  const pt = state.playbackPoints[state.playbackIndex];
  if (!pt || !refs.routeMap || !window.L) return;

  if (!refs.movingMarker) {
    const icon = L.divIcon({ className: "", html: '<div class="orbit-pulse-marker"></div>', iconSize: [18, 18] });
    refs.movingMarker = L.marker([pt.lat, pt.lng], { icon }).addTo(refs.routeMap);
  } else {
    refs.movingMarker.setLatLng([pt.lat, pt.lng]);
  }

  const slider = document.getElementById("route-slider");
  if (slider) slider.value = state.playbackIndex;

  setText(
    "route-playback-info",
    `Point ${state.playbackIndex + 1}/${state.playbackPoints.length} • ${formatBD(pt.ts)} • ${pt.speed.toFixed(1)} km/h`
  );
}

// =========================================================================
// 8. LOCATION HISTORY, VISIT ANALYTICS, BI REPORTS & SYNC MONITOR
// =========================================================================
function renderLocationHistory() {
  const tbody = document.getElementById("history-table-body");
  if (!tbody) return;

  const q = (document.getElementById("hist-search-input")?.value || "").toLowerCase();
  const moveFilter = document.getElementById("hist-movement-filter")?.value || "ALL";

  const filtered = getActiveDeviceRecords().filter((r) => {
    if (moveFilter !== "ALL" && (r.movement_type || "STILL") !== moveFilter) return false;
    if (q) {
      const text = `${r.device_name || ""} ${r.device_id || ""} ${r.latitude},${r.longitude}`.toLowerCase();
      if (!text.includes(q)) return false;
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / state.historyPageSize));
  if (state.historyPage > totalPages) state.historyPage = totalPages;
  const start = (state.historyPage - 1) * state.historyPageSize;
  const slice = filtered.slice(start, start + state.historyPageSize);

  setText("hist-page-info", `Showing ${slice.length} of ${filtered.length} records (Page ${state.historyPage}/${totalPages})`);

  const prevBtn = document.getElementById("hist-prev-btn");
  const nextBtn = document.getElementById("hist-next-btn");
  if (prevBtn) prevBtn.disabled = state.historyPage <= 1;
  if (nextBtn) nextBtn.disabled = state.historyPage >= totalPages;

  if (slice.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:20px;color:#94a3b8;">No matching location records.</td></tr>';
    return;
  }

  tbody.innerHTML = slice
    .map((r) => {
      const ts = Number(r.recorded_at) || new Date(r.created_at).getTime();
      return `
        <tr>
          <td class="font-mono">${formatBD(ts)}</td>
          <td>${esc(r.device_name || r.device_id)}</td>
          <td class="font-mono">${Number(r.latitude).toFixed(5)}, ${Number(r.longitude).toFixed(5)}</td>
          <td class="font-mono">${Number(r.speed_kmh || 0).toFixed(1)} km/h</td>
          <td>${esc(r.movement_type || "STILL")}</td>
          <td class="font-mono">${r.accuracy_meters ? `±${Math.round(r.accuracy_meters)} m` : "--"}</td>
          <td class="font-mono">${r.battery_percent ?? "--"}%</td>
          <td><a href="https://www.google.com/maps?q=${r.latitude},${r.longitude}" target="_blank" rel="noopener noreferrer" class="btn">Map</a></td>
        </tr>`;
    })
    .join("");
}

function renderVisitAnalytics() {
  const listEl = document.getElementById("full-stops-container");
  if (!listEl) return;

  const radiusM = Number(state.settings?.stop_radius_m) || 30;
  const minDurMin = Number(state.settings?.stop_min_duration_min) || 10;

  const chrono = [...getActiveDeviceRecords()].sort(
    (a, b) => (Number(a.recorded_at) || 0) - (Number(b.recorded_at) || 0)
  );

  const stops = [];
  if (chrono.length >= 2) {
    let start = chrono[0];
    let last = chrono[0];

    for (let i = 1; i < chrono.length; i++) {
      const curr = chrono[i];
      if (haversineMeters(start.latitude, start.longitude, curr.latitude, curr.longitude) <= radiusM) {
        last = curr;
      } else {
        const dur = Math.round((Number(last.recorded_at) - Number(start.recorded_at)) / 60000);
        if (dur >= minDurMin) {
          stops.push({
            lat: Number(start.latitude),
            lng: Number(start.longitude),
            startTs: Number(start.recorded_at),
            endTs: Number(last.recorded_at),
            durationMin: dur
          });
        }
        start = curr;
        last = curr;
      }
    }
    const lastDur = Math.round((Number(last.recorded_at) - Number(start.recorded_at)) / 60000);
    if (lastDur >= minDurMin) {
      stops.push({
        lat: Number(start.latitude),
        lng: Number(start.longitude),
        startTs: Number(start.recorded_at),
        endTs: Number(last.recorded_at),
        durationMin: lastDur
      });
    }
  }

  stops.reverse();
  setText("stops-count-badge", String(stops.length));
  setText("va-total-stops", String(stops.length));
  const totalMins = stops.reduce((acc, s) => acc + s.durationMin, 0);
  setText("va-total-duration", `${totalMins} mins`);

  if (stops.length === 0) {
    listEl.innerHTML = `<div class="card" style="color:#94a3b8;">No stationary stops (${minDurMin}+ mins within ${radiusM}m) detected yet.</div>`;
    return;
  }

  listEl.innerHTML = stops
    .map(
      (s) => `
      <div class="card" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
        <div>
          <div style="font-weight:700;color:#ffffff;">${formatBD(s.startTs)} — ${formatBD(s.endTs)}</div>
          <div class="font-mono" style="font-size:11px;color:#22d3ee;">Coordinates: ${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}</div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          <span style="background:rgba(245,158,11,0.2);color:#fbbf24;padding:3px 8px;border-radius:6px;font-weight:700;">${s.durationMin} mins</span>
          <a href="https://www.google.com/maps?q=${s.lat},${s.lng}" target="_blank" rel="noopener noreferrer" class="btn">View on Map</a>
        </div>
      </div>`
    )
    .join("");
}

function renderReportsBI() {
  const days = Number(document.getElementById("bi-range-select")?.value) || 30;
  setText("bi-report-period-badge", days === 1 ? "Scope: Today (24h)" : `Scope: Last ${days} Days`);

  const cutoff = Date.now() - days * 86400000;
  const scoped = getActiveDeviceRecords().filter(
    (r) => (Number(r.recorded_at) || new Date(r.created_at).getTime()) >= cutoff
  );

  // Chronological sort for accurate distance & stop computation
  const chrono = [...scoped].sort(
    (a, b) => (Number(a.recorded_at) || 0) - (Number(b.recorded_at) || 0)
  );

  let totalDistM = 0;
  let speedSum = 0;
  let movingSamples = 0;
  let maxSpeed = 0;
  let accSum = 0;
  let accCount = 0;
  let batSum = 0;
  let batCount = 0;

  let countVehicle = 0;
  let countWalking = 0;
  let countStill = 0;
  const hourlyBuckets = new Array(24).fill(0);

  for (let i = 0; i < chrono.length; i++) {
    const r = chrono[i];
    const spd = Number(r.speed_kmh || 0);
    if (spd > maxSpeed) maxSpeed = spd;
    if (spd > 0.5) {
      speedSum += spd;
      movingSamples++;
    }

    if (r.accuracy_meters != null && !isNaN(Number(r.accuracy_meters))) {
      accSum += Number(r.accuracy_meters);
      accCount++;
    }
    if (r.battery_percent != null && !isNaN(Number(r.battery_percent))) {
      batSum += Number(r.battery_percent);
      batCount++;
    }

    const mv = (r.movement_type || "STILL").toUpperCase();
    if (mv === "IN_VEHICLE") countVehicle++;
    else if (mv === "WALKING") countWalking++;
    else countStill++;

    const ts = Number(r.recorded_at) || new Date(r.created_at).getTime();
    const bdHourStr = new Date(ts).toLocaleTimeString("en-GB", {
      timeZone: "Asia/Dhaka",
      hour: "2-digit",
      hour12: false
    });
    const hr = parseInt(bdHourStr, 10);
    if (!isNaN(hr) && hr >= 0 && hr < 24) hourlyBuckets[hr]++;

    if (i > 0) {
      const prev = chrono[i - 1];
      if (prev.device_id === r.device_id) {
        const segM = haversineMeters(prev.latitude, prev.longitude, r.latitude, r.longitude);
        if (segM < 5000) totalDistM += segM; // Guard against extreme GPS jump
      }
    }
  }

  // Stationary Stops calculation inside scoped window
  const radiusM = Number(state.settings?.stop_radius_m) || 30;
  const minDurMin = Number(state.settings?.stop_min_duration_min) || 10;
  let stopCount = 0;
  let totalStayMins = 0;

  if (chrono.length >= 2) {
    let sStart = chrono[0];
    let sLast = chrono[0];
    for (let i = 1; i < chrono.length; i++) {
      const curr = chrono[i];
      if (haversineMeters(sStart.latitude, sStart.longitude, curr.latitude, curr.longitude) <= radiusM) {
        sLast = curr;
      } else {
        const dur = Math.round((Number(sLast.recorded_at) - Number(sStart.recorded_at)) / 60000);
        if (dur >= minDurMin) {
          stopCount++;
          totalStayMins += dur;
        }
        sStart = curr;
        sLast = curr;
      }
    }
    const lastDur = Math.round((Number(sLast.recorded_at) - Number(sStart.recorded_at)) / 60000);
    if (lastDur >= minDurMin) {
      stopCount++;
      totalStayMins += lastDur;
    }
  }

  const scopedGeofences = state.activeDeviceId
    ? state.geofences.filter((g) => g.device_id === state.activeDeviceId)
    : state.geofences;
  const scopedAlerts = state.alerts.filter(
    (a) =>
      new Date(a.created_at).getTime() >= cutoff &&
      (!state.activeDeviceId || a.device_id === state.activeDeviceId)
  );

  // Update 6 KPI Cards
  setText("bi-total-records", String(scoped.length));
  setText("bi-avg-daily-pings", `${(scoped.length / Math.max(1, days)).toFixed(1)} pings / day`);

  setText("bi-total-distance", `${(totalDistM / 1000).toFixed(2)} km`);
  const transitPct = scoped.length > 0 ? Math.round(((countVehicle + countWalking) / scoped.length) * 100) : 0;
  setText("bi-moving-ratio", `${transitPct}% active transit`);

  const avgSpd = movingSamples > 0 ? speedSum / movingSamples : 0;
  setText("bi-avg-speed", `${avgSpd.toFixed(1)} km/h`);
  setText("bi-max-speed", `Peak: ${maxSpeed.toFixed(1)} km/h`);

  setText("bi-total-stops", String(stopCount));
  setText("bi-stay-duration", `Total stay: ${totalStayMins} mins`);

  setText("bi-total-geofences", String(scopedGeofences.length));
  setText("bi-total-alerts-sub", `${scopedAlerts.length} triggered alerts`);

  setText("bi-avg-accuracy", accCount > 0 ? `±${Math.round(accSum / accCount)} m` : "-- m");
  setText("bi-avg-battery", batCount > 0 ? `Avg Battery: ${Math.round(batSum / batCount)}%` : "Avg Battery: --%");

  // Chart 1: Daily Telemetry Volume Trend
  const trendCanvas = document.getElementById("bi-trend-chart");
  if (trendCanvas && window.Chart) {
    if (refs.biTrendChart) refs.biTrendChart.destroy();
    const dailyMap = new Map();
    chrono.forEach((r) => {
      const d = new Date(Number(r.recorded_at) || r.created_at).toLocaleDateString("en-CA", {
        timeZone: "Asia/Dhaka"
      });
      dailyMap.set(d, (dailyMap.get(d) || 0) + 1);
    });

    refs.biTrendChart = new Chart(trendCanvas, {
      type: "line",
      data: {
        labels: Array.from(dailyMap.keys()),
        datasets: [
          {
            label: "Recorded Locations",
            data: Array.from(dailyMap.values()),
            borderColor: "#0891b2",
            backgroundColor: "rgba(8, 145, 178, 0.12)",
            borderWidth: 2.5,
            pointBackgroundColor: "#0891b2",
            pointRadius: 3.5,
            fill: true,
            tension: 0.3
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { color: "#64748b", font: { size: 11 } } },
          y: { beginAtZero: true, grid: { color: "#f1f5f9" }, ticks: { color: "#64748b", font: { size: 11 } } }
        }
      }
    });
  }

  // Chart 2: Movement State Distribution (Donut)
  const moveCanvas = document.getElementById("bi-movement-chart");
  if (moveCanvas && window.Chart) {
    if (refs.biMovementChart) refs.biMovementChart.destroy();
    refs.biMovementChart = new Chart(moveCanvas, {
      type: "doughnut",
      data: {
        labels: ["In Vehicle", "Walking", "Stationary (Still)"],
        datasets: [
          {
            data: [countVehicle, countWalking, countStill],
            backgroundColor: ["#0891b2", "#10b981", "#94a3b8"],
            borderWidth: 2,
            borderColor: "#ffffff"
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "66%",
        plugins: {
          legend: {
            position: "bottom",
            labels: { color: "#334155", font: { size: 11 }, padding: 12 }
          }
        }
      }
    });
  }

  // Chart 3: 24-Hour Activity Distribution (Bar)
  const hourCanvas = document.getElementById("bi-hourly-chart");
  if (hourCanvas && window.Chart) {
    if (refs.biHourlyChart) refs.biHourlyChart.destroy();
    refs.biHourlyChart = new Chart(hourCanvas, {
      type: "bar",
      data: {
        labels: hourlyBuckets.map((_, h) => `${String(h).padStart(2, "0")}h`),
        datasets: [
          {
            label: "Pings",
            data: hourlyBuckets,
            backgroundColor: "#0284c7",
            borderRadius: 4
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { color: "#64748b", font: { size: 10 } } },
          y: { beginAtZero: true, grid: { color: "#f1f5f9" }, ticks: { color: "#64748b", font: { size: 10 } } }
        }
      }
    });
  }

  // Table 1: Device Performance Summary
  const devBody = document.getElementById("bi-device-summary-body");
  if (devBody) {
    const devMap = new Map();
    chrono.forEach((r) => {
      if (!devMap.has(r.device_id)) devMap.set(r.device_id, []);
      devMap.get(r.device_id).push(r);
    });

    if (devMap.size === 0) {
      devBody.innerHTML = '<tr><td colspan="5" style="padding:14px;text-align:center;color:#64748b;">No device data in selected range.</td></tr>';
    } else {
      let devRows = "";
      devMap.forEach((recs, devId) => {
        let dMeters = 0;
        let dMaxSpd = 0;
        recs.forEach((pt, idx) => {
          const s = Number(pt.speed_kmh || 0);
          if (s > dMaxSpd) dMaxSpd = s;
          if (idx > 0) {
            const seg = haversineMeters(recs[idx - 1].latitude, recs[idx - 1].longitude, pt.latitude, pt.longitude);
            if (seg < 5000) dMeters += seg;
          }
        });
        const lastRec = recs[recs.length - 1];
        devRows += `
          <tr style="border-bottom: 1px solid #f1f5f9;">
            <td style="padding: 9px 12px;"><strong>${esc(lastRec.device_name || devId)}</strong><div class="font-mono" style="font-size:10px;color:#64748b;">${esc(devId)}</div></td>
            <td class="font-mono" style="padding: 9px 12px;">${recs.length}</td>
            <td class="font-mono" style="padding: 9px 12px; color:#059669; font-weight:600;">${(dMeters / 1000).toFixed(2)} km</td>
            <td class="font-mono" style="padding: 9px 12px;">${dMaxSpd.toFixed(1)} km/h</td>
            <td class="font-mono" style="padding: 9px 12px;">${lastRec.battery_percent ?? "--"}%</td>
          </tr>`;
      });
      devBody.innerHTML = devRows;
    }
  }

  // Table 2: Configured Geofence Zones Summary
  const geoBody = document.getElementById("bi-geofence-summary-body");
  if (geoBody) {
    if (scopedGeofences.length === 0) {
      geoBody.innerHTML = '<tr><td colspan="4" style="padding:14px;text-align:center;color:#64748b;">No geofence zones configured.</td></tr>';
    } else {
      geoBody.innerHTML = scopedGeofences
        .map((g) => {
          const alertCount = scopedAlerts.filter((a) => a.zone_name === g.name).length;
          return `
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="padding: 9px 12px;"><strong>${esc(g.name)}</strong></td>
              <td class="font-mono" style="padding: 9px 12px;">${g.radius_meters}m</td>
              <td class="font-mono" style="padding: 9px 12px; color:#0891b2;">${Number(g.latitude).toFixed(4)}, ${Number(g.longitude).toFixed(4)}</td>
              <td class="font-mono" style="padding: 9px 12px;">${alertCount}</td>
            </tr>`;
        })
        .join("");
    }
  }
}

function renderSyncMonitor() {
  const tbody = document.getElementById("sync-monitor-body");
  if (!tbody) return;

  const groups = new Map();
  state.records.forEach((r) => {
    if (!groups.has(r.device_id)) groups.set(r.device_id, []);
    groups.get(r.device_id).push(r);
  });

  if (groups.size === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:20px;color:#94a3b8;">No paired devices found.</td></tr>';
    return;
  }

  const now = Date.now();
  const offlineMs = (Number(state.settings?.offline_threshold_min) || 10) * 60000;
  let html = "";

  groups.forEach((recs, devId) => {
    const latest = recs[0];
    const ts = Number(latest.recorded_at) || new Date(latest.created_at).getTime();
    const isOnline = now - ts < offlineMs;
    html += `
      <tr>
        <td><strong>${esc(latest.device_name || devId)}</strong> (${esc(devId)})</td>
        <td style="color:${isOnline ? "#34d399" : "#fb7185"};font-weight:700;">${isOnline ? "Online" : "Offline"}</td>
        <td class="font-mono">${formatTimeAgo(ts)} (${formatBD(ts)})</td>
        <td class="font-mono">${recs.length}</td>
        <td class="font-mono">${latest.battery_percent ?? "--"}%</td>
      </tr>`;
  });
  tbody.innerHTML = html;
}

function renderNotifications() {
  const listEl = document.getElementById("alerts-feed-list");
  const badge = document.getElementById("alert-badge");
  const unread = state.alerts.filter((a) => !a.is_read).length;

  if (badge) {
    badge.textContent = String(unread);
    badge.classList.toggle("hidden", unread === 0);
  }

  if (!listEl) return;
  if (state.alerts.length === 0) {
    listEl.innerHTML = '<div class="card" style="color:#94a3b8;">No geofence notifications recorded yet.</div>';
    return;
  }

  listEl.innerHTML = state.alerts
    .map(
      (a) => `
      <div class="card" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
        <div>
          <strong style="color:#fbbf24;">${esc(a.event_type || "ALERT")}: ${esc(a.zone_name || "Zone")}</strong>
          <div class="font-mono" style="font-size:11px;color:#94a3b8;">Device: ${esc(a.device_id || "")} • ${formatBD(new Date(a.created_at).getTime())}</div>
        </div>
        ${a.latitude ? `<a href="https://www.google.com/maps?q=${a.latitude},${a.longitude}" target="_blank" rel="noopener noreferrer" class="btn">Map</a>` : ""}
      </div>`
    )
    .join("");
}

async function markAllNotificationsRead() {
  const unreadIds = state.alerts.filter((a) => !a.is_read).map((a) => a.id);
  if (!unreadIds.length) {
    showToast("No unread notifications.");
    return;
  }
  await db.from("geofence_alerts").update({ is_read: true }).in("id", unreadIds);
  await fetchAllData();
  showToast("Notifications marked as read.");
}

// =========================================================================
// 9. GEOFENCE, SETTINGS, PROFILE & EXPORT HANDLERS
// =========================================================================
function updateGeofenceTarget(lat, lng, label) {
  state.selectedGeoCoords = [Number(lat.toFixed(5)), Number(lng.toFixed(5))];
  if (refs.geoMap) refs.geoMap.setView(state.selectedGeoCoords, 16);
  if (refs.geoMarker) refs.geoMarker.setLatLng(state.selectedGeoCoords);
  if (refs.geoCircle) refs.geoCircle.setLatLng(state.selectedGeoCoords);
  setText("geo-selected-coords", `Lat: ${state.selectedGeoCoords[0]}, Lng: ${state.selectedGeoCoords[1]} (${label})`);
}

async function searchGeofenceLocation() {
  const query = document.getElementById("geo-search-input")?.value.trim();
  if (!query) return;

  const coordMatch = query.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (coordMatch) {
    updateGeofenceTarget(parseFloat(coordMatch[1]), parseFloat(coordMatch[2]), "Coordinates");
    return;
  }

  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`);
    const data = await res.json();
    if (data && data[0]) {
      updateGeofenceTarget(parseFloat(data[0].lat), parseFloat(data[0].lon), data[0].display_name.split(",")[0]);
    } else {
      showToast("Location not found.", true);
    }
  } catch (err) {
    showToast("Location search failed.", true);
  }
}

async function saveGeofenceZone() {
  if (!state.activeDeviceId) {
    showToast("Select a device first.", true);
    return;
  }
  const name = document.getElementById("geo-name")?.value.trim() || "Target Zone";
  const radius = Number(document.getElementById("geo-radius")?.value) || 200;

  const { error } = await db.from("geofences").insert({
    device_id: state.activeDeviceId,
    name,
    latitude: state.selectedGeoCoords[0],
    longitude: state.selectedGeoCoords[1],
    radius_meters: radius,
    notify_enter: true,
    notify_exit: true
  });

  if (error) showToast("Save failed: " + error.message, true);
  else {
    showToast("Geofence zone saved.");
    await fetchAllData();
  }
}

function renderGeofenceManager() {
  const listEl = document.getElementById("saved-geofences-list");
  if (!listEl) return;

  const zones = state.activeDeviceId
    ? state.geofences.filter((g) => g.device_id === state.activeDeviceId)
    : state.geofences;

  if (zones.length === 0) {
    listEl.innerHTML = '<div style="color:#94a3b8;font-size:12px;">No saved geofences yet.</div>';
    return;
  }

  listEl.innerHTML = zones
    .map(
      (g) => `
      <div class="card" style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;">
        <div>
          <strong style="color:#ffffff;">${esc(g.name)} (${g.radius_meters}m)</strong>
          <div class="font-mono" style="font-size:11px;color:#22d3ee;">${Number(g.latitude).toFixed(5)}, ${Number(g.longitude).toFixed(5)}</div>
        </div>
        <button type="button" onclick="deleteGeofenceZone('${g.id}')" class="btn btn-danger">Delete</button>
      </div>`
    )
    .join("");
}

async function deleteGeofenceZone(zoneId) {
  if (!confirm("Delete this geofence zone?")) return;
  await db.from("geofences").delete().eq("id", zoneId);
  await fetchAllData();
  showToast("Geofence deleted.");
}

async function sendRemoteControlUpdate() {
  if (!state.activeDeviceId) return;
  const enabled = document.getElementById("ctrl-tracking-enabled")?.checked ?? true;
  const mode = document.getElementById("ctrl-tracking-mode")?.value || "AUTO";

  const { error } = await db.from("device_controls").upsert(
    { device_id: state.activeDeviceId, tracking_enabled: enabled, tracking_mode: mode, updated_at: new Date().toISOString() },
    { onConflict: "device_id" }
  );
  if (error) showToast("Control sync failed.", true);
  else showToast("Device control updated.");
}

async function triggerForcePing() {
  if (!state.activeDeviceId) return;
  const { error } = await db.from("device_controls").upsert(
    { device_id: state.activeDeviceId, force_ping: true, updated_at: new Date().toISOString() },
    { onConflict: "device_id" }
  );
  if (error) showToast("Force ping failed.", true);
  else showToast("Force ping command sent.");
}

async function deleteSelectedDevice() {
  if (!state.activeDeviceId) return;
  if (!confirm(`Permanently delete device "${state.activeDeviceId}" and all its GPS history?`)) return;

  await Promise.all([
    db.from("device_locations").delete().eq("device_id", state.activeDeviceId),
    db.from("device_controls").delete().eq("device_id", state.activeDeviceId),
    db.from("geofences").delete().eq("device_id", state.activeDeviceId),
    db.from("geofence_alerts").delete().eq("device_id", state.activeDeviceId)
  ]);

  state.activeDeviceId = null;
  await fetchAllData();
  showToast("Device deleted.");
}

function renderSettingsAndProfile() {
  if (state.settings) {
    const rInput = document.getElementById("set-refresh-sec");
    const oInput = document.getElementById("set-offline-min");
    const nameInput = document.getElementById("prof-display-name");
    if (rInput && !rInput.dataset.loaded) {
      rInput.value = state.settings.auto_refresh_sec ?? 30;
      rInput.dataset.loaded = "1";
    }
    if (oInput && !oInput.dataset.loaded) {
      oInput.value = state.settings.offline_threshold_min ?? 10;
      oInput.dataset.loaded = "1";
    }
    if (nameInput && !nameInput.dataset.loaded && state.settings.display_name) {
      nameInput.value = state.settings.display_name;
      nameInput.dataset.loaded = "1";
    }
  }
}

async function saveSystemSettings(e) {
  e.preventDefault();
  if (!state.user?.email) return;
  const refreshSec = Number(document.getElementById("set-refresh-sec")?.value) || 30;
  const offlineMin = Number(document.getElementById("set-offline-min")?.value) || 10;

  const { error } = await db.from("crm_settings").upsert(
    { admin_email: state.user.email, auto_refresh_sec: refreshSec, offline_threshold_min: offlineMin, updated_at: new Date().toISOString() },
    { onConflict: "admin_email" }
  );
  if (error) showToast("Settings save failed: " + error.message, true);
  else {
    showToast("Settings saved.");
    await fetchAllData();
    startSyncPolling();
  }
}

async function updateAdminProfile(e) {
  e.preventDefault();
  if (!state.user?.email) return;
  const displayName = document.getElementById("prof-display-name")?.value.trim() || "Admin";
  const { error } = await db.from("crm_settings").upsert(
    { admin_email: state.user.email, display_name: displayName, updated_at: new Date().toISOString() },
    { onConflict: "admin_email" }
  );
  if (error) showToast("Profile update failed.", true);
  else showToast("Profile updated.");
}

function exportHistoryCSV() {
  const rowsData = getActiveDeviceRecords();
  if (!rowsData.length) {
    showToast("No records available to export.", true);
    return;
  }

  const headers = ["Time_BD", "Device_ID", "Device_Name", "Latitude", "Longitude", "Speed_KMH", "Movement", "Accuracy_M", "Battery"];
  const lines = rowsData.map((r) => {
    const ts = Number(r.recorded_at) || new Date(r.created_at).getTime();
    return [
      `"${formatBD(ts)}"`,
      `"${r.device_id}"`,
      `"${r.device_name || ""}"`,
      r.latitude,
      r.longitude,
      Number(r.speed_kmh || 0).toFixed(1),
      `"${r.movement_type || "STILL"}"`,
      r.accuracy_meters ?? "",
      r.battery_percent ?? ""
    ].join(",");
  });

  const csv = "data:text/csv;charset=utf-8," + [headers.join(","), ...lines].join("\n");
  const a = document.createElement("a");
  a.href = encodeURI(csv);
  a.download = `ORBIT_Location_History_${Date.now()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  showToast(`Exported ${rowsData.length} records to CSV.`);
}

// =========================================================================
// 10. HELPERS & TOAST NOTIFICATIONS
// =========================================================================
function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function startBDClock() {
  const tick = () => {
    const formatted = new Date().toLocaleString("en-GB", {
      timeZone: "Asia/Dhaka",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    });
    setText("bd-clock", `${formatted} (BD)`);
  };
  tick();
  setInterval(tick, 1000);
}

function formatTimeAgo(ts) {
  if (!ts) return "--";
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

function formatBD(ts) {
  if (!ts) return "--";
  return new Date(ts).toLocaleString("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
}

function showToast(msg, isError = false) {
  let host = document.getElementById("orbit-toast-host");
  if (!host) {
    host = document.createElement("div");
    host.id = "orbit-toast-host";
    host.style.cssText = "position:fixed;bottom:20px;right:20px;z-index:9999;display:flex;flex-direction:column;gap:8px;";
    document.body.appendChild(host);
  }
  const item = document.createElement("div");
  item.style.cssText = `padding:9px 14px;border-radius:8px;font-size:12px;font-weight:600;color:#f8fafc;background:${
    isError ? "#7f1d1d" : "#064e3b"
  };border:1px solid ${isError ? "#f87171" : "#34d399"};box-shadow:0 8px 20px rgba(0,0,0,0.45);`;
  item.textContent = msg;
  host.appendChild(item);
  setTimeout(() => item.remove(), 3000);
}

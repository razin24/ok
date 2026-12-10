// =========================================================================
// ORBIT INTELLIGENCE CRM — COMPLETE PRODUCTION APP.JS
// Includes: Supabase Auth/Realtime, OSRM Road-Snapping, Geofence Search,
// Stay-Time Stop Detection, Device Controls, CSV Export & Delete Device
// =========================================================================

const SUPABASE_URL = "https://kmpmwsqljcnbuuttuide.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_0-6LGSWXEdOckKggatevKg_nBrBsEs3";

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    storage: window.sessionStorage
  }
});

// Global State
let allRecords = [];
let allControls = [];
let allGeofences = [];
let allAlerts = [];
let activeDeviceId = null;

// Map & Chart Instances
let liveMap = null;
let fullMap = null;
let geoMap = null;
let liveMarker = null;
let fullMarker = null;
let activeRoutePolyline = null;
let fullRoutePolyline = null;
let geoMarker = null;
let geoCircle = null;
let selectedGeoCoords = [22.70601, 90.37114]; // Default: Barishal
let analyticsChart = null;
let idleTimer = null;

// =========================================================================
// 1. INITIALIZATION & AUTHENTICATION GATE
// =========================================================================
document.addEventListener("DOMContentLoaded", async () => {
  startBDClock();
  setupIdleAutoLock();

  const loginForm = document.getElementById("login-form");
  if (loginForm) {
    loginForm.addEventListener("submit", handleAdminLogin);
  }

  const { data } = await supabaseClient.auth.getSession();
  if (data && data.session) {
    unlockDashboard(data.session.user);
  }
});

async function handleAdminLogin(e) {
  e.preventDefault();
  const emailInput = document.getElementById("admin-email");
  const passInput = document.getElementById("admin-password");
  const errorEl = document.getElementById("login-error");
  const btn = document.getElementById("login-btn");

  const email = emailInput ? emailInput.value.trim() : "";
  const password = passInput ? passInput.value : "";

  if (errorEl) errorEl.classList.add("hidden");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Authenticating...";
  }

  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
    unlockDashboard(data.user);
  } catch (err) {
    if (errorEl) {
      errorEl.textContent = err.message || "Authentication failed.";
      errorEl.classList.remove("hidden");
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Authenticate & Enter CRM";
    }
  }
}

function unlockDashboard(user) {
  const loginScreen = document.getElementById("login-screen");
  const dashboardApp = document.getElementById("dashboard-app");

  if (loginScreen) loginScreen.classList.add("hidden");
  if (dashboardApp) dashboardApp.classList.remove("hidden");

  const emailDisplays = document.querySelectorAll("#logged-user-email, .admin-email-display");
  emailDisplays.forEach((el) => {
    el.textContent = user?.email || "Admin";
  });

  initLiveMap();
  fetchAllData();
  subscribeRealtime();
}

async function logoutAdmin() {
  await supabaseClient.auth.signOut();
  location.reload();
}

function setupIdleAutoLock() {
  const resetTimer = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      const dashboardApp = document.getElementById("dashboard-app");
      if (dashboardApp && !dashboardApp.classList.contains("hidden")) {
        logoutAdmin();
      }
    }, 5 * 60 * 1000); // 5 minutes
  };
  ["mousemove", "keydown", "click", "touchstart"].forEach((evt) =>
    window.addEventListener(evt, resetTimer, { passive: true })
  );
  resetTimer();
}

// =========================================================================
// 2. BD CLOCK & TAB NAVIGATION
// =========================================================================
function startBDClock() {
  const updateClock = () => {
    const now = new Date();
    const formatted = now.toLocaleString("en-GB", {
      timeZone: "Asia/Dhaka",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    });
    const clockEl = document.getElementById("bd-clock");
    if (clockEl) clockEl.textContent = `${formatted} (BD)`;
  };
  updateClock();
  setInterval(updateClock, 1000);
}

function switchTab(tabName, btnEl) {
  document.querySelectorAll(".tab-panel").forEach((panel) => panel.classList.add("hidden"));
  const target = document.getElementById(`tab-${tabName}`);
  if (target) target.classList.remove("hidden");

  if (btnEl) {
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("nav-active"));
    btnEl.classList.add("nav-active");
  }

  if (tabName === "overview" && liveMap) {
    setTimeout(() => liveMap.invalidateSize(), 150);
  }
  if (tabName === "livemap") {
    initFullMap();
    setTimeout(() => {
      if (fullMap) fullMap.invalidateSize();
    }, 150);
  }
  if (tabName === "geofence") {
    initGeofenceMap();
    setTimeout(() => {
      if (geoMap) geoMap.invalidateSize();
    }, 150);
  }
}

// =========================================================================
// 3. DATA FETCHING & SUPABASE REALTIME
// =========================================================================
async function fetchAllData() {
  try {
    const [locRes, ctrlRes, geoRes, alertRes] = await Promise.all([
      supabaseClient
        .from("device_locations")
        .select("*")
        .order("recorded_at", { ascending: false })
        .limit(200),
      supabaseClient.from("device_controls").select("*"),
      supabaseClient.from("geofences").select("*").order("created_at", { ascending: false }),
      supabaseClient
        .from("geofence_alerts")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50)
    ]);

    if (locRes.data) allRecords = locRes.data;
    if (ctrlRes.data) allControls = ctrlRes.data;
    if (geoRes.data) allGeofences = geoRes.data;
    if (alertRes.data) allAlerts = alertRes.data;

    populateDeviceSelector();
    renderDashboard();
  } catch (err) {
    console.error("Data fetch error:", err);
  }
}

function subscribeRealtime() {
  supabaseClient
    .channel("orbit-live-telemetry")
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "device_locations" },
      (payload) => {
        if (payload.new) {
          allRecords.unshift(payload.new);
          if (allRecords.length > 300) allRecords.pop();
          populateDeviceSelector();
          renderDashboard();
        }
      }
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "geofence_alerts" },
      (payload) => {
        if (payload.new) {
          allAlerts.unshift(payload.new);
          renderAlerts();
        }
      }
    )
    .subscribe();
}

function populateDeviceSelector() {
  const selector = document.getElementById("device-selector");
  if (!selector) return;

  const deviceMap = new Map();
  allRecords.forEach((r) => {
    if (r.device_id && !deviceMap.has(r.device_id)) {
      deviceMap.set(r.device_id, r.device_name || r.device_id);
    }
  });

  const previousVal = selector.value;
  selector.innerHTML = `<option value="ALL">All Paired Devices (${deviceMap.size})</option>`;

  deviceMap.forEach((name, id) => {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = `${name} (${id})`;
    selector.appendChild(opt);
  });

  if (previousVal && (previousVal === "ALL" || deviceMap.has(previousVal))) {
    selector.value = previousVal;
  } else if (deviceMap.size > 0 && !activeDeviceId) {
    const firstId = Array.from(deviceMap.keys())[0];
    selector.value = firstId;
    activeDeviceId = firstId;
  }
}

function onDeviceSelected() {
  const selector = document.getElementById("device-selector");
  if (!selector) return;
  activeDeviceId = selector.value === "ALL" ? null : selector.value;
  renderDashboard();
}

// =========================================================================
// 4. RENDER DASHBOARD METRICS, DETAILS & TABLES
// =========================================================================
function renderDashboard() {
  const deviceGroups = new Map();
  allRecords.forEach((r) => {
    if (!deviceGroups.has(r.device_id)) {
      deviceGroups.set(r.device_id, []);
    }
    deviceGroups.get(r.device_id).push(r);
  });

  const totalDevices = deviceGroups.size;
  let onlineCount = 0;
  const nowMs = Date.now();

  deviceGroups.forEach((records) => {
    const latest = records[0];
    const ts = Number(latest.recorded_at) || new Date(latest.created_at).getTime();
    if (nowMs - ts < 10 * 60 * 1000) onlineCount++; // Online if updated within 10 mins
  });

  const offlineCount = Math.max(0, totalDevices - onlineCount);

  setText("stat-total-devices", totalDevices);
  setText("stat-online-devices", onlineCount);
  setText("stat-offline-devices", offlineCount);

  // Pick target device records
  const targetId = activeDeviceId || (totalDevices > 0 ? Array.from(deviceGroups.keys())[0] : null);
  const targetRecords = targetId ? deviceGroups.get(targetId) || [] : [];
  const latestRecord = targetRecords[0] || null;

  if (latestRecord) {
    activeDeviceId = latestRecord.device_id;
    const ts = Number(latestRecord.recorded_at) || new Date(latestRecord.created_at).getTime();
    const isOnline = nowMs - ts < 10 * 60 * 1000;
    const speedVal = Number(latestRecord.speed_kmh || 0).toFixed(1);
    const batteryVal = latestRecord.battery_percent ?? "--";
    const accVal = latestRecord.accuracy_meters ? `±${Math.round(latestRecord.accuracy_meters)} m` : "--";

    setText("stat-speed", `${speedVal} km/h`);
    setText("stat-battery", `${batteryVal}%`);
    const batBar = document.getElementById("stat-battery-bar");
    if (batBar && typeof latestRecord.battery_percent === "number") {
      batBar.style.width = `${Math.min(100, Math.max(0, latestRecord.battery_percent))}%`;
    }
    setText("stat-last-update", formatTimeAgo(ts));

    // Device Details Panel
    setText("detail-device-name", latestRecord.device_name || latestRecord.device_id);
    setText("detail-device-id", `ID: ${latestRecord.device_id}`);
    setText(
      "detail-coords",
      `${Number(latestRecord.latitude).toFixed(5)}, ${Number(latestRecord.longitude).toFixed(5)}`
    );
    setText("detail-accuracy", accVal);
    setText("detail-speed", `${speedVal} km/h`);
    setText("detail-movement-badge", latestRecord.movement_type || "STILL");
    setText("detail-android", latestRecord.android_version || "Android 12+");
    setText("detail-model", latestRecord.device_model || "Android Device");
    setText("detail-network", latestRecord.network_type || "Online");
    setText("detail-permission", latestRecord.location_permission || "Granted");
    setText("detail-last-sync", `Last sync: ${formatTimeAgo(ts)}`);

    const statusBadge = document.getElementById("detail-status-badge");
    if (statusBadge) {
      statusBadge.textContent = isOnline ? "Online" : "Offline";
      statusBadge.className = isOnline
        ? "rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400"
        : "rounded-full bg-rose-500/20 border border-rose-500/40 px-2.5 py-0.5 text-[10px] font-bold text-rose-400";
    }

    const gmapsBtn = document.getElementById("open-google-maps-btn");
    if (gmapsBtn) {
      gmapsBtn.href = `https://www.google.com/maps?q=${latestRecord.latitude},${latestRecord.longitude}`;
    }

    // Sync Remote Control UI state
    const ctrl = allControls.find((c) => c.device_id === latestRecord.device_id);
    if (ctrl) {
      const toggleEl = document.getElementById("ctrl-tracking-enabled");
      const modeEl = document.getElementById("ctrl-tracking-mode");
      if (toggleEl) toggleEl.checked = ctrl.tracking_enabled !== false;
      if (modeEl && ctrl.tracking_mode) modeEl.value = ctrl.tracking_mode;
    }

    // Update Maps with OSRM Road-Snapped Route
    updateMapWithOSRMRoute(liveMap, targetRecords, true);
    if (fullMap) updateMapWithOSRMRoute(fullMap, targetRecords, false);
  }

  renderRecentActivity(targetRecords);
  renderHistoryTable(targetRecords);
  renderStayTimeStops(targetRecords);
  renderAnalyticsChart(targetRecords);
  renderSyncMonitor(deviceGroups);
  renderSavedGeofences();
  renderAlerts();
}

// =========================================================================
// 5. LEAFLET MAPS & OSRM REAL-ROAD ROUTE SNAPPING
// =========================================================================
function createOSMTileLayer() {
  return L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors"
  });
}

function initLiveMap() {
  const container = document.getElementById("live-map");
  if (!container || liveMap) return;

  liveMap = L.map("live-map").setView([22.70601, 90.37114], 15);
  createOSMTileLayer().addTo(liveMap);
}

function initFullMap() {
  const container = document.getElementById("full-live-map");
  if (!container || fullMap) return;

  fullMap = L.map("full-live-map").setView([22.70601, 90.37114], 15);
  createOSMTileLayer().addTo(fullMap);

  const targetRecords = activeDeviceId
    ? allRecords.filter((r) => r.device_id === activeDeviceId)
    : allRecords;
  if (targetRecords.length > 0) {
    updateMapWithOSRMRoute(fullMap, targetRecords, false);
  }
}

/**
 * Chronologically orders GPS records, downsamples to max 80 waypoints,
 * queries the free OSRM Driving API, converts GeoJSON [lng, lat] to [lat, lng],
 * and falls back to straight segments if OSRM fails.
 */
async function getOSRMSnappedCoordinates(records) {
  if (!Array.isArray(records) || records.length < 2) return [];

  // 1. Chronological order (oldest -> newest)
  const sorted = [...records]
    .filter((r) => typeof r.latitude === "number" && typeof r.longitude === "number")
    .sort((a, b) => Number(a.recorded_at || 0) - Number(b.recorded_at || 0));

  if (sorted.length < 2) return [];

  // 2. Remove stationary duplicates (< ~5 meters)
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

  // 3. Downsample to max 80 waypoints while preserving start and end points
  const maxWaypoints = 80;
  let waypoints = filtered;
  if (filtered.length > maxWaypoints) {
    const step = (filtered.length - 1) / (maxWaypoints - 1);
    waypoints = [];
    for (let i = 0; i < maxWaypoints; i++) {
      waypoints.push(filtered[Math.round(i * step)]);
    }
  }

  // 4. Query OSRM Routing API ({lng},{lat})
  const coordString = waypoints
    .map(([lat, lng]) => `${lng.toFixed(6)},${lat.toFixed(6)}`)
    .join(";");

  const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordString}?overview=full&geometries=geojson`;

  try {
    const response = await fetch(osrmUrl);
    if (!response.ok) throw new Error(`OSRM HTTP ${response.status}`);

    const data = await response.json();
    if (
      data.code === "Ok" &&
      Array.isArray(data.routes) &&
      data.routes[0] &&
      data.routes[0].geometry &&
      Array.isArray(data.routes[0].geometry.coordinates)
    ) {
      // Convert GeoJSON [lng, lat] -> Leaflet [lat, lng]
      return data.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    }
  } catch (err) {
    console.warn("OSRM road snapping failed, falling back to straight polyline:", err);
  }

  // 5. Fallback to straight segments
  return waypoints;
}

async function updateMapWithOSRMRoute(mapInstance, records, isOverviewMap) {
  if (!mapInstance || !records || records.length === 0) return;

  const latest = records[0];
  const latestLatLng = [latest.latitude, latest.longitude];

  const pulseIcon = L.divIcon({
    className: "",
    html: '<div class="orbit-pulse-marker"></div>',
    iconSize: [22, 22],
    iconAnchor: [11, 11]
  });

  if (isOverviewMap) {
    if (liveMarker) mapInstance.removeLayer(liveMarker);
    liveMarker = L.marker(latestLatLng, { icon: pulseIcon })
      .addTo(mapInstance)
      .bindPopup(
        `<b>${latest.device_name || latest.device_id}</b><br>Speed: ${Number(latest.speed_kmh || 0).toFixed(1)} km/h<br>Battery: ${latest.battery_percent ?? "--"}%`
      );
  } else {
    if (fullMarker) mapInstance.removeLayer(fullMarker);
    fullMarker = L.marker(latestLatLng, { icon: pulseIcon }).addTo(mapInstance);
  }

  mapInstance.setView(latestLatLng, 15);

  // Snap history route to OpenStreetMap roads
  const snappedRoute = await getOSRMSnappedCoordinates(records);

  if (isOverviewMap && activeRoutePolyline) {
    mapInstance.removeLayer(activeRoutePolyline);
    activeRoutePolyline = null;
  }
  if (!isOverviewMap && fullRoutePolyline) {
    mapInstance.removeLayer(fullRoutePolyline);
    fullRoutePolyline = null;
  }

  if (snappedRoute.length >= 2) {
    const polyline = L.polyline(snappedRoute, {
      color: "#2563EB",
      weight: 4.5,
      opacity: 0.9,
      smoothFactor: 1.2,
      lineJoin: "round",
      lineCap: "round"
    }).addTo(mapInstance);

    if (isOverviewMap) {
      activeRoutePolyline = polyline;
    } else {
      fullRoutePolyline = polyline;
    }
  }
}

// =========================================================================
// 6. REMOTE DEVICE CONTROLS & DELETE DEVICE
// =========================================================================
async function sendRemoteControlUpdate() {
  if (!activeDeviceId) return;

  const trackingEnabled = document.getElementById("ctrl-tracking-enabled")?.checked ?? true;
  const trackingMode = document.getElementById("ctrl-tracking-mode")?.value || "AUTO";

  try {
    const { error } = await supabaseClient.from("device_controls").upsert(
      {
        device_id: activeDeviceId,
        tracking_enabled: trackingEnabled,
        tracking_mode: trackingMode,
        updated_at: new Date().toISOString()
      },
      { onConflict: "device_id" }
    );
    if (error) throw error;
    showControlFeedback("Saved", false);
  } catch (err) {
    showControlFeedback("Sync Error", true);
  }
}

async function triggerForcePing() {
  if (!activeDeviceId) return;
  const btn = document.getElementById("ctrl-ping-btn");
  if (btn) btn.disabled = true;

  try {
    const { error } = await supabaseClient.from("device_controls").upsert(
      {
        device_id: activeDeviceId,
        force_ping: true,
        updated_at: new Date().toISOString()
      },
      { onConflict: "device_id" }
    );
    if (error) throw error;
    showControlFeedback("Ping Sent!", false);
  } catch (err) {
    showControlFeedback("Ping Failed", true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function deleteSelectedDevice() {
  if (!activeDeviceId) {
    alert("Please select a device first.");
    return;
  }

  const confirmed = confirm(
    `WARNING: Permanently delete device "${activeDeviceId}" and all its GPS history, controls, and geofences?`
  );
  if (!confirmed) return;

  const btn = document.getElementById("delete-device-btn");
  if (btn) btn.disabled = true;

  try {
    await Promise.all([
      supabaseClient.from("device_locations").delete().eq("device_id", activeDeviceId),
      supabaseClient.from("device_controls").delete().eq("device_id", activeDeviceId),
      supabaseClient.from("geofences").delete().eq("device_id", activeDeviceId),
      supabaseClient.from("geofence_alerts").delete().eq("device_id", activeDeviceId)
    ]);

    allRecords = allRecords.filter((r) => r.device_id !== activeDeviceId);
    activeDeviceId = null;

    const selector = document.getElementById("device-selector");
    if (selector) selector.value = "ALL";

    await fetchAllData();
    showControlFeedback("Device Deleted", false);
  } catch (err) {
    alert("Delete failed: " + (err.message || err));
  } finally {
    if (btn) btn.disabled = false;
  }
}

function showControlFeedback(msg, isError) {
  const el = document.getElementById("control-feedback");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden", "text-emerald-400", "text-rose-400");
  el.classList.add(isError ? "text-rose-400" : "text-emerald-400");
  setTimeout(() => el.classList.add("hidden"), 3000);
}

// =========================================================================
// 7. GEOFENCE MANAGER & LOCATION SEARCH (NOMINATIM + DIRECT LAT/LNG)
// =========================================================================
function initGeofenceMap() {
  const container = document.getElementById("geofence-map");
  if (!container || geoMap) return;

  geoMap = L.map("geofence-map").setView(selectedGeoCoords, 15);
  createOSMTileLayer().addTo(geoMap);

  const radius = Number(document.getElementById("geo-radius")?.value) || 200;
  geoMarker = L.marker(selectedGeoCoords).addTo(geoMap);
  geoCircle = L.circle(selectedGeoCoords, {
    color: "#22D3EE",
    fillColor: "#06B6D4",
    fillOpacity: 0.2,
    radius: radius
  }).addTo(geoMap);

  geoMap.on("click", (e) => {
    updateGeofenceTarget(e.latlng.lat, e.latlng.lng, "Map Selection");
  });

  const radiusSelect = document.getElementById("geo-radius");
  if (radiusSelect) {
    radiusSelect.addEventListener("change", () => {
      if (geoCircle) geoCircle.setRadius(Number(radiusSelect.value) || 200);
    });
  }
}

function updateGeofenceTarget(lat, lng, label) {
  initGeofenceMap();

  const fixedLat = Number(lat.toFixed(5));
  const fixedLng = Number(lng.toFixed(5));
  const radius = Number(document.getElementById("geo-radius")?.value) || 200;

  selectedGeoCoords = [fixedLat, fixedLng];

  if (geoMap) geoMap.setView(selectedGeoCoords, 16);
  if (geoMarker) geoMarker.setLatLng(selectedGeoCoords);
  if (geoCircle) {
    geoCircle.setLatLng(selectedGeoCoords);
    geoCircle.setRadius(radius);
  }

  setText("geo-selected-coords", `Lat: ${fixedLat}, Lng: ${fixedLng}`);

  const statusEl = document.getElementById("geo-search-status");
  if (statusEl && label) {
    statusEl.classList.remove("hidden", "text-rose-400");
    statusEl.classList.add("text-emerald-400");
    statusEl.textContent = `Selected: ${label} (${fixedLat}, ${fixedLng})`;
  }
}

async function searchGeofenceLocation() {
  const inputEl = document.getElementById("geo-search-input");
  const btnEl = document.getElementById("geo-search-btn");
  const statusEl = document.getElementById("geo-search-status");
  if (!inputEl) return;

  const query = inputEl.value.trim();
  if (!query) return;

  if (statusEl) {
    statusEl.classList.remove("hidden", "text-emerald-400", "text-rose-400");
    statusEl.classList.add("text-cyan-400");
    statusEl.textContent = "Searching location...";
  }
  if (btnEl) btnEl.disabled = true;

  try {
    // Direct Lat, Lng check
    const coordMatch = query.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (coordMatch) {
      const lat = parseFloat(coordMatch[1]);
      const lng = parseFloat(coordMatch[2]);
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        updateGeofenceTarget(lat, lng, "Direct Coordinates");
        return;
      }
    }

    // OpenStreetMap Nominatim Geocoding Search
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`,
      { headers: { "Accept-Language": "en" } }
    );
    if (!response.ok) throw new Error("Geocoding service unavailable");

    const results = await response.json();
    if (!results || results.length === 0) {
      if (statusEl) {
        statusEl.classList.remove("text-cyan-400");
        statusEl.classList.add("text-rose-400");
        statusEl.textContent = "Location not found. Try a more specific area name.";
      }
      return;
    }

    const place = results[0];
    const shortName = place.display_name.split(",").slice(0, 3).join(",");
    updateGeofenceTarget(parseFloat(place.lat), parseFloat(place.lon), shortName);
  } catch (err) {
    if (statusEl) {
      statusEl.classList.remove("text-cyan-400");
      statusEl.classList.add("text-rose-400");
      statusEl.textContent = "Search error: " + (err.message || "Network failure");
    }
  } finally {
    if (btnEl) btnEl.disabled = false;
  }
}

async function saveGeofenceZone() {
  if (!activeDeviceId) {
    alert("Please pair/select a device before creating a geofence.");
    return;
  }

  const name = document.getElementById("geo-name")?.value.trim() || "Target Zone";
  const radius = Number(document.getElementById("geo-radius")?.value) || 200;
  const notifyEnter = document.getElementById("geo-enter")?.checked ?? true;
  const notifyExit = document.getElementById("geo-exit")?.checked ?? true;

  try {
    const { error } = await supabaseClient.from("geofences").insert({
      device_id: activeDeviceId,
      name: name,
      latitude: selectedGeoCoords[0],
      longitude: selectedGeoCoords[1],
      radius_meters: radius,
      notify_enter: notifyEnter,
      notify_exit: notifyExit
    });

    if (error) throw error;
    document.getElementById("geo-name").value = "";
    await fetchAllData();
    alert("Geofence saved successfully.");
  } catch (err) {
    alert("Failed to save geofence: " + err.message);
  }
}

function renderSavedGeofences() {
  const listEl = document.getElementById("saved-geofences-list");
  if (!listEl) return;

  const filtered = activeDeviceId
    ? allGeofences.filter((g) => g.device_id === activeDeviceId)
    : allGeofences;

  if (filtered.length === 0) {
    listEl.innerHTML = '<p class="text-slate-500">No zones saved yet.</p>';
    return;
  }

  listEl.innerHTML = filtered
    .map(
      (g) => `
      <div class="flex items-center justify-between rounded-xl bg-slate-900/90 border border-slate-800 p-2.5">
        <div>
          <p class="font-bold text-white">${escapeHtml(g.name)} (${g.radius_meters}m)</p>
          <p class="text-[10px] font-mono text-cyan-400">${Number(g.latitude).toFixed(5)}, ${Number(g.longitude).toFixed(5)}</p>
        </div>
        <button onclick="deleteGeofenceZone('${g.id}')" class="text-rose-400 hover:text-rose-300 text-xs px-2 py-1">
          Delete
        </button>
      </div>`
    )
    .join("");
}

async function deleteGeofenceZone(zoneId) {
  await supabaseClient.from("geofences").delete().eq("id", zoneId);
  await fetchAllData();
}

// =========================================================================
// 8. STAY-TIME STOP DETECTION (30M RADIUS, >= 10 MINUTES)
// =========================================================================
function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function renderStayTimeStops(records) {
  const overviewEl = document.getElementById("overview-stops-list");
  const fullEl = document.getElementById("full-stops-container");
  const badgeEl = document.getElementById("stops-count-badge");
  const summaryEl = document.getElementById("total-stops-summary");

  if (!records || records.length < 2) {
    if (badgeEl) badgeEl.textContent = "0";
    if (summaryEl) summaryEl.textContent = "0 Stops Recorded";
    return;
  }

  const chronological = [...records].sort(
    (a, b) => Number(a.recorded_at || 0) - Number(b.recorded_at || 0)
  );

  const stops = [];
  let clusterStart = chronological[0];
  let clusterLast = chronological[0];

  for (let i = 1; i < chronological.length; i++) {
    const curr = chronological[i];
    const dist = calculateDistanceMeters(
      clusterStart.latitude,
      clusterStart.longitude,
      curr.latitude,
      curr.longitude
    );

    if (dist <= 30) {
      clusterLast = curr;
    } else {
      const durationMin = Math.round(
        (Number(clusterLast.recorded_at) - Number(clusterStart.recorded_at)) / 60000
      );
      if (durationMin >= 10) {
        stops.push({
          lat: clusterStart.latitude,
          lng: clusterStart.longitude,
          startTs: Number(clusterStart.recorded_at),
          endTs: Number(clusterLast.recorded_at),
          durationMin
        });
      }
      clusterStart = curr;
      clusterLast = curr;
    }
  }

  const lastDurationMin = Math.round(
    (Number(clusterLast.recorded_at) - Number(clusterStart.recorded_at)) / 60000
  );
  if (lastDurationMin >= 10) {
    stops.push({
      lat: clusterStart.latitude,
      lng: clusterStart.longitude,
      startTs: Number(clusterStart.recorded_at),
      endTs: Number(clusterLast.recorded_at),
      durationMin: lastDurationMin
    });
  }

  stops.reverse();

  if (badgeEl) badgeEl.textContent = String(stops.length);
  if (summaryEl) summaryEl.textContent = `${stops.length} Stops Recorded`;

  if (stops.length === 0) {
    if (overviewEl) overviewEl.innerHTML = '<p class="text-slate-500">No stops recorded yet.</p>';
    if (fullEl) {
      fullEl.innerHTML =
        '<div class="rounded-2xl glass-card p-4 text-xs text-slate-500">No stationary stops (&ge;10 min within 30m) detected yet.</div>';
    }
    return;
  }

  if (overviewEl) {
    overviewEl.innerHTML = stops
      .slice(0, 4)
      .map(
        (s) => `
        <div class="flex items-center justify-between rounded-lg bg-slate-900/80 border border-slate-800 px-2.5 py-1.5">
          <div>
            <p class="font-mono font-bold text-white">${formatBDTimeOnly(s.startTs)} – ${formatBDTimeOnly(s.endTs)}</p>
            <p class="text-[10px] font-mono text-slate-400">${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}</p>
          </div>
          <span class="rounded bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">${s.durationMin} min</span>
        </div>`
      )
      .join("");
  }

  if (fullEl) {
    fullEl.innerHTML = stops
      .map(
        (s) => `
        <div class="rounded-2xl glass-card p-4 border border-amber-500/25 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-mono font-bold text-amber-300">${formatBDTimeOnly(s.startTs)} – ${formatBDTimeOnly(s.endTs)}</span>
            <span class="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-bold text-amber-300">${s.durationMin} mins</span>
          </div>
          <p class="text-xs font-mono text-slate-300">Coords: ${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}</p>
          <a href="https://www.google.com/maps?q=${s.lat},${s.lng}" target="_blank"
            class="inline-block text-xs text-cyan-400 hover:underline">View Stop on Google Maps →</a>
        </div>`
      )
      .join("");
  }
}

// =========================================================================
// 9. ACTIVITY STREAM, HISTORY TABLE, CSV EXPORT, CHARTS & ALERTS
// =========================================================================
function renderRecentActivity(records) {
  const listEl = document.getElementById("recent-activity-list");
  if (!listEl) return;

  if (!records || records.length === 0) {
    listEl.innerHTML = '<p class="text-slate-500">Waiting for data...</p>';
    return;
  }

  listEl.innerHTML = records
    .slice(0, 6)
    .map((r) => {
      const ts = Number(r.recorded_at) || new Date(r.created_at).getTime();
      return `
        <div class="flex items-center justify-between rounded-lg bg-slate-900/70 px-2 py-1 border border-slate-800/80">
          <span class="font-mono text-cyan-300">${escapeHtml(r.device_name || r.device_id)} • ${formatBDTimeOnly(ts)}</span>
          <span class="font-mono text-slate-400">${Number(r.speed_kmh || 0).toFixed(1)} km/h</span>
        </div>`;
    })
    .join("");
}

function renderHistoryTable(records) {
  const tbody = document.getElementById("history-table-body");
  if (!tbody) return;

  if (!records || records.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="p-4 text-center text-slate-500">No location records yet.</td></tr>';
    return;
  }

  tbody.innerHTML = records
    .slice(0, 100)
    .map((r) => {
      const ts = Number(r.recorded_at) || new Date(r.created_at).getTime();
      return `
        <tr class="hover:bg-slate-900/60">
          <td class="p-3">${formatBDFull(ts)}</td>
          <td class="p-3 text-cyan-300">${escapeHtml(r.device_name || r.device_id)}</td>
          <td class="p-3">${Number(r.latitude).toFixed(5)}</td>
          <td class="p-3">${Number(r.longitude).toFixed(5)}</td>
          <td class="p-3">${Number(r.speed_kmh || 0).toFixed(1)} km/h</td>
          <td class="p-3">${escapeHtml(r.movement_type || "STILL")}</td>
          <td class="p-3">${r.accuracy_meters ? Math.round(r.accuracy_meters) + " m" : "--"}</td>
          <td class="p-3">${r.battery_percent ?? "--"}%</td>
        </tr>`;
    })
    .join("");
}

function exportHistoryCSV() {
  const records = activeDeviceId
    ? allRecords.filter((r) => r.device_id === activeDeviceId)
    : allRecords;

  if (!records.length) {
    alert("No location records available to export.");
    return;
  }

  const headers = ["Time_BD", "Device_ID", "Device_Name", "Latitude", "Longitude", "Speed_KMH", "Movement", "Accuracy_M", "Battery_Percent"];
  const rows = records.map((r) => {
    const ts = Number(r.recorded_at) || new Date(r.created_at).getTime();
    return [
      `"${formatBDFull(ts)}"`,
      `"${r.device_id}"`,
      `"${r.device_name || ""}"`,
      r.latitude,
      r.longitude,
      Number(r.speed_kmh || 0).toFixed(1),
      `"${r.movement_type || "STILL"}"`,
      r.accuracy_meters || "",
      r.battery_percent || ""
    ].join(",");
  });

  const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows].join("\n");
  const link = document.createElement("a");
  link.setAttribute("href", encodeURI(csvContent));
  link.setAttribute("download", `ORBIT_Location_History_${Date.now()}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function renderAnalyticsChart(records) {
  const canvas = document.getElementById("analytics-chart");
  if (!canvas || !window.Chart) return;

  const hourlyCounts = new Array(24).fill(0);
  const now = Date.now();
  (records || []).forEach((r) => {
    const ts = Number(r.recorded_at) || new Date(r.created_at).getTime();
    if (now - ts <= 24 * 60 * 60 * 1000) {
      const hr = new Date(ts).getHours();
      hourlyCounts[hr]++;
    }
  });

  if (analyticsChart) analyticsChart.destroy();
  analyticsChart = new Chart(canvas, {
    type: "bar",
    data: {
      labels: hourlyCounts.map((_, i) => `${i}h`),
      datasets: [
        {
          data: hourlyCounts,
          backgroundColor: "rgba(34, 211, 238, 0.55)",
          borderRadius: 3
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { display: false },
        y: { display: true, ticks: { color: "#64748b", font: { size: 9 } }, grid: { color: "rgba(30,41,59,0.5)" } }
      }
    }
  });
}

function renderSyncMonitor(deviceGroups) {
  const tbody = document.getElementById("sync-monitor-body");
  if (!tbody) return;

  if (deviceGroups.size === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="p-4 text-center text-slate-500">No devices yet.</td></tr>';
    return;
  }

  const now = Date.now();
  let html = "";
  deviceGroups.forEach((records, id) => {
    const latest = records[0];
    const ts = Number(latest.recorded_at) || new Date(latest.created_at).getTime();
    const online = now - ts < 10 * 60 * 1000;
    html += `
      <tr>
        <td class="p-3 text-white font-semibold">${escapeHtml(latest.device_name || id)} (${id})</td>
        <td class="p-3 ${online ? "text-emerald-400" : "text-rose-400"}">${online ? "Online" : "Offline"}</td>
        <td class="p-3">${formatTimeAgo(ts)}</td>
        <td class="p-3">${records.length}</td>
        <td class="p-3">${latest.battery_percent ?? "--"}%</td>
      </tr>`;
  });
  tbody.innerHTML = html;
}

function renderAlerts() {
  const listEl = document.getElementById("alerts-feed-list");
  const badgeEl = document.getElementById("alert-badge");
  if (!listEl) return;

  if (badgeEl) {
    badgeEl.textContent = String(allAlerts.length);
    if (allAlerts.length > 0) badgeEl.classList.remove("hidden");
  }

  if (allAlerts.length === 0) {
    listEl.innerHTML = '<p class="text-slate-500">No geofence alerts yet.</p>';
    return;
  }

  listEl.innerHTML = allAlerts
    .map(
      (a) => `
      <div class="rounded-xl bg-slate-900/80 border border-amber-500/30 p-3 flex items-center justify-between">
        <div>
          <p class="font-bold text-amber-300">${escapeHtml(a.event_type || "ALERT")}: ${escapeHtml(a.zone_name || "Geofence")}</p>
          <p class="text-[11px] text-slate-400">Device: ${escapeHtml(a.device_id || "")}</p>
        </div>
        <span class="text-[11px] font-mono text-slate-400">${formatBDFull(new Date(a.created_at).getTime())}</span>
      </div>`
    )
    .join("");
}

// =========================================================================
// 10. FORMATTING & UTILITY HELPERS
// =========================================================================
function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatTimeAgo(ts) {
  if (!ts) return "--";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function formatBDTimeOnly(ts) {
  return new Date(ts).toLocaleTimeString("en-US", {
    timeZone: "Asia/Dhaka",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
}

function formatBDFull(ts) {
  return new Date(ts).toLocaleString("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
}

// Auto-refresh fallback every 30 seconds
setInterval(() => {
  const dashboardApp = document.getElementById("dashboard-app");
  if (dashboardApp && !dashboardApp.classList.contains("hidden")) {
    fetchAllData();
  }
}, 30000);

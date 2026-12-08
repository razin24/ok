// =========================================================================
// ORBIT Intelligence — Production Supabase Client & Realtime CRM Controller
// =========================================================================

const SUPABASE_ANON_KEY = "sb_publishable_0-6LGSWXEdOckKggatevKg_nBrBsEs3";
let supabaseClient = null;

let allRecords = [];
let geofenceList = [];
let alertList = [];
let activeDeviceId = null;

let mainMap, miniMap, geoMap;
let mainMarker, accuracyCircle, routePolyline, geoMarker, geoCircle;
let selectedGeoCoords = [23.8103, 90.4125];
let analyticsChart = null;
let idleTimer = null;

// Pre-fill saved Supabase URL if previously entered
const savedUrl = sessionStorage.getItem("orbit_supabase_url");
if (savedUrl) {
  document.getElementById("supabase-url-input").value = savedUrl;
}

function initSupabase(url) {
  supabaseClient = window.supabase.createClient(url, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,
      storage: window.sessionStorage
    }
  });
}

// =========================================================================
// 1. AUTHENTICATION & 5-MINUTE IDLE AUTO-LOCK
// =========================================================================
window.addEventListener("DOMContentLoaded", async () => {
  if (savedUrl) {
    initSupabase(savedUrl);
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (session) {
      unlockDashboard(session.user.email);
    }
  }
});

document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const url = document.getElementById("supabase-url-input").value.trim().replace(/\/$/, "");
  const email = document.getElementById("admin-email").value.trim();
  const password = document.getElementById("admin-password").value;
  const errBox = document.getElementById("login-error");
  const btn = document.getElementById("login-btn");

  errBox.classList.add("hidden");
  btn.innerText = "Connecting & Authenticating...";

  try {
    sessionStorage.setItem("orbit_supabase_url", url);
    initSupabase(url);

    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;

    unlockDashboard(data.user.email);
  } catch (err) {
    errBox.innerText = "Access Denied: " + (err.message || "Failed to connect");
    errBox.classList.remove("hidden");
    btn.innerHTML = '<i class="fa-solid fa-shield-halved mr-2"></i> Authenticate & Enter CRM';
  }
});

function unlockDashboard(email) {
  document.getElementById("login-screen").classList.add("hidden");
  document.getElementById("dashboard-app").classList.remove("hidden");
  document.getElementById("logged-user-email").innerText = email;

  initMaps();
  initChart();
  fetchAllData();
  subscribeRealtime();
  resetIdleTimer();
}

async function logoutAdmin() {
  if (supabaseClient) await supabaseClient.auth.signOut();
  sessionStorage.removeItem("orbit_supabase_url");
  location.reload();
}

function resetIdleTimer() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    alert("Session locked due to 5 minutes of inactivity.");
    logoutAdmin();
  }, 5 * 60 * 1000);
}
["mousemove", "keydown", "click"].forEach((evt) => document.addEventListener(evt, resetIdleTimer));

// Live BD Clock
setInterval(() => {
  const now = new Date().toLocaleString("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit"
  });
  document.getElementById("bd-clock").innerText = now + " (BD)";
}, 1000);

// =========================================================================
// 2. TAB NAVIGATION
// =========================================================================
function switchTab(tabName, btnEl) {
  document.querySelectorAll(".tab-panel").forEach((el) => el.classList.add("hidden"));
  document.getElementById("tab-" + tabName).classList.remove("hidden");

  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.classList.remove("nav-active");
    b.classList.add("text-slate-400");
  });
  if (btnEl) {
    btnEl.classList.add("nav-active");
    btnEl.classList.remove("text-slate-400");
  }

  if (tabName === "overview" && mainMap) {
    setTimeout(() => { mainMap.invalidateSize(); miniMap.invalidateSize(); }, 150);
  }
  if (tabName === "geofence") {
    initGeofenceMap();
    setTimeout(() => geoMap.invalidateSize(), 150);
  }
}

// =========================================================================
// 3. SATELLITE MAPS & ANALYTICS CHART
// =========================================================================
function initMaps() {
  if (mainMap) return;
  const center = [23.8103, 90.4125];

  mainMap = L.map("live-map").setView(center, 14);
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    attribution: "Esri Satellite"
  }).addTo(mainMap);

  const pulseIcon = L.divIcon({ className: "orbit-pulse-marker", iconSize: [20, 20] });
  mainMarker = L.marker(center, { icon: pulseIcon }).addTo(mainMap);
  accuracyCircle = L.circle(center, { radius: 15, color: "#22D3EE", fillColor: "#06B6D4", fillOpacity: 0.18 }).addTo(mainMap);

  miniMap = L.map("route-mini-map", { zoomControl: false }).setView(center, 13);
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}").addTo(miniMap);
  routePolyline = L.polyline([], { color: "#22D3EE", weight: 3 }).addTo(miniMap);
}

function initGeofenceMap() {
  if (geoMap) return;
  geoMap = L.map("geofence-map").setView(selectedGeoCoords, 15);
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    attribution: "Esri Satellite"
  }).addTo(geoMap);

  geoMarker = L.marker(selectedGeoCoords).addTo(geoMap);
  geoCircle = L.circle(selectedGeoCoords, { radius: 200, color: "#22D3EE", fillOpacity: 0.2 }).addTo(geoMap);

  geoMap.on("click", (e) => {
    selectedGeoCoords = [Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5))];
    geoMarker.setLatLng(selectedGeoCoords);
    geoCircle.setLatLng(selectedGeoCoords);
    geoCircle.setRadius(Number(document.getElementById("geo-radius").value));
    document.getElementById("geo-selected-coords").innerText = `Lat: ${selectedGeoCoords[0]}, Lng: ${selectedGeoCoords[1]}`;
  });

  document.getElementById("geo-radius").addEventListener("change", (e) => {
    if (geoCircle) geoCircle.setRadius(Number(e.target.value));
  });
}

function initChart() {
  if (analyticsChart) return;
  const ctx = document.getElementById("analytics-chart").getContext("2d");
  analyticsChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels: ["00h", "04h", "08h", "12h", "16h", "20h"],
      datasets: [{
        label: "Pings",
        data: [0, 0, 0, 0, 0, 0],
        backgroundColor: "#06B6D4",
        borderRadius: 4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: "#94A3B8", font: { size: 9 } }, grid: { display: false } },
        y: { ticks: { color: "#94A3B8", font: { size: 9 } }, grid: { color: "rgba(255,255,255,0.05)" } }
      }
    }
  });
}

// =========================================================================
// 4. FETCH & REALTIME SUBSCRIPTIONS (NO DEMO DATA)
// =========================================================================
async function fetchAllData() {
  if (!supabaseClient) return;

  const [locRes, geoRes, alertRes] = await Promise.all([
    supabaseClient.from("device_locations").select("*").order("recorded_at", { ascending: false }).limit(150),
    supabaseClient.from("geofences").select("*").order("created_at", { ascending: false }),
    supabaseClient.from("geofence_alerts").select("*").order("created_at", { ascending: false }).limit(50)
  ]);

  if (!locRes.error && locRes.data) {
    allRecords = locRes.data;
    populateDeviceDropdown(allRecords);
    renderOverview();
    renderHistoryTable();
  }
  if (!geoRes.error && geoRes.data) {
    geofenceList = geoRes.data;
    renderGeofencesList();
  }
  if (!alertRes.error && alertRes.data) {
    alertList = alertRes.data;
    renderAlertsList();
  }
}

function subscribeRealtime() {
  supabaseClient
    .channel("orbit_live_channel")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "device_locations" }, (payload) => {
      allRecords.unshift(payload.new);
      populateDeviceDropdown(allRecords);
      renderOverview();
      renderHistoryTable();
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "geofence_alerts" }, (payload) => {
      alertList.unshift(payload.new);
      renderAlertsList();
      const badge = document.getElementById("alert-badge");
      badge.innerText = alertList.length;
      badge.classList.remove("hidden");
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "device_controls" }, (payload) => {
      if (payload.new && payload.new.device_id === activeDeviceId) {
        document.getElementById("ctrl-tracking-enabled").checked = payload.new.tracking_enabled;
        document.getElementById("ctrl-tracking-mode").value = payload.new.tracking_mode || "AUTO";
      }
    })
    .subscribe();
}

function populateDeviceDropdown(records) {
  const select = document.getElementById("device-selector");
  const currentVal = select.value;
  const uniqueDevices = new Map();
  records.forEach((r) => {
    if (!uniqueDevices.has(r.device_id)) uniqueDevices.set(r.device_id, r.device_name || r.device_id);
  });

  select.innerHTML = `<option value="ALL">All Paired Devices (${uniqueDevices.size})</option>`;
  uniqueDevices.forEach((name, id) => {
    const opt = document.createElement("option");
    opt.value = id;
    opt.innerText = `${name} (${id})`;
    select.appendChild(opt);
  });
  if ([...uniqueDevices.keys()].includes(currentVal)) select.value = currentVal;
}

function onDeviceSelected() {
  renderOverview();
}

function renderOverview() {
  const selectedId = document.getElementById("device-selector").value;
  const filtered = selectedId === "ALL" ? allRecords : allRecords.filter((r) => r.device_id === selectedId);
  if (filtered.length === 0) return;

  const latest = filtered[0];
  if (activeDeviceId !== latest.device_id) {
    activeDeviceId = latest.device_id;
    loadDeviceControlState(activeDeviceId);
  }

  const uniqueIds = [...new Set(allRecords.map((r) => r.device_id))];
  const isOnline = (Date.now() - Number(latest.recorded_at)) < 5 * 60 * 1000;

  document.getElementById("stat-total-devices").innerText = uniqueIds.length;
  document.getElementById("stat-online-devices").innerText = isOnline ? 1 : 0;
  document.getElementById("stat-offline-devices").innerText = isOnline ? 0 : 1;
  document.getElementById("stat-gps-active").innerText = isOnline ? "Active" : "Idle";
  document.getElementById("stat-battery").innerText = (latest.battery_percent ?? 0) + "%";
  document.getElementById("stat-battery-bar").style.width = (latest.battery_percent ?? 0) + "%";

  const minsAgo = Math.max(0, Math.floor((Date.now() - Number(latest.recorded_at)) / 60000));
  document.getElementById("stat-last-update").innerText = minsAgo === 0 ? "Just now" : `${minsAgo}m ago`;

  document.getElementById("detail-device-name").innerText = latest.device_name || "ORBIT Device";
  document.getElementById("detail-device-id").innerText = "ID: " + latest.device_id;
  document.getElementById("detail-coords").innerText = `${latest.latitude.toFixed(5)}, ${latest.longitude.toFixed(5)}`;
  document.getElementById("detail-accuracy").innerText = `±${Math.round(latest.accuracy_meters || 5)} m`;
  document.getElementById("detail-status-badge").innerText = isOnline ? "● Online" : "● Offline";
  document.getElementById("detail-status-badge").className = isOnline
    ? "rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-400"
    : "rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] text-rose-400";
  document.getElementById("open-google-maps-btn").href = `https://www.google.com/maps?q=${latest.latitude},${latest.longitude}`;

  const latLng = [latest.latitude, latest.longitude];
  mainMap.setView(latLng, 16);
  mainMarker.setLatLng(latLng).bindPopup(`<b>${latest.device_name || latest.device_id}</b><br>${latest.latitude.toFixed(5)}, ${latest.longitude.toFixed(5)}`);
  accuracyCircle.setLatLng(latLng).setRadius(latest.accuracy_meters || 15);

  const pathCoords = filtered.slice(0, 30).map((r) => [r.latitude, r.longitude]);
  routePolyline.setLatLngs(pathCoords);
  if (pathCoords.length > 0) miniMap.fitBounds(routePolyline.getBounds(), { padding: [15, 15] });

  // Update 24h Chart buckets from real data
  const buckets = [0, 0, 0, 0, 0, 0];
  filtered.forEach((r) => {
    const hr = new Date(Number(r.recorded_at)).getHours();
    buckets[Math.floor(hr / 4)]++;
  });
  analyticsChart.data.datasets[0].data = buckets;
  analyticsChart.update();

  document.getElementById("recent-activity-list").innerHTML = filtered.slice(0, 10).map((item) => {
    const t = new Date(Number(item.recorded_at)).toLocaleTimeString("en-US", { timeZone: "Asia/Dhaka" });
    return `<div class="border-l-2 border-cyan-400 pl-2.5 py-0.5"><p class="text-slate-200 font-medium">${item.device_name || item.device_id} • ${item.latitude.toFixed(4)}, ${item.longitude.toFixed(4)}</p><p class="text-[10px] text-slate-400">${t} • Battery ${item.battery_percent ?? "--"}%</p></div>`;
  }).join("");
}

// =========================================================================
// 5. REMOTE DEVICE CONTROLS (`device_controls`)
// =========================================================================
async function loadDeviceControlState(deviceId) {
  const { data } = await supabaseClient.from("device_controls").select("*").eq("device_id", deviceId).maybeSingle();
  if (data) {
    document.getElementById("ctrl-tracking-enabled").checked = data.tracking_enabled;
    document.getElementById("ctrl-tracking-mode").value = data.tracking_mode || "AUTO";
    document.getElementById("tracking-toggle-sub").innerText = data.tracking_enabled ? "Active • Streaming GPS" : "Paused by Admin";
  }
}

async function sendRemoteControlUpdate() {
  if (!activeDeviceId) return showControlFeedback("No device paired", true);
  const enabled = document.getElementById("ctrl-tracking-enabled").checked;
  const mode = document.getElementById("ctrl-tracking-mode").value;
  document.getElementById("tracking-toggle-sub").innerText = enabled ? "Active • Streaming GPS" : "Paused by Admin";

  const { error } = await supabaseClient.from("device_controls").upsert({
    device_id: activeDeviceId,
    tracking_enabled: enabled,
    tracking_mode: mode,
    updated_at: new Date().toISOString()
  }, { onConflict: "device_id" });

  showControlFeedback(error ? error.message : `Saved (${enabled ? "ON" : "OFF"} • ${mode})`, !!error);
}

async function triggerForcePing() {
  if (!activeDeviceId) return showControlFeedback("No device paired", true);
  const { error } = await supabaseClient.from("device_controls").upsert({
    device_id: activeDeviceId,
    tracking_enabled: document.getElementById("ctrl-tracking-enabled").checked,
    tracking_mode: document.getElementById("ctrl-tracking-mode").value,
    force_ping: true,
    updated_at: new Date().toISOString()
  }, { onConflict: "device_id" });

  showControlFeedback(error ? error.message : "Ping Command Sent!", !!error);
}

function showControlFeedback(msg, isError) {
  const el = document.getElementById("control-feedback");
  el.classList.remove("hidden", "text-emerald-400", "text-rose-400");
  el.classList.add(isError ? "text-rose-400" : "text-emerald-400");
  el.innerText = msg;
  setTimeout(() => el.classList.add("hidden"), 3000);
}

// =========================================================================
// 6. GEOFENCE MANAGER & HISTORY EXPORT
// =========================================================================
async function saveGeofenceZone() {
  const name = document.getElementById("geo-name").value.trim();
  const radius = Number(document.getElementById("geo-radius").value);
  const notifyEnter = document.getElementById("geo-enter").checked;
  const notifyExit = document.getElementById("geo-exit").checked;
  const targetDevice = activeDeviceId || "ORB-01";

  if (!name) return alert("Please enter a zone name.");

  const { error } = await supabaseClient.from("geofences").insert({
    device_id: targetDevice,
    name: name,
    latitude: selectedGeoCoords[0],
    longitude: selectedGeoCoords[1],
    radius_meters: radius,
    notify_enter: notifyEnter,
    notify_exit: notifyExit
  });

  if (error) return alert("Error saving zone: " + error.message);
  document.getElementById("geo-name").value = "";
  fetchAllData();
}

async function deleteGeofence(id) {
  await supabaseClient.from("geofences").delete().eq("id", id);
  fetchAllData();
}

function renderGeofencesList() {
  const container = document.getElementById("saved-geofences-list");
  if (geofenceList.length === 0) {
    container.innerHTML = '<p class="text-slate-500">No zones saved yet.</p>';
    return;
  }
  container.innerHTML = geofenceList.map((z) => `
    <div class="flex items-center justify-between rounded-xl bg-slate-900 border border-slate-800 p-2.5">
      <div>
        <p class="font-bold text-white">${z.name} (${z.radius_meters}m)</p>
        <p class="text-[10px] text-slate-400 font-mono">${z.latitude}, ${z.longitude}</p>
      </div>
      <button onclick="deleteGeofence('${z.id}')" class="text-rose-400 hover:text-rose-300 px-2"><i class="fa-solid fa-trash"></i></button>
    </div>
  `).join("");
}

function renderAlertsList() {
  const container = document.getElementById("alerts-feed-list");
  if (alertList.length === 0) return;
  container.innerHTML = alertList.map((a) => `
    <div class="flex items-center justify-between rounded-xl bg-slate-900/90 border border-slate-800 p-3">
      <div>
        <span class="rounded-full px-2 py-0.5 text-[10px] font-bold ${a.event_type === "ENTERED" ? "bg-emerald-500/20 text-emerald-400" : "bg-amber-500/20 text-amber-400"}">${a.event_type}</span>
        <span class="font-semibold text-white ml-2">${a.device_name || a.device_id}</span>
        <span class="text-slate-400"> ${a.event_type === "ENTERED" ? "entered" : "exited"} </span>
        <span class="text-cyan-400 font-semibold">${a.geofence_name}</span>
      </div>
      <span class="text-[10px] text-slate-400 font-mono">${new Date(a.created_at).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" })}</span>
    </div>
  `).join("");
}

function renderHistoryTable() {
  const tbody = document.getElementById("history-table-body");
  if (allRecords.length === 0) return;
  tbody.innerHTML = allRecords.slice(0, 60).map((r) => `
    <tr class="hover:bg-slate-900/60">
      <td class="p-3 font-mono">${new Date(Number(r.recorded_at)).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" })}</td>
      <td class="p-3 font-semibold text-cyan-300">${r.device_name || r.device_id}</td>
      <td class="p-3 font-mono">${r.latitude.toFixed(5)}</td>
      <td class="p-3 font-mono">${r.longitude.toFixed(5)}</td>
      <td class="p-3">±${Math.round(r.accuracy_meters || 5)}m</td>
      <td class="p-3">${r.battery_percent ?? "--"}%</td>
    </tr>
  `).join("");
}

function exportHistoryCSV() {
  if (allRecords.length === 0) return alert("No records to export.");
  const headers = ["recorded_at,device_id,device_name,latitude,longitude,accuracy_meters,battery_percent"];
  const rows = allRecords.map((r) => `${r.recorded_at},${r.device_id},"${r.device_name || ""}",${r.latitude},${r.longitude},${r.accuracy_meters || ""},${r.battery_percent || ""}`);
  const blob = new Blob([headers.concat(rows).join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `orbit_location_history_${Date.now()}.csv`;
  a.click();
}

setInterval(fetchAllData, 30000);

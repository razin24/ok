// =========================================================================
// extras.js : UI features layered on top of app.js (app.js stays unchanged)
// Load order in index.html: app.js, then extras.js
// =========================================================================
(function () {
  const $ = (id) => document.getElementById(id);
  const BD = "Asia/Dhaka", ONLINE_MS = 5 * 60 * 1000, DAY = 864e5;
  let routeMap, routeLayer;

  const ago = (ms) => {
    const m = Math.max(0, Math.floor((Date.now() - ms) / 60000));
    if (m < 1) return "just now";
    if (m < 60) return m + " min ago";
    const h = Math.floor(m / 60);
    return h < 24 ? h + " h ago" : Math.floor(h / 24) + " d ago";
  };
  const selected = () => {
    const id = $("device-selector").value;
    return id === "ALL" ? allRecords : allRecords.filter((r) => r.device_id === id);
  };
  const hourLabel = (h) => { h = h % 24; return h === 0 ? "12AM" : h < 12 ? h + "AM" : h === 12 ? "12PM" : (h - 12) + "PM"; };
  const latestPerDevice = () => {
    const m = new Map();
    allRecords.forEach((r) => {
      const c = m.get(r.device_id);
      if (!c || Number(r.recorded_at) > Number(c.recorded_at)) m.set(r.device_id, r);
    });
    return m;
  };
  const tile = () => L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { attribution: "Esri" });

  // ---------------- main render ----------------
  function renderExtras() {
    if (!allRecords.length) return;
    const latest = latestPerDevice();
    const total = latest.size;
    let on = 0;
    latest.forEach((r) => { if (Date.now() - Number(r.recorded_at) < ONLINE_MS) on++; });
    $("stat-total-devices").innerText = total;
    $("stat-online-devices").innerText = on;
    $("stat-offline-devices").innerText = total - on;
    $("stat-online-pct").innerText = total ? Math.round((on / total) * 100) + "% online" : "--";
    $("stat-offline-pct").innerText = total ? Math.round(((total - on) / total) * 100) + "% offline" : "--";

    const list = selected();
    if (!list.length) return;
    const l = list[0], t = Number(l.recorded_at), isOn = Date.now() - t < ONLINE_MS;

    $("stat-gps").innerText = isOn ? "Yes" : "No";
    $("stat-last-time").innerText = new Date(t).toLocaleTimeString("en-GB", { timeZone: BD });
    $("dt-android").innerText = l.android_version || "--";
    $("dt-model").innerText = l.device_model || l.model || "--";
    $("dt-network").innerText = l.network_type || l.network || "--";
    $("dt-perm").innerText = "Granted";
    $("dt-sync").innerText = ago(t);

    drawChart(list);
    drawRoute(list);
    drawActivity(list);
    drawReports(list);
    drawSync(latest);
    drawSettings();
    $("profile-email").innerText = $("logged-user-email").innerText;
  }

  function drawChart(list) {
    if (!analyticsChart) return;
    const b = new Array(24).fill(0);
    list.forEach((r) => {
      if (Date.now() - Number(r.recorded_at) > DAY) return;
      const h = Number(new Date(Number(r.recorded_at)).toLocaleString("en-GB", { timeZone: BD, hour: "2-digit", hour12: false })) % 24;
      b[h]++;
    });
    analyticsChart.data.labels = b.map((_, h) => hourLabel(h));
    const ds = analyticsChart.data.datasets[0];
    ds.data = b; ds.backgroundColor = "#2f7df6"; ds.borderRadius = 3;
    analyticsChart.options.scales.x.ticks.maxTicksLimit = 7;
    analyticsChart.options.scales.x.ticks.autoSkip = true;
    analyticsChart.update();
    const max = Math.max(...b), p = b.indexOf(max);
    $("peak-label").innerText = max ? `Peak: ${hourLabel(p)} – ${hourLabel(p + 1)}` : "Peak: --";
  }

  function drawRoute(list) {
    if (!$("route-map").offsetParent) return; // overview hidden
    if (!routeMap) {
      routeMap = L.map("route-map", { zoomControl: false, attributionControl: false, dragging: true });
      tile().addTo(routeMap);
      routeLayer = L.layerGroup().addTo(routeMap);
    }
    routeMap.invalidateSize();
    routeLayer.clearLayers();
    const pts = list.filter((r) => Date.now() - Number(r.recorded_at) <= DAY).reverse().map((r) => [r.latitude, r.longitude]);
    if (!pts.length) { routeMap.setView([23.8103, 90.4125], 12); return; }
    L.polyline(pts, { color: "#3b82f6", weight: 4, opacity: 0.95 }).addTo(routeLayer);
    L.circleMarker(pts[0], { radius: 7, color: "#fff", weight: 2, fillColor: "#22c55e", fillOpacity: 1 }).addTo(routeLayer);
    L.circleMarker(pts[pts.length - 1], { radius: 7, color: "#fff", weight: 2, fillColor: "#ef4444", fillOpacity: 1 }).addTo(routeLayer);
    routeMap.fitBounds(L.latLngBounds(pts), { padding: [20, 20], maxZoom: 17 });
  }

  function drawActivity(list) {
    const items = [];
    list.slice(0, 3).forEach((r) => items.push({
      t: Number(r.recorded_at), icon: "fa-location-dot", c: "#34d399",
      title: "Location Updated", sub: `${ago(Number(r.recorded_at))} – ${r.latitude.toFixed(4)}, ${r.longitude.toFixed(4)}`
    }));
    alertList.slice(0, 3).forEach((a) => {
      const t = new Date(a.created_at).getTime();
      items.push({ t, icon: "fa-bookmark", c: "#fb923c",
        title: a.event_type === "ENTERED" ? "Geofence Entered" : "Geofence Exited", sub: `${ago(t)} – ${a.geofence_name}` });
    });
    if (detectedStops.length) {
      const s = detectedStops[0];
      items.push({ t: s.endMs, icon: "fa-hourglass-half", c: "#fbbf24", title: "Stay Detected", sub: `${ago(s.endMs)} – ${formatDuration(s.durationMs)}` });
    }
    items.sort((a, b) => b.t - a.t);
    $("recent-activity-list").innerHTML = items.slice(0, 6).map((i) => `
      <div class="tl-item">
        <span class="tl-dot" style="color:${i.c};border-color:${i.c};background:${i.c}22"><i class="fa-solid ${i.icon}"></i></span>
        <div class="min-w-0"><p class="tl-t">${i.title}</p><p class="tl-s">${i.sub}</p></div>
      </div>`).join("") || '<p class="text-slate-500 text-xs">No activity yet.</p>';
  }

  function drawReports(list) {
    const chron = [...list].sort((a, b) => Number(a.recorded_at) - Number(b.recorded_at));
    let dist = 0;
    for (let i = 1; i < chron.length; i++) dist += haversineMeters(chron[i - 1].latitude, chron[i - 1].longitude, chron[i].latitude, chron[i].longitude);
    const avg = list.length ? list.reduce((s, r) => s + Number(r.speed_kmh || 0), 0) / list.length : 0;
    const cards = [
      ["fa-location-dot", "Location pings", list.length, "#22d3ee"],
      ["fa-route", "Distance travelled", (dist / 1000).toFixed(2) + " km", "#3b82f6"],
      ["fa-gauge-high", "Average speed", avg.toFixed(1) + " km/h", "#a855f7"],
      ["fa-hourglass-half", "Stops (10+ min)", detectedStops.length, "#f59e0b"],
      ["fa-bookmark", "Geofence zones", geofenceList.length, "#10b981"],
      ["fa-bell", "Geofence alerts", alertList.length, "#f43f5e"]
    ];
    $("reports-grid").innerHTML = cards.map((c) => `
      <div class="hud-card p-4 flex items-center gap-3">
        <i class="fa-solid ${c[0]} text-2xl" style="color:${c[3]}"></i>
        <div><p class="text-[11px] text-slate-400">${c[1]}</p><p class="text-xl font-bold text-white">${c[2]}</p></div>
      </div>`).join("");
  }

  function drawSync(latest) {
    const rows = [];
    latest.forEach((r, id) => {
      const t = Number(r.recorded_at), on = Date.now() - t < ONLINE_MS;
      const n = allRecords.filter((x) => x.device_id === id).length;
      rows.push(`<tr><td class="p-3 font-semibold text-cyan-300">${r.device_name || id}</td>
        <td class="p-3"><span class="${on ? "text-emerald-400" : "text-rose-400"}">● ${on ? "Online" : "Offline"}</span></td>
        <td class="p-3">${ago(t)}</td><td class="p-3">${n}</td><td class="p-3">${r.battery_percent ?? "--"}%</td></tr>`);
    });
    $("sync-body").innerHTML = rows.join("") || '<tr><td colspan="5" class="p-4 text-center text-slate-500">No devices yet.</td></tr>';
  }

  function drawSettings() {
    const rows = [
      ["Auto refresh", "Every 30 seconds"],
      ["Session auto-lock", "After 5 minutes of inactivity"],
      ["Time zone", "Asia/Dhaka (BD time)"],
      ["Online threshold", "Last update within 5 minutes"],
      ["Backend", new URL(SUPABASE_URL).host]
    ];
    $("settings-list").innerHTML = rows.map((r) => `<div class="flex justify-between gap-4 py-2.5"><span class="text-slate-400">${r[0]}</span><span class="text-slate-100 text-right">${r[1]}</span></div>`).join("");
  }

  // ---------------- wrap app.js functions ----------------
  const _renderOverview = renderOverview;
  renderOverview = function () { _renderOverview(); renderExtras(); };

  const _renderAlerts = renderAlertsList;
  renderAlertsList = function () {
    _renderAlerts();
    ["alert-badge", "bell-badge"].forEach((id) => {
      const el = $(id);
      el.innerText = alertList.length;
      el.classList.toggle("hidden", alertList.length === 0);
    });
  };

  const _switchTab = switchTab;
  switchTab = function (name, btn) {
    _switchTab(name, btn);
    window.scrollTo({ top: 0 });
    if (name === "overview") setTimeout(renderExtras, 200);
    else renderExtras();
  };

  // ---------------- new UI actions ----------------
  window.goLive = function (btn) {
    switchTab("overview", btn);
    setTimeout(() => $("live-card").scrollIntoView({ behavior: "smooth", block: "start" }), 250);
  };
  window.mapLocate = function () {
    const l = selected()[0];
    if (l && mainMap) mainMap.setView([l.latitude, l.longitude], 17);
  };
  window.mapFullscreen = function () {
    const w = $("map-wrap");
    if (document.fullscreenElement) document.exitFullscreen();
    else if (w.requestFullscreen) w.requestFullscreen();
  };
  document.addEventListener("fullscreenchange", () => setTimeout(() => mainMap && mainMap.invalidateSize(), 200));
  window.addEventListener("resize", () => { if (mainMap) mainMap.invalidateSize(); if (routeMap) routeMap.invalidateSize(); });

  $("global-search").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const q = e.target.value.trim().toLowerCase();
    if (!q) return;
    const sel = $("device-selector");
    const opt = [...sel.options].find((o) => o.value !== "ALL" && o.text.toLowerCase().includes(q));
    if (opt) { sel.value = opt.value; onDeviceSelected(); e.target.value = ""; }
  });
})();

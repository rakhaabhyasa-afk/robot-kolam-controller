// Controller Mobile Robot — klien MQTT murni di browser (tanpa server perantara).
// Protokol HARUS sama persis dengan firmware ESP32 (mobile_robot_controller.ino):
//   - topic perintah : mf/<deviceId>/cmd    (browser -> publish, ESP32 -> subscribe)
//   - topic status   : mf/<deviceId>/status (ESP32 -> publish, browser -> subscribe)
//   - payload cmd    : { "cmd": "move", "dir": "F"|"B"|"L"|"R"|"S", "speed": 0-255 }
//   - payload status : teks balasan ESP32, atau JSON { "online": true|false } (Last Will)

const STORAGE_KEY = "mf-controller-broker-config";
const HOLD_REPEAT_MS = 150; // kirim ulang perintah "move" selagi tombol ditahan

/** @type {import("mqtt").MqttClient | null} */
let client = null;
let deviceId = "";
let holdInterval = null;
let activeDir = null;
let activeKey = null; // untuk mencegah keydown berulang dari auto-repeat OS

const el = {
  form: document.getElementById("connectForm"),
  host: document.getElementById("brokerHost"),
  port: document.getElementById("brokerPort"),
  deviceId: document.getElementById("deviceId"),
  username: document.getElementById("mqttUsername"),
  password: document.getElementById("mqttPassword"),
  remember: document.getElementById("rememberMe"),
  connectBtn: document.getElementById("connectBtn"),
  disconnectBtn: document.getElementById("disconnectBtn"),
  connBadge: document.getElementById("connBadge"),
  deviceBadge: document.getElementById("deviceBadge"),
  speedRange: document.getElementById("speedRange"),
  speedValue: document.getElementById("speedValue"),
  dpad: document.getElementById("dpad"),
  logBox: document.getElementById("logBox"),
  clearLogBtn: document.getElementById("clearLogBtn"),
};

// ---------------------------------------------------------------------
// Log panel
// ---------------------------------------------------------------------

function log(message, kind = "info") {
  const time = new Date().toLocaleTimeString("id-ID", { hour12: false });
  const line = document.createElement("span");
  line.className = `log-line log-${kind}`;
  line.textContent = `[${time}] ${message}`;
  el.logBox.appendChild(line);
  el.logBox.scrollTop = el.logBox.scrollHeight;
}

el.clearLogBtn.addEventListener("click", () => {
  el.logBox.innerHTML = "";
});

// ---------------------------------------------------------------------
// Simpan/ambil konfigurasi dari localStorage (opsional, atas persetujuan user)
// ---------------------------------------------------------------------

function loadSavedConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const cfg = JSON.parse(raw);
    el.host.value = cfg.host ?? "";
    el.port.value = cfg.port ?? "8084";
    el.deviceId.value = cfg.deviceId ?? "";
    el.username.value = cfg.username ?? "";
    el.password.value = cfg.password ?? "";
    el.remember.checked = true;
  } catch {
    // data korup / bukan JSON valid — abaikan saja
  }
}

function persistConfig() {
  if (!el.remember.checked) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      host: el.host.value.trim(),
      port: el.port.value.trim(),
      deviceId: el.deviceId.value.trim(),
      username: el.username.value.trim(),
      password: el.password.value,
    })
  );
}

// ---------------------------------------------------------------------
// Status UI
// ---------------------------------------------------------------------

function setConnBadge(state) {
  // state: "off" | "connecting" | "on"
  el.connBadge.className = `badge badge-${state === "on" ? "on" : state === "connecting" ? "connecting" : "off"}`;
  el.connBadge.textContent =
    state === "on" ? "● Terhubung" : state === "connecting" ? "● Menghubungkan…" : "● Terputus";
}

function setDeviceBadge(text, online) {
  el.deviceBadge.textContent = text;
  el.deviceBadge.className = `badge ${online === true ? "badge-on" : online === false ? "badge-off" : "badge-neutral"}`;
}

function setFormEnabled(enabled) {
  [el.host, el.port, el.deviceId, el.username, el.password, el.remember].forEach((input) => {
    input.disabled = !enabled;
  });
  el.connectBtn.disabled = !enabled;
  el.disconnectBtn.disabled = enabled;
}

// ---------------------------------------------------------------------
// Koneksi MQTT
// ---------------------------------------------------------------------

function topicCmd(id) {
  return `mf/${id}/cmd`;
}
function topicStatus(id) {
  return `mf/${id}/status`;
}

el.form.addEventListener("submit", (event) => {
  event.preventDefault();
  connect();
});

el.disconnectBtn.addEventListener("click", () => disconnect());

function connect() {
  const host = el.host.value.trim();
  const port = el.port.value.trim();
  const username = el.username.value.trim();
  const password = el.password.value;
  deviceId = el.deviceId.value.trim();

  if (!host || !port || !deviceId || !username || !password) {
    log("Lengkapi dulu semua kolom koneksi sebelum menghubungkan.", "error");
    return;
  }

  persistConfig();
  setConnBadge("connecting");
  setFormEnabled(false);
  setDeviceBadge("Device: " + deviceId, null);

  const url = `wss://${host}:${port}/mqtt`;
  log(`Menghubungkan ke ${url} …`);

  try {
    client = mqtt.connect(url, {
      username,
      password,
      clientId: "web-controller-" + Math.random().toString(16).slice(2, 10),
      clean: true,
      reconnectPeriod: 4000,
      connectTimeout: 10000,
    });
  } catch (err) {
    log(`Gagal membuat koneksi: ${err.message}`, "error");
    setConnBadge("off");
    setFormEnabled(true);
    return;
  }

  client.on("connect", () => {
    setConnBadge("on");
    log("Terhubung ke broker MQTT.", "info");
    client.subscribe(topicStatus(deviceId), (err) => {
      if (err) {
        log(`Gagal subscribe topic status: ${err.message}`, "error");
      } else {
        log(`Subscribe topic: ${topicStatus(deviceId)}`, "info");
      }
    });
  });

  client.on("reconnect", () => {
    setConnBadge("connecting");
    log("Mencoba menyambung ulang ke broker…", "info");
  });

  client.on("close", () => {
    setConnBadge("off");
  });

  client.on("error", (err) => {
    log(`Error koneksi: ${err.message}`, "error");
  });

  client.on("message", (topic, payload) => {
    const text = payload.toString();
    log(`[${topic}] ${text}`, "recv");

    if (topic === topicStatus(deviceId)) {
      let online = null;
      try {
        const parsed = JSON.parse(text);
        if (typeof parsed.online === "boolean") online = parsed.online;
      } catch {
        // bukan JSON (mis. balasan teks "OK move: ..."), anggap device online
        // karena baru saja mengirim sesuatu
        online = true;
      }
      if (online !== null) {
        setDeviceBadge(`Device: ${deviceId} (${online ? "online" : "offline"})`, online);
      }
    }
  });
}

function disconnect() {
  stopHold();
  if (client) {
    client.end(true);
    client = null;
  }
  setConnBadge("off");
  setDeviceBadge("Device: —", null);
  setFormEnabled(true);
  log("Koneksi diputus.", "info");
}

// ---------------------------------------------------------------------
// Kirim perintah
// ---------------------------------------------------------------------

function currentSpeed() {
  return Number(el.speedRange.value);
}

function sendMove(dir) {
  if (!client || !client.connected) return;
  const payload = JSON.stringify({ cmd: "move", dir, speed: dir === "S" ? 0 : currentSpeed() });
  client.publish(topicCmd(deviceId), payload);
  log(`[${topicCmd(deviceId)}] ${payload}`, "sent");
}

el.speedRange.addEventListener("input", () => {
  el.speedValue.textContent = el.speedRange.value;
  // isi "air" pada slider mengikuti nilai kecepatan (hanya tampilan)
  el.speedRange.style.setProperty("--fill", `${(el.speedRange.value / 255) * 100}%`);
});

// ---------------------------------------------------------------------
// D-Pad: tekan & tahan untuk bergerak, lepas untuk berhenti
// ---------------------------------------------------------------------

function startHold(dir, buttonEl) {
  if (activeDir === dir) return;
  stopHold();
  activeDir = dir;
  buttonEl?.classList.add("pressed");
  sendMove(dir);
  if (dir !== "S") {
    holdInterval = setInterval(() => sendMove(dir), HOLD_REPEAT_MS);
  }
}

function stopHold() {
  if (holdInterval) {
    clearInterval(holdInterval);
    holdInterval = null;
  }
  if (activeDir && activeDir !== "S") {
    sendMove("S");
  }
  activeDir = null;
  document.querySelectorAll(".dpad-btn.pressed").forEach((b) => b.classList.remove("pressed"));
}

el.dpad.querySelectorAll(".dpad-btn").forEach((btn) => {
  const dir = btn.dataset.dir;

  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    startHold(dir, btn);
  });
  btn.addEventListener("pointerup", () => stopHold());
  btn.addEventListener("pointerleave", () => {
    if (activeDir === dir) stopHold();
  });
  btn.addEventListener("pointercancel", () => stopHold());
});

// Stop tombol ditekan sekali saja (tidak perlu hold-repeat untuk berhenti)
document.querySelector(".dpad-stop").addEventListener("pointerup", (e) => {
  e.preventDefault();
});

// ---------------------------------------------------------------------
// Dukungan keyboard: panah arah + Spasi untuk berhenti
// ---------------------------------------------------------------------

const KEY_TO_DIR = {
  ArrowUp: "F",
  ArrowDown: "B",
  ArrowLeft: "L",
  ArrowRight: "R",
};

window.addEventListener("keydown", (e) => {
  if (e.repeat) return;
  if (e.code === "Space") {
    e.preventDefault();
    startHold("S", document.querySelector(".dpad-stop"));
    return;
  }
  const dir = KEY_TO_DIR[e.key];
  if (!dir) return;
  e.preventDefault();
  activeKey = e.key;
  const selector = { F: ".dpad-up", B: ".dpad-down", L: ".dpad-left", R: ".dpad-right" }[dir];
  startHold(dir, document.querySelector(selector));
});

window.addEventListener("keyup", (e) => {
  if (e.key === activeKey || e.code === "Space") {
    stopHold();
    activeKey = null;
  }
});

// ---------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------

loadSavedConfig();
setFormEnabled(true);
log("Halaman siap. Isi data broker lalu klik \"Hubungkan\".", "info");

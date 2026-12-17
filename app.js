// 智能穿搭助手前端主逻辑（原生 ES6 JavaScript，支持 PWA 离线运行 + 双模式定位）

const CATEGORY_INFO = {
  top: { label: "上衣", emoji: "👕" },
  bottom: { label: "下装", emoji: "👖" },
  coat: { label: "外套", emoji: "🧥" },
};

const STORAGE_KEYS = {
  WARDROBE: "smart_outfit_wardrobe_v1",
  WEATHER: "smart_outfit_weather_v1",
};

const DEFAULT_CITIES = ["北京", "上海", "广州", "深圳", "杭州", "成都", "南京", "武汉"];

const PRESET_CITIES = {
  北京: [39.9042, 116.4074],
  上海: [31.2304, 121.4737],
  广州: [23.1291, 113.2644],
  深圳: [22.5431, 114.0579],
  杭州: [30.2741, 120.1551],
  成都: [30.5728, 104.0668],
  南京: [32.0603, 118.7969],
  武汉: [30.5928, 114.3055],
  西安: [34.3416, 108.9398],
  哈尔滨: [45.8038, 126.535],
  厦门: [24.4798, 118.0894],
  重庆: [29.563, 106.5516],
};

const WMO_WEATHER_MAP = {
  0: ["晴朗", "☀️"],
  1: ["大部晴朗", "🌤️"],
  2: ["多云", "⛅"],
  3: ["阴天", "☁️"],
  45: ["有雾", "🌫️"],
  48: ["冻雾", "🌫️"],
  51: ["毛毛雨", "🌦️"],
  53: ["小雨", "🌦️"],
  55: ["中细雨", "🌧️"],
  61: ["小雨", "🌧️"],
  63: ["中雨", "🌧️"],
  65: ["大雨", "🌧️"],
  71: ["小雪", "🌨️"],
  73: ["中雪", "❄️"],
  75: ["大雪", "❄️"],
  80: ["阵雨", "🌦️"],
  81: ["强阵雨", "🌧️"],
  95: ["雷阵雨", "⛈️"],
};

const SAMPLE_WARDROBE = [
  { id: 1001, name: "白色纯棉短袖T恤", category: "top", warmth: 1.0, color: "白色", image_path: "" },
  { id: 1002, name: "浅蓝牛津纺衬衫", category: "top", warmth: 2.0, color: "浅蓝", image_path: "" },
  { id: 1003, name: "灰色连帽卫衣", category: "top", warmth: 3.5, color: "灰色", image_path: "" },
  { id: 1004, name: "米色羊绒毛衣", category: "top", warmth: 5.0, color: "米色", image_path: "" },
  { id: 1005, name: "透气运动短裤", category: "bottom", warmth: 1.0, color: "黑色", image_path: "" },
  { id: 1006, name: "直筒牛仔长裤", category: "bottom", warmth: 2.5, color: "深蓝", image_path: "" },
  { id: 1007, name: "加绒休闲卫裤", category: "bottom", warmth: 4.0, color: "深灰", image_path: "" },
  { id: 1008, name: "卡其色风衣外套", category: "coat", warmth: 4.0, color: "卡其", image_path: "" },
  { id: 1009, name: "黑色防风夹克", category: "coat", warmth: 5.5, color: "黑色", image_path: "" },
  { id: 1010, name: "长款鹅绒羽绒服", category: "coat", warmth: 9.0, color: "藏青", image_path: "" },
];

// 全局状态
const state = {
  city: "北京",
  lat: null,
  lon: null,
  simTemp: null,
  currentCategory: "",
  clothes: [],
  offline: !navigator.onLine,
  deferredInstallPrompt: null,
};

let toastTimer = null;
function showToast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2800);
}

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function setOfflineMode(isOffline) {
  state.offline = isOffline;
  document.getElementById("offlineBanner").classList.toggle("hidden", !isOffline);
}

// ==================== 本地离线存储与 26℃ 推荐引擎 ====================

function getLocalWardrobe() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.WARDROBE);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn("读取本地衣橱失败:", e);
  }
  saveLocalWardrobe(SAMPLE_WARDROBE);
  return [...SAMPLE_WARDROBE];
}

function saveLocalWardrobe(items) {
  try {
    localStorage.setItem(STORAGE_KEYS.WARDROBE, JSON.stringify(items));
  } catch (e) {
    console.warn("写入本地衣橱失败:", e);
  }
}

function saveLocalWeather(weather) {
  try {
    localStorage.setItem(STORAGE_KEYS.WEATHER, JSON.stringify(weather));
  } catch (e) {
    console.warn("写入本地天气缓存失败:", e);
  }
}

function getLocalWeather() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.WEATHER);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn("读取本地天气缓存失败:", e);
  }
  return {
    city: state.city || "本地离线",
    temperature: 18,
    apparent_temperature: 18,
    humidity: null,
    wind_speed: null,
    weather_text: "离线模式（可拖动滑块调温）",
    weather_icon: "🌡️",
    source: "本地离线引擎",
  };
}

// 与后端完全一致的 26℃ 穿衣法则（断网/无后端时无缝接管）
function recommendOutfitLocal(currentTemp, wardrobe) {
  const neededWarmth = Math.round(Math.max(0, 26 - currentTemp) * 10) / 10;
  const tops = wardrobe.filter((c) => c.category === "top");
  const bottoms = wardrobe.filter((c) => c.category === "bottom");
  const coats = wardrobe.filter((c) => c.category === "coat");

  if (!tops.length || !bottoms.length) {
    const missing = [];
    if (!tops.length) missing.push("上衣");
    if (!bottoms.length) missing.push("下装");
    return {
      ok: false,
      current_temp: currentTemp,
      needed_warmth: neededWarmth,
      message: `衣橱里缺少${missing.join("和")}，请先去“我的衣橱”录入至少一件上衣和一条下装！`,
      best: null,
      alternatives: [],
    };
  }

  if (currentTemp >= 26) {
    const lightestTop = tops.reduce((a, b) => (a.warmth <= b.warmth ? a : b));
    const lightestBottom = bottoms.reduce((a, b) => (a.warmth <= b.warmth ? a : b));
    const total = Math.round((lightestTop.warmth + lightestBottom.warmth) * 10) / 10;
    return {
      ok: true,
      current_temp: currentTemp,
      needed_warmth: 0,
      advice: "今日气温已达 26°C 以上，建议轻薄透气穿搭，注意防晒与补水。",
      best: {
        top: lightestTop,
        bottom: lightestBottom,
        coat: null,
        total_warmth: total,
        diff: Math.round(Math.abs(total - neededWarmth) * 10) / 10,
        comfort_temp: Math.round((currentTemp + total) * 10) / 10,
      },
      alternatives: [],
    };
  }

  const candidateCoats = neededWarmth <= 5 || !coats.length ? [null] : [null, ...coats];
  const combos = [];

  for (const top of tops) {
    for (const bottom of bottoms) {
      for (const coat of candidateCoats) {
        const coatWarmth = coat ? Number(coat.warmth) : 0;
        const totalWarmth = Math.round((Number(top.warmth) + Number(bottom.warmth) + coatWarmth) * 10) / 10;
        const diff = Math.round(Math.abs(totalWarmth - neededWarmth) * 10) / 10;
        const coldPenalty = totalWarmth < neededWarmth ? 0.2 : 0;
        combos.push({
          top,
          bottom,
          coat,
          total_warmth: totalWarmth,
          diff,
          score: diff + coldPenalty,
          balance: Math.abs(Number(top.warmth) - Number(bottom.warmth)),
          comfort_temp: Math.round((currentTemp + totalWarmth) * 10) / 10,
        });
      }
    }
  }

  combos.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    const aHasCoat = a.coat ? 1 : 0;
    const bHasCoat = b.coat ? 1 : 0;
    if (aHasCoat !== bHasCoat) return aHasCoat - bHasCoat;
    return a.balance - b.balance;
  });

  const best = combos[0];
  let advice = "";
  if (best.diff <= 1.5) {
    advice = `这套搭配总保暖值 +${best.total_warmth}°C，体感约 ${best.comfort_temp}°C，非常贴合 26°C 舒适准则！`;
  } else if (best.total_warmth < neededWarmth) {
    const gap = Math.round((neededWarmth - best.total_warmth) * 10) / 10;
    advice = `衣橱现有衣物偏薄（还差约 ${gap}°C 保暖值），建议添置更厚的外套或内搭。`;
  } else {
    advice = `这套搭配略偏暖（总保暖值 +${best.total_warmth}°C），进入室内可随时脱掉外层调节。`;
  }

  return {
    ok: true,
    current_temp: currentTemp,
    needed_warmth: neededWarmth,
    advice,
    best,
    alternatives: combos.slice(1, 4),
  };
}

// ==================== 1. 初始化、PWA 注册与导航 ====================

async function initApp() {
  registerServiceWorker();
  bindEvents();
  setOfflineMode(!navigator.onLine);
  await loadPresetCities();
  await loadWardrobe();
  await loadRecommendation();
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("Service Worker 注册跳过:", err);
    });
  }
}

function switchTab(tabId) {
  document.querySelectorAll(".tab-panel").forEach((p) => {
    p.classList.toggle("active", p.id === tabId);
  });
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabId);
  });
}

// ==================== 2. 前端直连气象与定位（脱离电脑后端独立运行） ====================

async function geocodeCityDirect(city) {
  const cleanCity = (city || "北京").trim();
  if (PRESET_CITIES[cleanCity]) {
    const [lat, lon] = PRESET_CITIES[cleanCity];
    return { city: cleanCity, lat, lon };
  }
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanCity)}&count=1&language=zh&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("城市查询失败");
  const data = await res.json();
  const first = (data.results || [])[0];
  if (!first) throw new Error(`未找到城市“${cleanCity}”`);
  return {
    city: first.name || cleanCity,
    lat: Number(first.latitude),
    lon: Number(first.longitude),
  };
}

async function reverseGeocodeDirect(lat, lon) {
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=zh`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      const city = data.city || data.locality || data.principalSubdivision;
      if (city) return String(city).trim();
    }
  } catch (e) {
    // 忽略反向地理编码失败
  }
  return "当前位置";
}

async function fetchWeatherDirect(lat, lon, cityLabel) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&timezone=auto`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("直连气象接口失败");
  const data = await res.json();
  const cur = data.current || {};
  const code = Number(cur.weather_code || 0);
  const [desc, icon] = WMO_WEATHER_MAP[code] || ["多云", "⛅"];
  return {
    city: cityLabel,
    lat: Math.round(lat * 10000) / 10000,
    lon: Math.round(lon * 10000) / 10000,
    temperature: Math.round(Number(cur.temperature_2m) * 10) / 10,
    apparent_temperature: Math.round(Number(cur.apparent_temperature ?? cur.temperature_2m) * 10) / 10,
    humidity: Math.round(Number(cur.relative_humidity_2m || 0)),
    wind_speed: Math.round(Number(cur.wind_speed_10m || 0) * 10) / 10,
    weather_text: desc,
    weather_icon: icon,
    source: "直连实时气象（独立模式）",
  };
}

async function loadRecommendation() {
  const recBox = document.getElementById("recommendContainer");
  recBox.innerHTML = `<div class="card empty-state">正在计算今日 26℃ 穿搭建议...</div>`;

  const params = new URLSearchParams();
  if (state.simTemp !== null) {
    params.set("temp", String(state.simTemp));
    params.set("city", `${state.city}（模拟）`);
  } else if (state.lat !== null && state.lon !== null) {
    params.set("lat", String(state.lat));
    params.set("lon", String(state.lon));
    params.set("city", state.city || "当前位置");
  } else {
    params.set("city", state.city);
  }

  // 1) 优先请求本地/云端 Python 后端
  try {
    const res = await fetch(`/api/recommend?${params.toString()}`);
    if (!res.ok) throw new Error("backend unavailable");
    const data = await res.json();
    setOfflineMode(false);
    if (state.simTemp === null) {
      saveLocalWeather(data.weather);
    }
    renderWeather(data.weather, data.recommendation);
    renderRecommendation(data.recommendation);
    return;
  } catch (err) {
    // 后端未启动或打包在独立客户端内：继续走前端直连模式
  }

  // 2) 独立客户端模式：手机有网时直连 Open-Meteo，无需任何后端服务器
  if (state.simTemp === null) {
    try {
      let weatherInfo;
      if (state.lat !== null && state.lon !== null) {
        const label =
          state.city && state.city !== "当前位置"
            ? state.city
            : await reverseGeocodeDirect(state.lat, state.lon);
        weatherInfo = await fetchWeatherDirect(state.lat, state.lon, label);
      } else {
        const geo = await geocodeCityDirect(state.city);
        weatherInfo = await fetchWeatherDirect(geo.lat, geo.lon, geo.city);
      }
      setOfflineMode(false);
      saveLocalWeather(weatherInfo);
      const localRec = recommendOutfitLocal(weatherInfo.temperature, getLocalWardrobe());
      renderWeather(weatherInfo, localRec);
      renderRecommendation(localRec);
      return;
    } catch (directErr) {
      // 网络彻底断开时继续往下走纯离线兜底
    }
  }

  // 3) 纯离线 / 模拟温度兜底模式
  setOfflineMode(state.simTemp === null);
  const cachedWeather = getLocalWeather();
  const useTemp = state.simTemp !== null ? state.simTemp : cachedWeather.temperature;
  const weatherInfo = {
    ...cachedWeather,
    city: state.simTemp !== null ? `${state.city}（模拟）` : `${cachedWeather.city}（离线缓存）`,
    temperature: useTemp,
    source: state.simTemp !== null ? "本地模拟" : "本地离线引擎",
  };
  const localRec = recommendOutfitLocal(useTemp, getLocalWardrobe());
  renderWeather(weatherInfo, localRec);
  renderRecommendation(localRec);
}

function renderWeather(weather, rec) {
  document.getElementById("weatherCity").textContent = weather.city;
  document.getElementById("weatherSource").textContent = weather.source;
  document.getElementById("weatherTemp").textContent = `${weather.temperature}°C`;
  document.getElementById("weatherDesc").textContent = weather.weather_text;
  document.getElementById("weatherIcon").textContent = weather.weather_icon || "⛅";

  const metaEl = document.getElementById("weatherMeta");
  if (weather.humidity !== null && weather.wind_speed !== null) {
    metaEl.innerHTML = `
      <span>体感 ${weather.apparent_temperature}°C</span>
      <span>湿度 ${weather.humidity}%</span>
      <span>风速 ${weather.wind_speed} km/h</span>
    `;
  } else {
    metaEl.innerHTML = `<span>支持拖动下方滑块随时模拟任意温度</span>`;
  }

  document.getElementById("ruleBanner").innerHTML =
    `26℃ 法则：26℃ - (${weather.temperature}℃) = 目标保暖值 <strong>+${rec.needed_warmth}℃</strong>`;

  const clamped = Math.max(-5, Math.min(35, Math.round(weather.temperature)));
  document.getElementById("simSlider").value = String(clamped);
  document.getElementById("simTempLabel").textContent = `${weather.temperature}°C`;

  document
    .getElementById("btnResetRealWeather")
    .classList.toggle("hidden", state.simTemp === null);

  document.querySelectorAll(".city-chip").forEach((chip) => {
    chip.classList.toggle("active", chip.dataset.city === state.city && state.simTemp === null);
  });
}

function renderClothSlot(roleTitle, cloth, fallbackEmoji) {
  if (!cloth) {
    return `
      <div class="slot-card">
        <div class="slot-thumb">✨</div>
        <div class="slot-role">${roleTitle}</div>
        <div class="slot-name" style="color:#8b95a7;">无需穿着</div>
        <span class="warmth-pill">+0℃</span>
      </div>
    `;
  }
  const thumb = cloth.image_path
    ? `<img src="${escapeHtml(cloth.image_path)}" alt="${escapeHtml(cloth.name)}" />`
    : fallbackEmoji;

  return `
    <div class="slot-card">
      <div class="slot-thumb">${thumb}</div>
      <div class="slot-role">${roleTitle}</div>
      <div class="slot-name">${escapeHtml(cloth.name)}</div>
      <span class="warmth-pill">+${cloth.warmth}℃</span>
    </div>
  `;
}

function renderRecommendation(rec) {
  const box = document.getElementById("recommendContainer");
  if (!rec.ok) {
    box.innerHTML = `
      <div class="card empty-state">
        <p>${escapeHtml(rec.message)}</p>
        <button class="btn-primary btn-sm" style="margin-top:12px;" onclick="switchTab('tabWardrobe')">去我的衣橱录入</button>
      </div>
    `;
    return;
  }

  const best = rec.best;
  let altHtml = "";
  if (rec.alternatives && rec.alternatives.length > 0) {
    const rows = rec.alternatives
      .map((combo, idx) => {
        const parts = [combo.top.name, combo.bottom.name];
        if (combo.coat) parts.push(combo.coat.name);
        return `
          <div class="alt-item">
            <span>备选 ${idx + 1}：${escapeHtml(parts.join(" + "))}</span>
            <span class="warmth-pill">+${combo.total_warmth}℃</span>
          </div>
        `;
      })
      .join("");
    altHtml = `
      <div class="card">
        <div class="alt-title">其他可选搭配方案</div>
        ${rows}
      </div>
    `;
  }

  box.innerHTML = `
    <div class="card">
      <div class="advice-box">${escapeHtml(rec.advice)}</div>
      <div class="outfit-slots">
        ${renderClothSlot("上衣", best.top, "👕")}
        ${renderClothSlot("下装", best.bottom, "👖")}
        ${renderClothSlot("外套", best.coat, "🧥")}
      </div>
      <div class="rec-summary">
        <span>搭配总保暖值：<strong>+${best.total_warmth}℃</strong></span>
        <span>预计体感：<strong>${best.comfort_temp}℃</strong></span>
      </div>
    </div>
    ${altHtml}
  `;
}

async function loadPresetCities() {
  let cities = DEFAULT_CITIES;
  try {
    const res = await fetch("/api/cities");
    if (res.ok) {
      const data = await res.json();
      if (data.cities && data.cities.length) cities = data.cities;
    }
  } catch (err) {
    // 独立模式或离线时使用内置默认城市列表
  }

  const container = document.getElementById("cityChips");
  container.innerHTML = cities
    .slice(0, 8)
    .map(
      (city) =>
        `<button type="button" class="city-chip ${city === state.city ? "active" : ""}" data-city="${escapeHtml(city)}">${escapeHtml(city)}</button>`
    )
    .join("");
}

// ==================== 3. 双模式定位（GPS + IP 自动定位兜底） ====================

async function locateByIpFallback() {
  showToast("正在通过网络自动定位当前城市...");
  // 1) 优先尝试后端 IP 定位
  try {
    const res = await fetch("/api/locate");
    if (res.ok) {
      const data = await res.json();
      state.lat = data.lat;
      state.lon = data.lon;
      state.city = data.city;
      state.simTemp = null;
      showToast(`已定位到：${data.city}`);
      await loadRecommendation();
      return;
    }
  } catch (err) {
    // 后端未连接时直接走浏览器直连 IP 定位
  }

  // 2) 独立客户端直连 ipwho.is（支持 HTTPS + CORS）
  try {
    const res = await fetch("https://ipwho.is/");
    if (!res.ok) throw new Error("ipwho.is error");
    const data = await res.json();
    if (!data.success) throw new Error("IP locate failed");
    const rawCity = data.city || data.region || "当前城市";
    const zhCity = await reverseGeocodeDirect(data.latitude, data.longitude);
    const finalCity = zhCity !== "当前位置" ? zhCity : rawCity;
    state.lat = Number(data.latitude);
    state.lon = Number(data.longitude);
    state.city = finalCity;
    state.simTemp = null;
    showToast(`已定位到：${finalCity}`);
    await loadRecommendation();
  } catch (err) {
    showToast("定位失败（当前可能离线），请手动选择城市或使用温度滑块");
  }
}

function handleLocate() {
  // 手机在局域网 HTTP（非 HTTPS）下浏览器会拦截 GPS，直接走后端 IP 自动定位，零报错
  if (!navigator.geolocation || !window.isSecureContext) {
    locateByIpFallback();
    return;
  }

  showToast("正在获取精确位置...");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      state.lat = pos.coords.latitude;
      state.lon = pos.coords.longitude;
      state.city = "当前位置";
      state.simTemp = null;
      loadRecommendation();
    },
    () => {
      // 用户拒绝或 GPS 超时，自动无缝降级到 IP 定位
      locateByIpFallback();
    },
    { timeout: 6000 }
  );
}

// ==================== 4. 衣橱系统（在线同步 + 离线本地读写） ====================

async function loadWardrobe() {
  const url = state.currentCategory
    ? `/api/clothes?category=${encodeURIComponent(state.currentCategory)}`
    : "/api/clothes";

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("API error");
    const data = await res.json();
    state.clothes = data.items || [];
    setOfflineMode(false);
    // 仅在加载“全部”时刷新本地离线备份
    if (!state.currentCategory) {
      saveLocalWardrobe(state.clothes);
    }
  } catch (err) {
    setOfflineMode(true);
    const allLocal = getLocalWardrobe();
    state.clothes = state.currentCategory
      ? allLocal.filter((c) => c.category === state.currentCategory)
      : allLocal;
  }

  renderWardrobe();
}

function renderWardrobe() {
  const grid = document.getElementById("wardrobeGrid");
  const stats = document.getElementById("wardrobeStats");
  stats.textContent = `当前分类共 ${state.clothes.length} 件衣物`;

  if (state.clothes.length === 0) {
    grid.innerHTML = `
      <div class="card empty-state" style="grid-column: 1 / -1;">
        衣橱里还没有这类衣服，点击右上角“+ 录入衣物”添加吧！
      </div>
    `;
    return;
  }

  grid.innerHTML = state.clothes
    .map((item) => {
      const info = CATEGORY_INFO[item.category] || { label: "衣物", emoji: "👕" };
      const cover = item.image_path
        ? `<img src="${escapeHtml(item.image_path)}" alt="${escapeHtml(item.name)}" />`
        : `<span>${info.emoji}</span>`;

      return `
        <article class="cloth-card">
          <div class="cloth-cover">
            ${cover}
            <span class="cloth-cat-badge">${info.label}</span>
          </div>
          <div class="cloth-body">
            <div class="cloth-name">${escapeHtml(item.name)}</div>
            <div class="cloth-meta">
              <span>${escapeHtml(item.color || "未填颜色")}</span>
              <span class="warmth-pill">+${item.warmth}℃</span>
            </div>
            <button class="btn-delete" type="button" data-delete-id="${item.id}">删除</button>
          </div>
        </article>
      `;
    })
    .join("");
}

function readFileAsDataUrl(file) {
  return new Promise((resolve) => {
    if (!file || !file.size) {
      resolve("");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

async function handleAddCloth(event) {
  event.preventDefault();
  const form = event.target;
  const submitBtn = document.getElementById("btnSubmitCloth");
  submitBtn.disabled = true;
  submitBtn.textContent = "保存中...";

  const formData = new FormData(form);
  try {
    const res = await fetch("/api/clothes", { method: "POST", body: formData });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "录入失败");
    closeAddModal();
    showToast(`已录入：${data.item.name}`);
    await loadWardrobe();
    await loadRecommendation();
  } catch (err) {
    // 离线兜底：直接存入本地浏览器存储，断网也能录入衣橱
    const imageFile = formData.get("image");
    const dataUrl = await readFileAsDataUrl(imageFile);
    const localList = getLocalWardrobe();
    const newItem = {
      id: Date.now(),
      name: String(formData.get("name") || "").trim(),
      category: String(formData.get("category") || "top"),
      warmth: Number(formData.get("warmth") || 2),
      color: String(formData.get("color") || "").trim(),
      image_path: dataUrl,
    };
    localList.unshift(newItem);
    saveLocalWardrobe(localList);
    setOfflineMode(true);
    closeAddModal();
    showToast(`离线已保存：${newItem.name}`);
    await loadWardrobe();
    await loadRecommendation();
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "保存到衣橱";
  }
}

async function handleDeleteCloth(clothId) {
  if (!confirm("确定要从衣橱中删除这件衣服吗？")) return;
  try {
    const res = await fetch(`/api/clothes/${clothId}`, { method: "DELETE" });
    if (!res.ok) throw new Error("删除失败");
    showToast("已删除该衣物");
  } catch (err) {
    const updated = getLocalWardrobe().filter((c) => c.id !== clothId);
    saveLocalWardrobe(updated);
    setOfflineMode(true);
    showToast("已在本地删除该衣物");
  }
  await loadWardrobe();
  await loadRecommendation();
}

async function handleSeedClothes() {
  try {
    const res = await fetch("/api/clothes/seed", { method: "POST" });
    if (!res.ok) throw new Error("seed failed");
    const data = await res.json();
    showToast(data.inserted > 0 ? `已补充 ${data.inserted} 件示例衣物` : "示例衣物已全部在衣橱中");
  } catch (err) {
    const current = getLocalWardrobe();
    const names = new Set(current.map((c) => c.name));
    let count = 0;
    for (const sample of SAMPLE_WARDROBE) {
      if (!names.has(sample.name)) {
        current.push({ ...sample, id: Date.now() + count });
        count++;
      }
    }
    saveLocalWardrobe(current);
    showToast(count > 0 ? `离线已补充 ${count} 件示例衣物` : "示例衣物已全部在衣橱中");
  }
  await loadWardrobe();
  await loadRecommendation();
}

// ==================== 5. 安装到手机桌面（PWA） ====================

async function handleInstallApp() {
  if (state.deferredInstallPrompt) {
    state.deferredInstallPrompt.prompt();
    const { outcome } = await state.deferredInstallPrompt.userChoice;
    if (outcome === "accepted") {
      showToast("已安装到主屏幕，断网也能打开！");
    }
    state.deferredInstallPrompt = null;
    return;
  }
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isIOS) {
    showToast("iPhone 请点底部“分享”按钮 →“添加到主屏幕”");
  } else {
    showToast("请点浏览器右上角菜单 →“安装应用 / 添加到主屏幕”");
  }
}

// ==================== 6. 弹窗与事件绑定 ====================

function openAddModal() {
  document.getElementById("addModal").classList.remove("hidden");
}

function closeAddModal() {
  document.getElementById("addModal").classList.add("hidden");
  document.getElementById("addClothForm").reset();
  document.getElementById("imagePreviewBox").classList.add("hidden");
}

function bindEvents() {
  window.addEventListener("online", () => {
    setOfflineMode(false);
    showToast("网络已恢复");
    loadRecommendation();
  });
  window.addEventListener("offline", () => {
    setOfflineMode(true);
    showToast("已切换离线模式，功能可继续使用");
  });
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
  });

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.getElementById("btnInstallApp").addEventListener("click", handleInstallApp);
  document.getElementById("btnLocate").addEventListener("click", handleLocate);

  document.getElementById("cityForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const val = document.getElementById("cityInput").value.trim();
    if (!val) return;
    state.city = val;
    state.lat = null;
    state.lon = null;
    state.simTemp = null;
    loadRecommendation();
  });

  document.getElementById("cityChips").addEventListener("click", (e) => {
    const btn = e.target.closest(".city-chip");
    if (!btn) return;
    state.city = btn.dataset.city;
    state.lat = null;
    state.lon = null;
    state.simTemp = null;
    document.getElementById("cityInput").value = state.city;
    loadRecommendation();
  });

  const simSlider = document.getElementById("simSlider");
  simSlider.addEventListener("input", () => {
    document.getElementById("simTempLabel").textContent = `${simSlider.value}°C`;
  });
  simSlider.addEventListener("change", () => {
    state.simTemp = Number(simSlider.value);
    loadRecommendation();
  });

  document.getElementById("btnResetRealWeather").addEventListener("click", () => {
    state.simTemp = null;
    loadRecommendation();
  });

  document.getElementById("btnRefreshRec").addEventListener("click", loadRecommendation);

  document.getElementById("categoryFilters").addEventListener("click", (e) => {
    const btn = e.target.closest(".pill");
    if (!btn) return;
    state.currentCategory = btn.dataset.category;
    document.querySelectorAll("#categoryFilters .pill").forEach((p) => {
      p.classList.toggle("active", p === btn);
    });
    loadWardrobe();
  });

  document.getElementById("wardrobeGrid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-delete-id]");
    if (!btn) return;
    handleDeleteCloth(Number(btn.dataset.deleteId));
  });

  document.getElementById("btnSeedClothes").addEventListener("click", handleSeedClothes);
  document.getElementById("btnOpenAddModal").addEventListener("click", openAddModal);
  document.getElementById("btnCloseModal").addEventListener("click", closeAddModal);
  document.getElementById("btnCancelModal").addEventListener("click", closeAddModal);
  document.getElementById("modalBackdrop").addEventListener("click", closeAddModal);

  document.getElementById("warmthPresets").addEventListener("click", (e) => {
    const tag = e.target.closest(".preset-tag");
    if (!tag) return;
    document.getElementById("clothCategory").value = tag.dataset.cat;
    document.getElementById("clothWarmth").value = tag.dataset.warmth;
  });

  document.getElementById("clothImage").addEventListener("change", (e) => {
    const file = e.target.files[0];
    const box = document.getElementById("imagePreviewBox");
    const img = document.getElementById("imagePreview");
    if (!file) {
      box.classList.add("hidden");
      return;
    }
    img.src = URL.createObjectURL(file);
    box.classList.remove("hidden");
  });

  document.getElementById("addClothForm").addEventListener("submit", handleAddCloth);
}

document.addEventListener("DOMContentLoaded", initApp);

// script.js (fixed)
// Smart Weather & Nature Dashboard (FREE)
// Uses Open-Meteo (no API key) and Open-Meteo Air Quality endpoints.
// Rule-based "AI" summary generator (no paid AI required).
// Features: geolocation, 5-day forecast, AQI, recent searches (localStorage), dark/light theme (localStorage), hover effects.

// --- Config & DOM ---
const LS_THEME = 'wn_theme_v1';
const LS_RECENTS = 'wn_recents_v1';

const cityInput = document.getElementById('cityInput');
const searchBtn = document.getElementById('searchBtn');
const detectBtn = document.getElementById('detectBtn');
const recentDiv = document.getElementById('recentSearches');

const currentInner = document.getElementById('currentInner');
const forecastList = document.getElementById('forecastList');
const aqiContent = document.getElementById('aqiContent');
const aiContent = document.getElementById('aiContent');
const refreshAiBtn = document.getElementById('refreshAi');
const themeToggle = document.getElementById('themeToggle');

const ICON_MAP = {
  0: 'mdi:weather-sunny',
  1: 'mdi:weather-partly-cloudy',
  2: 'mdi:weather-cloudy',
  3: 'mdi:weather-cloudy',
  45: 'mdi:weather-fog',
  48: 'mdi:weather-fog',
  51: 'mdi:weather-rain',
  53: 'mdi:weather-rain',
  55: 'mdi:weather-pouring',
  56: 'mdi:weather-snowy-rainy',
  57: 'mdi:weather-snowy-rainy',
  61: 'mdi:weather-rain',
  63: 'mdi:weather-pouring',
  65: 'mdi:weather-pouring',
  71: 'mdi:weather-snowy',
  73: 'mdi:weather-snowy',
  75: 'mdi:weather-snowy-heavy',
  80: 'mdi:weather-pouring',
  81: 'mdi:weather-pouring',
  82: 'mdi:weather-lightning-rainy',
  95: 'mdi:weather-lightning',
  96: 'mdi:weather-lightning-rainy'
};

// --- init ---
document.addEventListener('DOMContentLoaded', () => {
  loadTheme();
  bindEvents();
  renderRecents();

  const recents = getRecents();
  if(recents.length) {
    // load last searched automatically
    fetchByCity(recents[0]);
  }
});

// --- Events ---
function bindEvents(){
  searchBtn.addEventListener('click', () => {
    const q = cityInput.value.trim();
    if(!q) return flashInput();
    // allow "lat,lon" format
    if(q.includes(',')){
      const parts = q.split(',').map(s => s.trim());
      if(parts.length >= 2 && !isNaN(+parts[0]) && !isNaN(+parts[1])){
        return fetchByCoords(+parts[0], +parts[1]);
      }
    }
    fetchByCity(q);
  });

  cityInput.addEventListener('keydown', (e) => { if(e.key === 'Enter') searchBtn.click(); });

  detectBtn.addEventListener('click', () => {
    if(!navigator.geolocation) return alert('Geolocation not supported by your browser.');
    navigator.geolocation.getCurrentPosition(p => {
      fetchByCoords(p.coords.latitude, p.coords.longitude, true);
    }, err => {
      alert('Could not detect location: ' + err.message);
    }, {timeout:10000});
  });

  refreshAiBtn.addEventListener('click', refreshAiSummary);
  themeToggle.addEventListener('click', toggleTheme);
}

// --- Theme ---
function loadTheme(){
  const t = localStorage.getItem(LS_THEME) || 'light';
  document.documentElement.setAttribute('data-theme', t);
  themeToggle.textContent = t === 'dark' ? '☀️' : '🌙';
}
function toggleTheme(){
  const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem(LS_THEME, next);
  themeToggle.textContent = next === 'dark' ? '☀️' : '🌙';
}

// --- Recents (localStorage) ---
function getRecents(){ try { return JSON.parse(localStorage.getItem(LS_RECENTS) || '[]'); } catch(e){ return []; } }
function saveRecent(city){
  let arr = getRecents();
  city = city.trim();
  arr = arr.filter(c => c.toLowerCase() !== city.toLowerCase());
  arr.unshift(city);
  if(arr.length > 6) arr.pop();
  localStorage.setItem(LS_RECENTS, JSON.stringify(arr));
  renderRecents();
}
function renderRecents(){
  const arr = getRecents();
  recentDiv.innerHTML = arr.map(c => `<div class="chip" data-city="${escapeHtml(c)}">${escapeHtml(c)}</div>`).join('');
  recentDiv.querySelectorAll('.chip').forEach(el => el.addEventListener('click', ()=> fetchByCity(el.dataset.city)));
}
function escapeHtml(s){ return String(s).replace(/[&<>"]/g, m=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[m])); }

// --- Flash input if empty ---
function flashInput(){
  cityInput.style.transition = 'box-shadow .18s';
  cityInput.style.boxShadow = '0 0 0 3px rgba(255, 200, 0, .25)';
  setTimeout(()=> cityInput.style.boxShadow = '', 400);
}

// --- Loading state helpers (FIXED: defined functions) ---
function setLoadingState(){
  // show minimal loading states
  currentInner.innerHTML = `<div class="small-muted">Loading weather…</div>`;
  forecastList.innerHTML = `<div class="small-muted">Loading forecast…</div>`;
  aqiContent.innerHTML = `<div class="small-muted">Loading AQI…</div>`;
  aiContent.textContent = 'Generating summary…';
}
function clearLoadingState(){
  // intentionally empty — UI will be updated by renderers
}

// --- Fetch by city (geocoding via Open-Meteo geocoding API) ---
async function fetchByCity(city){
  try {
    setLoadingState();
    // Use Open-Meteo geocoding to get coordinates (no key)
    const geo = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=5`);
    const gjson = await geo.json();
    if(!gjson.results || gjson.results.length === 0) throw new Error('Location not found');
    // choose first best result
    const best = gjson.results[0];
    saveRecent(best.name + (best.country ? ', ' + best.country : ''));
    await fetchWeatherAndRender(best.latitude, best.longitude, best.name);
  } catch (err) {
    showError(err.message || 'Error fetching location');
  }
}

// --- Fetch by coordinates ---
async function fetchByCoords(lat, lon, save = true){
  try {
    setLoadingState();
    // Optionally reverse geocode to city name (free endpoint)
    const rev = await fetch(`https://geocoding-api.open-meteo.com/v1/reverse?latitude=${lat}&longitude=${lon}&count=1`);
    const rj = await rev.json();
    const name = (rj?.results && rj.results[0]) ? (rj.results[0].name + (rj.results[0].country ? ', ' + rj.results[0].country : '')) : `${lat.toFixed(2)},${lon.toFixed(2)}`;
    if(save) saveRecent(name);
    await fetchWeatherAndRender(lat, lon, name);
  } catch (err){
    showError(err.message || 'Error fetching coordinates');
  }
}

// --- Fetch weather & AQI & render ---
async function fetchWeatherAndRender(lat, lon, displayName){
  try {
    // Open-Meteo endpoints
    // Current weather + daily forecast (5 day: max/min & weathercode)
    const params = [
      `latitude=${lat}`,
      `longitude=${lon}`,
      `timezone=auto`,
      `current_weather=true`,
      `daily=temperature_2m_max,temperature_2m_min,weathercode`,
      `forecast_days=5`
    ].join('&');

    const url = `https://api.open-meteo.com/v1/forecast?${params}`;
    const r = await fetch(url);
    const json = await r.json();
    if(!json) throw new Error('No weather data');

    // Air quality (Open-Meteo air-quality API)
    const aqiUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&hourly=us_aqi,pm2_5,pm10`;
    let aqiJson = null;
    try {
      const ar = await fetch(aqiUrl);
      aqiJson = await ar.json();
    } catch(_) { aqiJson = null; }

    // Build structured data for UI
    const current = {
      temp: json.current_weather?.temperature,
      wind: json.current_weather?.windspeed,
      wcode: json.current_weather?.weathercode,
      time: json.current_weather?.time
    };

    const daily = (json.daily || {});
    const forecastDays = (daily.time || []).map((dt, i) => ({
      date: dt,
      max: daily.temperature_2m_max[i],
      min: daily.temperature_2m_min[i],
      wcode: daily.weathercode[i]
    }));

    let aqiData = null;
    if(aqiJson && aqiJson.hourly && aqiJson.hourly.us_aqi){
      const us_aqi_arr = aqiJson.hourly.us_aqi || [];
      const pm25_arr = aqiJson.hourly.pm2_5 || [];
      const pm10_arr = aqiJson.hourly.pm10 || [];
      const value = us_aqi_arr.length ? us_aqi_arr[0] : null;
      aqiData = {
        aqi: value,
        pm25: pm25_arr.length ? pm25_arr[0] : null,
        pm10: pm10_arr.length ? pm10_arr[0] : null
      };
    }

    renderCurrent(displayName, current);
    renderForecast(forecastDays);
    renderAQI(aqiData);
    generateSmartSummary(displayName, current, forecastDays, aqiData);
  } catch (err){
    showError(err.message || 'Error loading weather');
  }
}

// --- UI renderers ---
function renderCurrent(name, current){
  const icon = ICON_MAP[current.wcode] || 'mdi:weather-cloudy';
  currentInner.innerHTML = `
    <div style="display:flex;gap:14px;align-items:center;width:100%;">
      <div style="flex:1">
        <h2 style="margin:0">${escapeHtml(name)}</h2>
        <div class="current-desc small-muted">Updated: ${new Date(current.time).toLocaleString()}</div>
        <div style="margin-top:8px" class="current-temp">${Math.round(current.temp)}°C</div>
        <div class="current-desc small-muted">Wind: ${current.wind ?? '—'} m/s</div>
      </div>
      <div style="text-align:right">
        <span class="iconify" data-icon="${icon}" data-inline="false" style="font-size:64px;"></span>
      </div>
    </div>
  `;
}

function renderForecast(days){
  if(!Array.isArray(days) || days.length === 0){ forecastList.innerHTML = '<div class="small-muted">No forecast available.</div>'; return; }
  forecastList.innerHTML = days.map(d => {
    const w = d.wcode;
    const icon = ICON_MAP[w] || 'mdi:weather-partly-cloudy';
    const dayName = new Date(d.date).toLocaleDateString(undefined, { weekday: 'short' });
    const dateStr = new Date(d.date).toLocaleDateString();
    return `
      <div class="forecast-item">
        <div class="left">
          <div>
            <div class="dayname">${dayName}</div>
            <div class="small-muted">${dateStr}</div>
          </div>
        </div>
        <div style="text-align:right">
          <span class="iconify" data-icon="${icon}" data-inline="false"></span>
          <div style="font-weight:600">${Math.round(d.max)}° / ${Math.round(d.min)}°</div>
          <div class="small-muted">${weatherCodeToText(d.wcode)}</div>
        </div>
      </div>
    `;
  }).join('');
}

function renderAQI(aqi){
  if(!aqi){ aqiContent.innerHTML = '<div class="small-muted">AQI data not available</div>'; return; }
  const label = aqiLabel(aqi.aqi);
  aqiContent.innerHTML = `
    <div><span class="aqi-badge">${aqi.aqi ?? '—'}</span></div>
    <div style="margin-top:8px" class="small-muted">PM2.5: ${aqi.pm25 ?? '—'} µg/m³ • PM10: ${aqi.pm10 ?? '—'} µg/m³</div>
    <div style="margin-top:6px" class="small-muted">Air quality: ${label}</div>
  `;
}

// --- Simple rule-based "AI" summary generator ---
function generateSmartSummary(city, current, forecastDays, aqi){
  aiContent.textContent = 'Generating summary…';
  setTimeout(() => {
    const lines = [];

    // line 1: weather snapshot
    const wtext = weatherCodeToText(current.wcode);
    lines.push(`Today in ${city}, expect ${wtext} with a temperature around ${Math.round(current.temp)}°C.`);

    // line 2: nature/hillstation/travel tip
    const avgTemp = forecastDays.length ? (forecastDays.reduce((s,d)=>s + (d.max + d.min)/2, 0) / forecastDays.length) : current.temp;
    if(avgTemp <= 10){
      lines.push('Hills and hillstations will be chilly—pack warm layers and non-slip footwear for trails.');
    } else if(avgTemp <= 20){
      lines.push('Pleasant temperatures make outdoor walks and hill visits comfortable—ideal for scenic hikes.');
    } else {
      lines.push('Warm weather; stay hydrated and consider morning hikes to avoid midday heat.');
    }

    // line 3: environmental/disaster advisory
    if(aqi && typeof aqi.aqi !== 'undefined' && aqi.aqi !== null){
      const label = aqiLabel(aqi.aqi);
      if(aqi.aqi >= 4){
        lines.push(`Air quality is ${label}. Sensitive people should limit prolonged outdoor exertion.`);
      } else {
        lines.push(`Air quality is ${label}, suitable for most outdoor activities.`);
      }
    } else {
      lines.push('No immediate environmental advisories from available data.');
    }

    aiContent.innerHTML = lines.join(' ');
  }, 350); // small delay to feel interactive
}
function refreshAiSummary(){
  const h2 = currentInner.querySelector('h2');
  if(!h2) return;
  // regenerate summary from currently displayed UI: try to re-use last loaded data by forcing a re-fetch of recents[0]
  const recents = getRecents();
  if(recents.length) fetchByCity(recents[0]);
}

// --- Helpers ---
function weatherCodeToText(code){
  if(code === 0) return 'clear skies';
  if(code === 1 || code === 2) return 'partly cloudy skies';
  if(code === 3) return 'overcast/cloudy conditions';
  if([45,48].includes(code)) return 'fog or mist';
  if([51,53,55,61,63,80,81].includes(code)) return 'rain showers';
  if([56,57,71,73,75].includes(code)) return 'snow or sleet';
  if([95,96,99].includes(code)) return 'thunderstorms';
  return 'mixed weather';
}
function aqiLabel(n){
  if(n === null || n === undefined) return 'Unknown';
  if(n <= 1) return 'Good';
  if(n === 2) return 'Fair';
  if(n === 3) return 'Moderate';
  if(n === 4) return 'Poor';
  if(n >= 5) return 'Very Poor';
  return String(n);
}
function showError(msg){
  currentInner.innerHTML = `<div style="color:tomato;font-weight:600">Error: ${escapeHtml(msg)}</div>`;
  forecastList.innerHTML = '';
  aqiContent.innerHTML = '—';
  aiContent.textContent = 'Could not generate summary.';
}

// small utility to use recents from this file
function getRecents(){ try { return JSON.parse(localStorage.getItem(LS_RECENTS) || '[]'); } catch(e){ return []; } }

// expose functions globally if needed (keeps compatibility)
window.saveRecent = saveRecent;

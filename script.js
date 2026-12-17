/* WeatherTrip: type a country or city (in English) and get a 5-day forecast.
   Data: Open-Meteo (weather + geocoding) and REST Countries (country → capital). No API keys needed. */

const ICONS = {
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  rain:'<path d="M20 16.6A5 5 0 0 0 18 7h-1.3A8 8 0 1 0 4 15.3"/><path d="M8 19v2M8 13v2M16 19v2M16 13v2M12 15v2M12 21v2"/>',
  drizzle:'<path d="M20 16.6A5 5 0 0 0 18 7h-1.3A8 8 0 1 0 4 15.3"/><path d="M8 19v1M8 14v1M16 19v1M16 14v1M12 21v1M12 16v1"/>',
  bolt:'<path d="M19 16.9A5 5 0 0 0 18 7h-1.3A8 8 0 1 0 4 15.3"/><path d="M13 11l-4 6h6l-4 6"/>',
  cloud:'<path d="M18 10h-1.3A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>',
  moon:'<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
  up:'<path d="M12 19V5M5 12l7-7 7 7"/>',
  down:'<path d="M12 5v14M19 12l-7 7-7-7"/>',
  wind:'<path d="M9.6 4.6A2 2 0 1 1 11 8H2M12.6 19.4A2 2 0 1 0 14 16H2M17.7 7.7A2.5 2.5 0 1 1 19.5 12H2"/>',
  drop:'<path d="M12 2.7l5.7 5.7a8 8 0 1 1-11.3 0z"/>',
  therm:'<path d="M14 14.8V3.5a2.5 2.5 0 0 0-5 0v11.3a4.5 4.5 0 1 0 5 0z"/>'
};

const $ = (id) => document.getElementById(id);
const svg = (name, cls = '', extra = '') =>
  `<svg viewBox="0 0 24 24" class="${cls}" ${extra}>${ICONS[name]}</svg>`;

const state = { view: 'today', unit: 'C', data: null, random: null };

const RANDOM_CITIES = [
  { city: 'Paris', country: 'France', lat: 48.8566, lon: 2.3522 },
  { city: 'Tokyo', country: 'Japan', lat: 35.6762, lon: 139.6503 },
  { city: 'Dubai', country: 'United Arab Emirates', lat: 25.2048, lon: 55.2708 },
  { city: 'Reykjavik', country: 'Iceland', lat: 64.1466, lon: -21.9426 },
  { city: 'Sydney', country: 'Australia', lat: -33.8688, lon: 151.2093 },
  { city: 'Rome', country: 'Italy', lat: 41.9028, lon: 12.4964 },
  { city: 'Cape Town', country: 'South Africa', lat: -33.9249, lon: 18.4241 },
  { city: 'Toronto', country: 'Canada', lat: 43.6532, lon: -79.3832 },
  { city: 'Bangkok', country: 'Thailand', lat: 13.7563, lon: 100.5018 },
  { city: 'Lisbon', country: 'Portugal', lat: 38.7223, lon: -9.1393 }
];

/* ---------- helpers ---------- */

// Open-Meteo weather code → [label, icon]
function describe(code) {
  if (code === 0) return ['Clear sky', 'sun'];
  if (code <= 2) return ['Partly cloudy', 'cloud'];
  if (code === 3) return ['Overcast', 'cloud'];
  if (code === 45 || code === 48) return ['Fog', 'cloud'];
  if (code >= 51 && code <= 57) return ['Drizzle', 'drizzle'];
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return ['Rain', 'rain'];
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ['Snow', 'cloud'];
  if (code >= 95) return ['Thunderstorm', 'bolt'];
  return ['Cloudy', 'cloud'];
}

const temp = (c) => Math.round(state.unit === 'C' ? c : (c * 9) / 5 + 32) + '°';

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

function setStatus(text, isError = false) {
  const el = $('st');
  el.textContent = text;
  el.classList.toggle('err', isError);
}

/* ---------- finding the place ---------- */

async function geocodeCity(name) {
  const j = await getJSON(
    'https://geocoding-api.open-meteo.com/v1/search?name=' +
      encodeURIComponent(name) + '&count=1&language=en&format=json'
  );
  const p = j.results && j.results[0];
  return p ? { lat: p.latitude, lon: p.longitude, city: p.name, country: p.country || '' } : null;
}

// A country name gives its capital; anything else is treated as a city.
async function resolvePlace(query) {
  try {
    const j = await getJSON(
      'https://restcountries.com/v3.1/name/' + encodeURIComponent(query) +
        '?fullText=true&fields=name,capital,capitalInfo'
    );
    const c = j[0];
    const capital = c.capital && c.capital[0];
    const ll = c.capitalInfo && c.capitalInfo.latlng;
    if (capital) {
      if (ll && ll.length === 2) {
        return { lat: ll[0], lon: ll[1], city: capital, country: c.name.common };
      }
      const g = await geocodeCity(capital);
      if (g) return { ...g, city: capital, country: c.name.common };
    }
  } catch (e) {
    /* not a country (404) → fall through to city search */
  }
  return geocodeCity(query);
}

/* ---------- loading the weather ---------- */

async function fetchWeather(place) {
  const url =
    'https://api.open-meteo.com/v1/forecast?latitude=' + place.lat + '&longitude=' + place.lon +
    '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code,is_day' +
    '&hourly=temperature_2m,relative_humidity_2m,weather_code' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min' +
    '&forecast_days=5&timezone=auto';
  const j = await getJSON(url);
  const cur = j.current, d = j.daily, h = j.hourly;

  const slots = [9, 12, 15, 18, 21].map((hr) => ({
    hr, t: h.temperature_2m[hr], hum: h.relative_humidity_2m[hr], code: h.weather_code[hr]
  }));

  const days = d.time.map((date, i) => {
    const hs = h.relative_humidity_2m.slice(i * 24, i * 24 + 24);
    return {
      date,
      hi: d.temperature_2m_max[i],
      lo: d.temperature_2m_min[i],
      code: d.weather_code[i],
      hum: hs.reduce((a, b) => a + b, 0) / hs.length
    };
  });

  return { place, cur, slots, days };
}

async function useMyLocation() {
  if (!navigator.geolocation) {
    setStatus('Geolocation is not supported by this browser.', true);
    return;
  }

  setStatus('Getting your location…');
  $('locationBtn').disabled = true;
  navigator.geolocation.getCurrentPosition(async (position) => {
    const { latitude, longitude } = position.coords;
    let place = { lat: latitude, lon: longitude, city: 'My location', country: 'Current position' };

    try {
      const info = await getJSON(
        'https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' +
          latitude + '&longitude=' + longitude + '&localityLanguage=en'
      );
      place = {
        lat: latitude,
        lon: longitude,
        city: info.city || info.locality || info.principalSubdivision || 'My location',
        country: info.countryName || 'Current position'
      };
    } catch (e) {
      /* Coordinates are still enough to load the forecast. */
    }

    try {
      state.data = await fetchWeather(place);
      $('q').placeholder = place.city + ', ' + place.country;
      setStatus('');
      render();
      await loadRandomCity(place);
    } catch (e) {
      setStatus('Could not load the weather for your location.', true);
    } finally {
      $('locationBtn').disabled = false;
    }
  }, (error) => {
    $('locationBtn').disabled = false;
    setStatus(error.code === 1
      ? 'Location access was denied. Allow it in the browser to use this feature.'
      : 'Could not determine your location.', true);
  }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  })[char]);
}

function packingList(data) {
  const items = ['Comfortable shoes', 'Phone charger'];
  const today = data.days[0];
  const code = data.cur.weather_code;
  const tempValue = data.cur.temperature_2m;

  if (code >= 51 && code <= 82) items.push('Umbrella', 'Raincoat');
  if (code >= 95) items.push('Umbrella', 'Waterproof shoes');
  if (code >= 71 && code <= 86) items.push('Warm coat', 'Gloves');
  if (tempValue < 10 || today.lo < 10) items.push('Warm jacket');
  if (tempValue >= 18 && tempValue < 28) items.push('Light jacket');
  if (tempValue >= 28) items.push('Water bottle', 'Sun hat', 'Sunscreen');
  if (data.cur.wind_speed_10m >= 20) items.push('Windbreaker');
  if (data.cur.relative_humidity_2m >= 75) items.push('Waterproof bag');
  return [...new Set(items)];
}

async function loadRandomCity(originPlace) {
  const pool = RANDOM_CITIES.filter((place) =>
    place.city !== (originPlace && originPlace.city) &&
    place.country !== (originPlace && originPlace.country)
  );
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  try {
    state.random = await fetchWeather(chosen);
    renderComparison();
  } catch (e) {
    setStatus('Could not load the random city comparison.', true);
  }
}

function renderComparison() {
  const section = $('comparison');
  if (!state.data || !state.random) {
    section.hidden = true;
    return;
  }

  const local = state.data;
  const random = state.random;
  const difference = Math.round(random.cur.temperature_2m - local.cur.temperature_2m);
  const direction = difference > 0 ? 'warmer' : difference < 0 ? 'colder' : 'the same temperature';
  const packing = packingList(random);
  section.hidden = false;
  section.innerHTML =
    '<div class="compare-grid">' +
      '<div class="compare-city"><h3>My location</h3>' +
        '<p><strong>' + escapeHTML(local.place.city) + ', ' + escapeHTML(local.place.country) + '</strong></p>' +
        '<p>' + temp(local.cur.temperature_2m) + ' · ' + Math.round(local.cur.wind_speed_10m) + ' km/h</p>' +
        '<p>' + Math.round(local.cur.relative_humidity_2m) + '% humidity</p></div>' +
      '<div class="compare-city"><h3>Random destination</h3>' +
        '<p><strong>' + escapeHTML(random.place.city) + ', ' + escapeHTML(random.place.country) + '</strong></p>' +
        '<p>' + temp(random.cur.temperature_2m) + ' · ' + Math.round(random.cur.wind_speed_10m) + ' km/h</p>' +
        '<p>' + Math.round(random.cur.relative_humidity_2m) + '% humidity</p></div>' +
      '<div class="compare-city"><h3>What to take</h3>' +
        '<ul class="pack-list">' + packing.map((item) => '<li>' + escapeHTML(item) + '</li>').join('') + '</ul></div>' +
      '<p class="compare-note">' +
        (difference === 0
          ? random.place.city + ' has roughly the same temperature as ' + local.place.city + '.'
          : random.place.city + ' is ' + Math.abs(difference) + '° ' + direction + ' than ' + local.place.city + '.') +
      '</p>' +
    '</div>';
}

async function load(query) {
  const q = $('q');
  setStatus('Looking up ' + query + '…');
  q.disabled = true;
  try {
    const place = await resolvePlace(query);
    if (!place) {
      setStatus('Not found. Please type a country or city in English, e.g. Japan or Paris.', true);
      return;
    }
    state.data = await fetchWeather(place);
    q.placeholder = place.city + ', ' + place.country;
    setStatus('');
    render();
  } catch (e) {
    setStatus('Could not load the weather. Check your internet connection and try again.', true);
  } finally {
    q.disabled = false;
    q.value = '';
    q.focus();
  }
}

/* ---------- rendering ---------- */

function card(active, title, subtitle, tempText, hum, icon) {
  return (
    '<div class="card' + (active ? ' on' : '') + '"><div>' +
    '<div class="t">' + title + '</div>' +
    '<div class="s">' + subtitle + '</div>' +
    '<div class="m">' + svg('therm') + tempText + '</div>' +
    '<div class="m">' + svg('drop') + Math.round(hum) + '%</div>' +
    '</div>' + svg(icon, 'ic ' + icon) + '</div>'
  );
}

function render() {
  const D = state.data;
  if (!D) return;
  const { place, cur, slots, days } = D;
  const [sky] = describe(cur.weather_code);
  const today = days[0];

  const hero = $('hero');
  hero.className = 'hero' + (cur.is_day ? ' day' : '');
  hero.innerHTML =
    '<div><div class="city"></div><div class="country"></div>' +
    '<div class="big">' + temp(cur.temperature_2m) + '</div></div>' +
    '<div class="side">' +
    svg(cur.is_day ? 'sun' : 'moon', 'mo', 'style="stroke-width:1.2"') +
    '<div class="stats">' +
    '<div style="justify-content:flex-end;gap:12px">' + sky + '</div>' +
    '<div>' + svg('up') + temp(today.hi) + '</div>' +
    '<div>' + svg('down') + temp(today.lo) + '</div>' +
    '<div>' + svg('wind') + Math.round(cur.wind_speed_10m) + 'km/h</div>' +
    '<div>' + svg('drop') + Math.round(cur.relative_humidity_2m) + '%</div>' +
    '</div></div>';
  // names come from an external API, so insert them as text, not HTML
  hero.querySelector('.city').textContent = place.city;
  hero.querySelector('.country').textContent = place.country;

  let html = '';
  if (state.view === 'today') {
    slots.forEach((s, i) => {
      const [label, icon] = describe(s.code);
      html += card(i === 0, 'Today · ' + s.hr + ':00', label, temp(s.t), s.hum, icon);
    });
  } else {
    days.forEach((day, i) => {
      const [label, icon] = describe(day.code);
      const name = new Date(day.date + 'T12:00:00').toLocaleDateString('en-GB', {
        weekday: 'short', day: 'numeric'
      });
      html += card(i === 0, name, label, temp(day.hi) + ' / ' + temp(day.lo), day.hum, icon);
    });
  }
  $('cards').innerHTML = html;
}

/* ---------- page chrome ---------- */

function tick() {
  const now = new Date();
  $('now').textContent = now.toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'short' });
  $('date').textContent = now.toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });
}

function bindSwitch(selector, key, attr) {
  const buttons = document.querySelectorAll(selector);
  buttons.forEach((b) => {
    b.addEventListener('click', () => {
      state[key] = b.dataset[attr];
      buttons.forEach((x) => x.classList.toggle('on', x === b));
      render();
    });
  });
}

$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('q').value.trim();
  if (v) load(v);
});

bindSwitch('.tabs button', 'view', 'v');
bindSwitch('.unit button', 'unit', 'u');

tick();
setInterval(tick, 30000);
load('New York');

(() => {
  const countryInput = document.getElementById('country');
  const countryTrigger = document.getElementById('countryTrigger');
  const countryModal = document.getElementById('countryModal');
  const countryList = document.getElementById('countryList');
  const countrySearch = document.getElementById('countrySearch');
  const countryClose = document.getElementById('countryClose');
  const lifeValueEl = document.getElementById('lifeValue');
  const heightCmEl = document.getElementById('heightCm');
  const weightKgEl = document.getElementById('weightKg');
  const smokingEl = document.getElementById('smoking');
  const alcoholEl = document.getElementById('alcohol');
  const ageYearsEl = document.getElementById('ageYears');
  const progressBar = document.getElementById('progressBar');
  const ggBanner = document.getElementById('ggBanner');

  const WB_BASE = 'https://api.worldbank.org/v2';
  const INDICATOR = 'SP.DYN.LE00.IN'; // Life expectancy at birth, total (years)

  // Cache life expectancy by country code to avoid repeat fetches
  const lifeCache = new Map();

  function setDisplay(valueText) {
    if (typeof valueText === 'string' && /^\d+%$/.test(valueText)) {
      const num = valueText.slice(0, -1);
      lifeValueEl.innerHTML = `<span class="num">${num}</span><span class="unit">%</span>`;
    } else {
      lifeValueEl.textContent = valueText;
    }
  }

  let countriesData = [];

  function iso2ToFlag(iso2) {
    if (!iso2 || iso2.length !== 2) return '🏳️';
    const codePoints = [...iso2.toUpperCase()].map(c => 127397 + c.charCodeAt(0));
    return String.fromCodePoint(...codePoints);
  }

  function flagImgHTML(iso2, name) {
    const cc = (iso2 || '').toLowerCase();
    if (!cc || cc.length !== 2) return `<span class="flag">${iso2ToFlag(iso2 || '')}</span>`;
    const src = `https://flagcdn.com/w20/${cc}.png`;
    const src2 = `https://flagcdn.com/w40/${cc}.png 2x`;
    return `<img class="flag-img" alt="${name} flag" src="${src}" srcset="${src2}" width="20" height="14" loading="lazy" referrerpolicy="no-referrer" />`;
  }

  function openCountryModal() {
    if (!countryModal) return;
    countryModal.hidden = false;
    countryTrigger?.setAttribute('aria-expanded', 'true');
    countrySearch?.focus();
  }

  function closeCountryModal() {
    if (!countryModal) return;
    countryModal.hidden = true;
    countryTrigger?.setAttribute('aria-expanded', 'false');
    countryTrigger?.focus();
  }

  function renderCountryList(list) {
    if (!countryList) return;
    countryList.innerHTML = '';
    list.forEach(c => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'country-item';
      btn.setAttribute('role', 'option');
      btn.dataset.id = c.id; // WB ISO3
      btn.innerHTML = `${flagImgHTML(c.iso2, c.name)}<span class="name">${c.name}</span>`;
      countryList.appendChild(btn);
    });
  }

  async function populateCountries() {
    try {
      // Pull all countries (exclude aggregates)
      const url = `${WB_BASE}/country?format=json&per_page=400`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const data = await res.json();
      const [, countries] = data; // [meta, countries]

      countriesData = countries
        .filter(c => c.region && c.region.value !== 'Aggregates')
        .map(c => ({ id: c.id, name: c.name, iso2: c.iso2Code }))
        .sort((a, b) => a.name.localeCompare(b.name));

      renderCountryList(countriesData);
    } catch (err) {
      console.error('Failed to load countries:', err);
      if (countryList) countryList.innerHTML = '<div style="padding:12px; color:#ccc;">Failed to load countries</div>';
    }
  }

  async function fetchLifeExpectancy(countryId) {
    if (lifeCache.has(countryId)) return lifeCache.get(countryId);
    // Fetch most recent non-null value
    const url = `${WB_BASE}/country/${countryId}/indicator/${INDICATOR}?format=json&per_page=60`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const data = await res.json();
    const [, series] = data; // [meta, series]
    const record = Array.isArray(series) ? series.find(r => r.value != null) : null;
    const value = record?.value ?? null;
    if (value == null) throw new Error('No data for selected country');
    lifeCache.set(countryId, value);
    return value;
  }

  function clamp(n, min, max) { return Math.min(Math.max(n, min), max); }

  let celebrated = false;

  function fireConfetti() {
    if (typeof confetti !== 'function') return;
    const defaults = { origin: { y: 0.6 } };
    confetti({ ...defaults, particleCount: 140, spread: 70, startVelocity: 45 });
    confetti({ ...defaults, particleCount: 180, spread: 120, startVelocity: 55, scalar: 0.9 });
    confetti({ ...defaults, particleCount: 120, spread: 100, decay: 0.9 });
  }

  function showBanner() {
    if (!ggBanner) return;
    ggBanner.hidden = false;
    clearTimeout(showBanner._t);
    showBanner._t = setTimeout(() => { ggBanner.hidden = true; }, 10000);
  }

  async function updateEstimate() {
    const countryId = countryInput.value;
    const ageYears = ageYearsEl && ageYearsEl.value !== '' ? parseFloat(ageYearsEl.value) : NaN;
    if (!countryId || Number.isNaN(ageYears)) {
      setDisplay('--%');
      if (progressBar) progressBar.style.strokeDashoffset = '339.292';
      return;
    }

    setDisplay('…');
    try {
      const leBirth = await fetchLifeExpectancy(countryId); // years at birth
      const usedAge = ageYears;

      // Build total life expectancy adjustment (years)
      let adjYears = 0;
      // BMI
      const hCm = parseFloat(heightCmEl?.value ?? '');
      const wKg = parseFloat(weightKgEl?.value ?? '');
      if (!Number.isNaN(hCm) && hCm > 0 && !Number.isNaN(wKg) && wKg > 0) {
        const hM = hCm / 100;
        const bmi = wKg / (hM * hM);
        if (bmi < 18.5) adjYears += -2.5;
        else if (bmi < 25) adjYears += 0;
        else if (bmi < 30) adjYears += -0.5;
        else if (bmi < 35) adjYears += -3;
        else if (bmi < 40) adjYears += -6;
        else adjYears += -8;
      }

      // Smoking
      const smokes = (smokingEl?.value ?? 'no') === 'yes';
      if (smokes) adjYears += -10;

      // Alcohol
      const dpwRaw = alcoholEl && alcoholEl.value !== '' ? parseFloat(alcoholEl.value) : NaN;
      if (!Number.isNaN(dpwRaw) && dpwRaw >= 0) {
        if (dpwRaw <= 7) adjYears += 0;
        else if (dpwRaw <= 14) adjYears += -0.5;
        else if (dpwRaw <= 21) adjYears += -1.5;
        else if (dpwRaw <= 35) adjYears += -4;
        else adjYears += -5;
      }

      const totalLE = Math.max(1, leBirth + adjYears);
      const percent = clamp((usedAge / totalLE) * 100, 0, 100);
      const shown = `${Math.round(percent)}%`;
      setDisplay(shown);

      if (progressBar) {
        const circumference = 339.292; // 2πr with r=54
        const offset = circumference * (1 - percent / 100);
        progressBar.style.strokeDashoffset = String(offset);
      }

      if (percent >= 100 && !celebrated) {
        celebrated = true;
        fireConfetti();
        showBanner();
      } else if (percent < 100) {
        celebrated = false;
      }
    } catch (err) {
      console.error(err);
      setDisplay('—');
    }
  }

  // Init
  populateCountries();
  // Ensure modal is hidden on load regardless of CSS
  if (countryModal) countryModal.hidden = true;
  countryTrigger?.setAttribute('aria-expanded', 'false');
  // Country modal interactions
  countryTrigger?.addEventListener('click', openCountryModal);
  countryClose?.addEventListener('click', closeCountryModal);
  countryModal?.addEventListener('click', (e) => {
    if (e.target === countryModal) closeCountryModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !countryModal?.hidden) closeCountryModal();
  });
  countrySearch?.addEventListener('input', () => {
    const q = countrySearch.value.trim().toLowerCase();
    const filtered = q
      ? countriesData.filter(c => c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q))
      : countriesData;
    renderCountryList(filtered);
  });
  countryList?.addEventListener('click', (e) => {
    const btn = e.target.closest('.country-item');
    if (!btn) return;
    const id = btn.dataset.id;
    const pick = countriesData.find(c => c.id === id);
    if (!pick) return;
    countryInput.value = pick.id;
    const flagEl = countryTrigger?.querySelector('.flag');
    const labelEl = countryTrigger?.querySelector('.country-label');
    if (flagEl) flagEl.innerHTML = flagImgHTML(pick.iso2, pick.name);
    if (labelEl) labelEl.textContent = pick.name;
    closeCountryModal();
    updateEstimate();
  });
  ageYearsEl?.addEventListener('input', updateEstimate);
  heightCmEl?.addEventListener('input', updateEstimate);
  weightKgEl?.addEventListener('input', updateEstimate);
  smokingEl?.addEventListener('change', updateEstimate);
  alcoholEl?.addEventListener('input', updateEstimate);
})();

// Plain-language glossary, accessible popover controller, Wilson 95% CI,
// and human-readable explanations for common EuroSAT land-cover confusions.

export const GLOSSARY = {
  en: {
    ece: {
      label: 'Calibration error (ECE)',
      def: 'The average gap between how sure the model says it is and how often it is actually right—0% means perfectly honest.',
    },
    brier: {
      label: 'Probability error (Brier)',
      def: 'Measures how far the model’s confidence scores sit from the true yes-or-no outcome, where lower is better.',
    },
    logloss: {
      label: 'Surprise penalty (Log-Loss)',
      def: 'Punishes confident mistakes heavily, so a model that guesses wrong at 99% pays a much bigger score than one that admits doubt.',
    },
    temperature: {
      label: 'Confidence adjustment (T*)',
      def: 'A single dial learned on separate practice photos that softens or sharpens the model’s confidence without changing its top guess.',
    },
    lac: {
      label: 'Safety-net rule (LAC)',
      def: 'Uses a simple cutoff from separate photos to decide whether the model’s best guess is solid enough to keep or flag as unsure.',
    },
    gradcam: {
      label: 'AI focus map (Grad-CAM)',
      def: 'A colored overlay that highlights which parts of the satellite photo pushed the model toward its guess.',
    },
    safety_net: {
      label: 'Safety-net coverage',
      def: 'The share of photos where the model’s safe answer still includes the true land type instead of giving a wrong solo guess.',
    },
    unsure: {
      label: '"Unsure" flag',
      def: 'A built-in pause button where the model holds back its guess when confidence drops below the cutoff needed to stay reliable.',
    },
  },
  id: {
    ece: {
      label: 'Galat kalibrasi (ECE)',
      def: 'Rata-rata selisih antara seberapa yakin model mengaku dan seberapa sering ia benar—0% artinya jujur sempurna.',
    },
    brier: {
      label: 'Galat probabilitas (Brier)',
      def: 'Mengukur seberapa jauh skor keyakinan model dari jawaban benar atau salah yang sebenarnya, makin rendah makin baik.',
    },
    logloss: {
      label: 'Penalti terlalu yakin (Log-Loss)',
      def: 'Menghukum keras tebakan yang salah tapi sangat yakin, sehingga model yang ragu saat keliru mendapat nilai lebih baik.',
    },
    temperature: {
      label: 'Penyetelan keyakinan (T*)',
      def: 'Satu angka penyetel dari foto terpisah yang meredam atau menajamkan skor yakin tanpa mengubah tebakan utama model.',
    },
    lac: {
      label: 'Aturan jaring pengaman (LAC)',
      def: 'Memakai satu batas skor dari foto terpisah untuk menentukan apakah tebakan terbaik model cukup kuat atau perlu ditandai ragu.',
    },
    gradcam: {
      label: 'Peta fokus AI (Grad-CAM)',
      def: 'Lapisan warna yang menandai bagian foto satelit mana yang paling memengaruhi tebakan model.',
    },
    safety_net: {
      label: 'Cakupan jaring pengaman',
      def: 'Porsi foto yang jawaban amannya tetap memuat jenis lahan asli, alih-alih memberi satu tebakan salah yang terlalu yakin.',
    },
    unsure: {
      label: 'Penanda "Ragu"',
      def: 'Tombol jeda otomatis saat model menahan tebakan karena skor yakinnya berada di bawah batas aman.',
    },
  },
};

const CONFUSION_EXPLANATIONS = {
  'AnnualCrop::PermanentCrop': {
    en: 'Both show neat rows of farmland from above, and a 64×64 image rarely reveals whether plants are seasonal crops or perennial orchards.',
    id: 'Keduanya sama-sama berupa petak kebun atau sawah berbaris rapi, dan citra 64×64 sulit membedakan tanaman semusim dari pohon tahunan.',
  },
  'HerbaceousVegetation::PermanentCrop': {
    en: 'Low green bushes, young orchards, and unmowed scrub share similar patchy textures when seen from straight overhead.',
    id: 'Semak hijau rendah, kebun muda, dan vegetasi liar memiliki tekstur bercak yang mirip bila dilihat lurus dari atas.',
  },
  'HerbaceousVegetation::Pasture': {
    en: 'Grazed meadows and wild grassland share nearly identical green tones and smooth cover in low-resolution RGB photos.',
    id: 'Padang rumput ternak dan padang herba liar memiliki warna hijau serta tekstur halus yang hampir sama di citra RGB resolusi rendah.',
  },
  'AnnualCrop::Pasture': {
    en: 'Newly sprouted fields and uniform green pastures can look like flat, featureless green rectangles from space.',
    id: 'Lahan tanaman yang baru tumbuh dan padang rumput rata sering tampak sama-sama seperti bidang hijau polos dari luar angkasa.',
  },
  'Highway::River': {
    en: 'Both form long, narrow ribbons cutting across the landscape, which simple color and texture clues easily mix up.',
    id: 'Keduanya membentuk pita panjang dan sempit yang membelah lanskap, sehingga mudah tertukar jika hanya melihat warna dan tekstur.',
  },
  'Industrial::Residential': {
    en: 'Dense rooftops, asphalt yards, and street grids create comparable gray-and-white blocks when individual buildings are only a few pixels wide.',
    id: 'Atap rapat, pelataran aspal, dan jaringan jalan sama-sama membentuk blok abu-abu putih saat ukuran bangunan hanya beberapa piksel.',
  },
  'Forest::HerbaceousVegetation': {
    en: 'Thick shrubs and sparse woodland produce overlapping dark-green textures without height or infrared cues.',
    id: 'Semak lebat dan hutan jarang menghasilkan tekstur hijau gelap yang serupa tanpa informasi tinggi kanopi atau inframerah.',
  },
  'River::SeaLake': {
    en: 'Wide rivers and coastal or lake inlets display the same smooth dark water surface across a small tile.',
    id: 'Sungai lebar serta muara danau atau laut sama-sama menampilkan permukaan air gelap yang mulus pada potongan citra kecil.',
  },
  'Highway::Industrial': {
    en: 'Wide paved roads, parking aprons, and warehouse roofs reflect light in very similar bright-gray strips.',
    id: 'Jalan aspal lebar, area parkir, dan atap gudang memantulkan warna abu-abu terang yang sangat mirip.',
  },
  'AnnualCrop::HerbaceousVegetation': {
    en: 'Fallow or uneven farmland can blend into neighboring wild greenery before clear plow lines stand out.',
    id: 'Lahan pertanian yang sedang bera atau tidak rata mudah terlihat seperti vegetasi liar di sekitarnya.',
  },
  'Highway::Residential': {
    en: 'Suburban avenues lined with small roofs combine gray pavement and building edges in the same frame.',
    id: 'Jalan utama yang melintasi perumahan memadukan aspal abu-abu dan deretan atap kecil dalam satu bingkai.',
  },
  'Forest::Pasture': {
    en: 'Tree-lined field borders and shaded edges darken small pasture tiles enough to resemble woodland.',
    id: 'Batas padang rumput yang dikelilingi pohon dan bayangan bisa membuat warna hijau tampak cukup gelap seperti hutan.',
  },
};

function escAttr(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function getDict(lang) {
  return GLOSSARY[lang] || GLOSSARY.en;
}

export function termHelpBtn(termKey, lang = 'en') {
  const dict = getDict(lang);
  const entry = dict[termKey] || GLOSSARY.en[termKey];
  if (!entry) return '';
  const aria = lang === 'id'
    ? `Apa itu ${entry.label}?`
    : `What is ${entry.label}?`;
  return `<button type="button" class="help-btn" data-glossary="${escAttr(termKey)}" aria-label="${escAttr(aria)}" aria-expanded="false" title="${escAttr(entry.label)}">?</button>`;
}

export function wilsonCI(k, n, z = 1.959964) {
  if (!Number.isFinite(n) || n <= 0) return { low: 0, high: 1 };
  const clampedK = Math.max(0, Math.min(n, k));
  const p = clampedK / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / denom;
  return {
    low: Math.max(0, Math.min(1, center - half)),
    high: Math.max(0, Math.min(1, center + half)),
  };
}

export function confusionExplanation(trueClass, predClass, lang = 'en') {
  const locale = lang === 'id' ? 'id' : 'en';
  if (trueClass === predClass) {
    return locale === 'id'
      ? 'Jenis lahan ini ditebak dengan benar oleh model.'
      : 'The model matched this land type correctly.';
  }
  const key = [String(trueClass || ''), String(predClass || '')].sort().join('::');
  const entry = CONFUSION_EXPLANATIONS[key];
  if (entry) return entry[locale];
  return locale === 'id'
    ? 'Pada resolusi 64×64 tanpa inframerah, pola warna dan tekstur kedua jenis lahan ini dapat tampak serupa di batas petak.'
    : 'At 64×64 resolution without infrared bands, the color and texture patterns of these two land types can overlap near patch borders.';
}

let activePopoverState = null;

function ensurePopoverEl() {
  let pop = document.getElementById('glossary-popover');
  if (!pop) {
    pop = document.createElement('div');
    pop.id = 'glossary-popover';
    pop.className = 'glossary-popover';
    pop.setAttribute('role', 'tooltip');
    pop.hidden = true;
    document.body.appendChild(pop);
  }
  return pop;
}

function positionPopover(pop, btn) {
  const margin = 12;
  const gap = 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const computed = window.getComputedStyle(pop).position;
  const isFixed = computed === 'fixed';
  if (computed === 'static') {
    pop.style.position = 'fixed';
  }
  const useFixed = isFixed || computed === 'static';
  pop.style.maxWidth = `${Math.max(180, Math.min(300, vw - margin * 2))}px`;
  pop.style.left = '0px';
  pop.style.top = '0px';

  const btnRect = btn.getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();

  let left = btnRect.left + btnRect.width / 2 - popRect.width / 2;
  left = Math.max(margin, Math.min(vw - popRect.width - margin, left));

  let top = btnRect.bottom + gap;
  if (top + popRect.height > vh - margin && btnRect.top - gap - popRect.height >= margin) {
    top = btnRect.top - gap - popRect.height;
  } else {
    top = Math.max(margin, Math.min(vh - popRect.height - margin, top));
  }

  if (!useFixed) {
    left += window.scrollX;
    top += window.scrollY;
  }
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

export function initGlossaryPopover(getLang = () => 'en') {
  if (activePopoverState) {
    activePopoverState.getLang = getLang;
    return activePopoverState.close;
  }

  const pop = ensurePopoverEl();
  const state = { activeBtn: null, getLang, close: null };

  const close = ({ restoreFocus = false } = {}) => {
    if (!state.activeBtn && pop.hidden) return;
    const prev = state.activeBtn;
    if (prev) {
      prev.setAttribute('aria-expanded', 'false');
      if (prev.getAttribute('aria-describedby') === pop.id) {
        prev.removeAttribute('aria-describedby');
      }
    }
    state.activeBtn = null;
    pop.hidden = true;
    if (restoreFocus && prev && prev.isConnected) {
      prev.focus();
    }
  };
  state.close = close;

  const openFor = (btn) => {
    const termKey = btn.dataset.glossary;
    const lang = state.getLang() === 'id' ? 'id' : 'en';
    const entry = getDict(lang)[termKey] || GLOSSARY.en[termKey];
    if (!entry) return;

    if (state.activeBtn && state.activeBtn !== btn) {
      state.activeBtn.setAttribute('aria-expanded', 'false');
      if (state.activeBtn.getAttribute('aria-describedby') === pop.id) {
        state.activeBtn.removeAttribute('aria-describedby');
      }
    }

    pop.textContent = '';
    const title = document.createElement('strong');
    title.className = 'glossary-popover-title';
    title.textContent = entry.label;
    const body = document.createElement('p');
    body.className = 'glossary-popover-body';
    body.textContent = entry.def;
    pop.append(title, body);

    pop.hidden = false;
    state.activeBtn = btn;
    btn.setAttribute('aria-expanded', 'true');
    btn.setAttribute('aria-describedby', pop.id);
    positionPopover(pop, btn);
  };

  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-glossary]');
    if (btn) {
      e.stopPropagation();
      if (state.activeBtn === btn && !pop.hidden) {
        close();
      } else {
        openFor(btn);
      }
      return;
    }
    if (!pop.hidden && !pop.contains(e.target)) {
      close();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !pop.hidden) {
      close({ restoreFocus: true });
    }
  });

  window.addEventListener('resize', () => {
    if (!pop.hidden && state.activeBtn && state.activeBtn.isConnected) {
      positionPopover(pop, state.activeBtn);
    } else {
      close();
    }
  });

  window.addEventListener('scroll', () => {
    if (pop.hidden || !state.activeBtn) return;
    if (!state.activeBtn.isConnected) {
      close();
      return;
    }
    const r = state.activeBtn.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) {
      close();
    } else {
      positionPopover(pop, state.activeBtn);
    }
  }, { passive: true });

  activePopoverState = state;
  return close;
}

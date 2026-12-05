// Poké Atlas main controller: sidebar navigation, specimen tabs, museum catalogue card,
// and viewer toolbar / keyboard bindings.

import { SPECIMENS, SECTIONS } from './data.js';
import { createViewer } from './viewer.js';
import { initSearch } from './search.js';

const hero = document.getElementById('hero');
const canvas = document.getElementById('gl');
const navEl = document.getElementById('nav');
const tabsEl = document.getElementById('tabs');
const stage = document.getElementById('stage');
const fallbackEl = document.getElementById('fallback');
const loaderEl = document.getElementById('loader');
const scaleEl = document.getElementById('scale');
const captionEl = document.getElementById('caption');
const detailEl = document.getElementById('detail');
const cardEl = document.getElementById('card');
const featImg = document.getElementById('featImg');
const featTitle = document.getElementById('featTitle');
const featText = document.getElementById('featText');
const featLink = document.getElementById('featLink');
const zoomInBtn = document.getElementById('zoomIn');
const zoomOutBtn = document.getElementById('zoomOut');
const expandBtn = document.getElementById('expand');
const lightBtn = document.getElementById('light');
const shinyBtn = document.getElementById('shiny');
const turnLBtn = document.getElementById('turnL');
const turnFullBtn = document.getElementById('turnFull');
const turnRBtn = document.getElementById('turnR');
const searchBox = document.getElementById('searchBox');
const searchLabel = document.getElementById('searchLabel');
const searchInput = document.getElementById('searchInput');
const searchMenu = document.getElementById('searchMenu');
const helpBtn = document.getElementById('helpBtn');
const helpPop = document.getElementById('helpPop');
const randomBtn = document.getElementById('randomBtn');

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

let activeSection = 'featured';
let visibleList = [];
let activeIdx = -1;
let isShiny = false;
let isDusk = false;
let isFocus = false;

function updateZoomUI(z) {
  zoomInBtn.classList.toggle('on', z >= 1);
  zoomOutBtn.classList.toggle('on', z < 1);
  const closeupBtn = document.getElementById('closeup');
  if (closeupBtn) closeupBtn.setAttribute('aria-pressed', String(z > 2.2));
}

const viewer = createViewer({
  hero,
  canvas,
  stage,
  loaderEl,
  reducedMotion,
  onZoomChange: updateZoomUI,
});

function getSectionSpecimens(secId) {
  return secId === 'all'
    ? SPECIMENS
    : SPECIMENS.filter((s) => s.sections.includes(secId));
}

function renderNav() {
  navEl.innerHTML = '';
  for (const sec of SECTIONS) {
    const count = getSectionSpecimens(sec.id).length;
    const li = document.createElement('li');
    const btn = document.createElement('button');
    if (sec.id === activeSection) btn.setAttribute('aria-current', 'page');
    const sub = sec.id === 'featured' || sec.id === 'all' ? '' : `${count} entries`;
    btn.innerHTML = `<svg class="ico"><use href="#${sec.icon}"/></svg><span>${sec.label}${sub ? `<small>${sub}</small>` : ''}</span>`;
    btn.addEventListener('click', () => {
      if (activeSection === sec.id) return;
      activeSection = sec.id;
      renderNav();
      buildTabs(0);
    });
    li.appendChild(btn);
    navEl.appendChild(li);
  }
}

function eraPct(year) {
  return clamp(((year - 1996) / (2026 - 1996)) * 100, 0, 99.2);
}

function paintInfo(s, shiny, instant = false) {
  const fill = () => {
    const img = shiny && s.hasShiny ? s.shinyImage : s.image;
    const fromP = eraPct(s.era[0]);
    const toP = eraPct(s.era[1]);
    const wP = Math.max(1.6, toP - fromP);
    const leftCls = fromP < 50 ? 'l' : '';

    detailEl.classList.remove('leaving');
    detailEl.innerHTML = `
      <div class="eyebrow" style="--i:0">${s.family} · Dex #${s.no}${shiny && s.hasShiny ? ' · Shiny' : ''}</div>
      <h1 style="--i:1">${s.name}<em>${s.latin}</em></h1>
      <div class="tags" style="--i:2">${s.tags.map((t) => `<span>${t}</span>`).join('')}</div>
      <p class="lede" style="--i:3">${s.lede}</p>
      <div class="era" style="--i:4">
        <div class="bar"><b></b><b></b><b></b><u class="${leftCls}" style="left:${fromP.toFixed(2)}%;width:${wP.toFixed(2)}%" data-l="${s.eraLabel}"></u></div>
        <div class="lab"><span>Classic</span><span>Expansion</span><span>Modern</span></div>
      </div>
      <h2 style="--i:5">Field notes</h2>
      <dl class="traits" style="--i:6">
        ${s.traits.map(([ico, k, v]) => `
          <div class="row">
            <svg class="ico"><use href="#${ico}"/></svg>
            <dt>${k}</dt>
            <dd>${v}</dd>
          </div>
        `).join('')}
      </dl>
      <h2 style="--i:7">Habitats</h2>
      <div class="habitat" style="--i:8">
        <svg class="ico"><use href="#t-reed"/></svg>
        <span>${s.habitat}</span>
      </div>
      <div class="closeup-wrap" style="--i:9">
        <button class="closeup" id="closeup" type="button" aria-pressed="${viewer.getZoomGoal() > 2.2}">
          <span class="lens" style="background-image:url('${img}');background-position:${s.lens}"></span>
          <span class="copy"><b>Close-up Detail</b><small>${s.closeup}</small></span>
          <svg class="ico"><use href="#i-chev"/></svg>
        </button>
      </div>
    `;

    const closeupBtn = document.getElementById('closeup');
    closeupBtn.addEventListener('click', () => {
      viewer.touched();
      viewer.setZoom(viewer.getZoomGoal() > 2.2 ? 1 : 2.6);
    });

    captionEl.textContent = s.caption;
    scaleEl.textContent = s.scale;
    fallbackEl.style.backgroundImage = `url('${img}')`;
    featImg.src = img;
    featImg.alt = s.name;
    featTitle.textContent = s.feature[0];
    featText.textContent = s.feature[1];
    cardEl.scrollTop = 0;
  };

  if (instant || reducedMotion) {
    fill();
  } else {
    detailEl.classList.add('leaving');
    setTimeout(fill, 200);
  }
}

function updateShinyBtn(s) {
  const can = Boolean(s && s.hasShiny);
  shinyBtn.disabled = !can;
  const active = can && isShiny;
  shinyBtn.classList.toggle('on', active);
  shinyBtn.setAttribute('aria-pressed', String(active));
  shinyBtn.setAttribute(
    'aria-label',
    can ? (active ? 'Switch to regular coloration' : 'Switch to shiny variant') : 'Shiny 3D variant unavailable'
  );
  shinyBtn.title = can
    ? (active ? 'Show regular specimen (S)' : 'Show shiny variant (S)')
    : 'No shiny 3D model for this specimen';
}

function buildTabs(initialIndex = 0) {
  visibleList = getSectionSpecimens(activeSection);
  tabsEl.innerHTML = '';
  visibleList.forEach((s, i) => {
    const btn = document.createElement('button');
    btn.className = 'tab';
    btn.type = 'button';
    btn.role = 'tab';
    btn.id = `tab-${s.id}`;
    btn.dataset.no = `#${s.no}`;
    btn.setAttribute('aria-selected', String(i === initialIndex));
    btn.tabIndex = i === initialIndex ? 0 : -1;
    btn.innerHTML = `
      <img src="${s.image}" alt="" loading="lazy" />
      <b>${s.name}</b>
      <i>${s.latin}</i>
    `;
    btn.addEventListener('click', () => select(i));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const next = (i + (e.key === 'ArrowRight' ? 1 : -1) + visibleList.length) % visibleList.length;
        const nextBtn = tabsEl.children[next];
        if (nextBtn) {
          nextBtn.focus();
          select(next);
        }
      }
    });
    tabsEl.appendChild(btn);
  });
  activeIdx = -1;
  select(initialIndex, true);
}

async function select(i, isBoot = false) {
  if (i === activeIdx || i < 0 || i >= visibleList.length) return;
  const fromIdx = activeIdx;
  const dir = fromIdx < 0 ? 1 : Math.sign(i - fromIdx) || 1;
  activeIdx = i;

  Array.from(tabsEl.children).forEach((el, idx) => {
    el.setAttribute('aria-selected', String(idx === i));
    el.tabIndex = idx === i ? 0 : -1;
  });

  const activeTab = tabsEl.children[i];
  if (activeTab) {
    activeTab.scrollIntoView({
      behavior: isBoot || reducedMotion ? 'auto' : 'smooth',
      inline: 'nearest',
      block: 'nearest',
    });
  }

  const s = visibleList[i];
  if (!s.hasShiny) isShiny = false;
  updateShinyBtn(s);

  paintInfo(s, isShiny, isBoot);
  const warmNext = visibleList[(i + 1) % visibleList.length];
  await viewer.showSpecimen(s, isShiny, dir, warmNext);
}

function jumpToSpecimen(s) {
  const idx = visibleList.indexOf(s);
  if (idx === -1) {
    activeSection = 'all';
    renderNav();
    buildTabs(SPECIMENS.indexOf(s));
  } else {
    select(idx);
  }
}

/* Toolbar & global controls */
zoomInBtn.addEventListener('click', () => { viewer.touched(); viewer.setZoom(viewer.getZoomGoal() * 1.35); });
zoomOutBtn.addEventListener('click', () => { viewer.touched(); viewer.setZoom(viewer.getZoomGoal() / 1.35); });

function toggleFocus(force) {
  isFocus = typeof force === 'boolean' ? force : !isFocus;
  hero.classList.toggle('focus', isFocus);
  expandBtn.classList.toggle('on', isFocus);
  expandBtn.setAttribute('aria-pressed', String(isFocus));
  expandBtn.setAttribute('aria-label', isFocus ? 'Close expanded viewer' : 'Expand viewer');
  viewer.setFocus(isFocus);
}
expandBtn.addEventListener('click', () => toggleFocus());

function toggleLight() {
  isDusk = !isDusk;
  hero.dataset.light = isDusk ? 'dusk' : 'day';
  document.body.style.background = isDusk ? '#17120d' : '';
  lightBtn.classList.toggle('on', isDusk);
  lightBtn.setAttribute('aria-pressed', String(isDusk));
  lightBtn.setAttribute('aria-label', isDusk ? 'Switch to daylight' : 'Switch to dusk lighting');
  viewer.setDusk(isDusk);
}
lightBtn.addEventListener('click', toggleLight);

async function toggleShiny() {
  const s = visibleList[activeIdx];
  if (!s || !s.hasShiny) return;
  isShiny = !isShiny;
  updateShinyBtn(s);
  paintInfo(s, isShiny, false);
  await viewer.showSpecimen(s, isShiny, 1, null);
}
shinyBtn.addEventListener('click', toggleShiny);

turnLBtn.addEventListener('click', () => viewer.queueTurn(-Math.PI / 2));
turnRBtn.addEventListener('click', () => viewer.queueTurn(Math.PI / 2));
turnFullBtn.addEventListener('click', () => viewer.queueTurn(Math.PI * 2));

const search = initSearch({
  searchBox,
  searchLabel,
  searchInput,
  searchMenu,
  onSelectSpecimen: jumpToSpecimen,
  onAddSpecimen: () => {
    activeSection = 'all';
    renderNav();
    buildTabs(SPECIMENS.length - 1);
  },
});

function closeHelp() {
  helpPop.classList.remove('open');
  helpBtn.setAttribute('aria-expanded', 'false');
}

helpBtn.addEventListener('click', () => {
  const open = !helpPop.classList.contains('open');
  helpPop.classList.toggle('open', open);
  helpBtn.setAttribute('aria-expanded', String(open));
});

randomBtn.addEventListener('click', () => {
  const pool = SPECIMENS.filter((s) => s !== visibleList[activeIdx]);
  const pick = pool[Math.floor(Math.random() * pool.length)];
  if (pick) jumpToSpecimen(pick);
});

featLink.addEventListener('click', (e) => {
  e.preventDefault();
  cardEl.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
});

document.addEventListener('click', (e) => {
  if (!searchBox.contains(e.target)) search.close();
  if (!helpPop.contains(e.target) && !helpBtn.contains(e.target)) closeHelp();
});

window.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea')) {
    if (e.key === 'Escape') {
      search.close();
      searchInput.blur();
    }
    return;
  }
  if (e.key === 'Escape') {
    if (isFocus) toggleFocus(false);
    closeHelp();
    search.close();
  } else if (e.key === 'f' || e.key === 'F') {
    toggleFocus();
  } else if (e.key === 'd' || e.key === 'D') {
    toggleLight();
  } else if (e.key === 's' || e.key === 'S') {
    toggleShiny();
  } else if (e.key === '0') {
    viewer.resetView();
  }
});

/* Boot */
renderNav();
buildTabs(0);

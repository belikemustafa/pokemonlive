// Local specimen search + live National Pokédex (PokéAPI) & 3D archive lookup.

import { SPECIMENS, GEN_YEARS, artUrl, modelUrl } from './data.js';

const capitalize = (str) =>
  str.replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase());

export function initSearch({ searchBox, searchLabel, searchInput, searchMenu, onSelectSpecimen, onAddSpecimen }) {
  let results = [];
  let cursor = -1;

  function close() {
    searchMenu.classList.remove('open');
    searchBox.classList.remove('mobile-open');
    cursor = -1;
  }

  function renderMenu(raw) {
    const query = raw.trim().toLowerCase();
    searchMenu.innerHTML = '';
    results = [];
    cursor = -1;

    if (!query) {
      close();
      return;
    }

    const cleanNum = query.replace(/^#/, '');
    const matches = SPECIMENS.filter((s) =>
      s.name.toLowerCase().includes(query) ||
      s.no.includes(cleanNum) ||
      String(s.dex) === cleanNum ||
      s.family.toLowerCase().includes(query) ||
      s.tags.some((t) => t.toLowerCase().includes(query)) ||
      s.habitat.toLowerCase().includes(query)
    );

    for (const s of matches.slice(0, 6)) {
      results.push({ type: 'local', specimen: s });
    }

    const cleanSlug = cleanNum.replace(/\s+/g, '-');
    const exactLocal = matches.some(
      (s) => s.name.toLowerCase() === query || String(s.dex) === cleanSlug
    );
    if (!exactLocal && cleanSlug.length >= 1) {
      results.push({ type: 'remote', query: cleanSlug });
    }

    if (!results.length) {
      close();
      return;
    }

    results.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-item';
      btn.role = 'option';
      if (item.type === 'local') {
        const s = item.specimen;
        btn.innerHTML = `
          <img src="${s.image}" alt="" />
          <span class="meta"><b>${s.name}</b><small>#${s.no} · ${s.tags.slice(0, 2).join(' / ')}</small></span>
          <span class="badge">Atlas</span>
        `;
      } else {
        btn.innerHTML = `
          <svg class="ico" style="width:22px;height:22px;color:var(--accent)"><use href="#i-search"/></svg>
          <span class="meta"><b>Look up “${raw.trim()}”</b><small>Fetch from National Pokédex + 3D Archive</small></span>
          <span class="badge">Dex ↵</span>
        `;
      }
      btn.addEventListener('click', () => activate(idx));
      searchMenu.appendChild(btn);
    });

    searchMenu.classList.add('open');
  }

  let fetchingQuery = null;

  async function fetchRemotePokemon(query) {
    if (fetchingQuery === query) return;
    fetchingQuery = query;
    searchMenu.innerHTML = `<div class="search-status">Consulting National Pokédex for “${query}”…</div>`;
    searchMenu.classList.add('open');
    try {
      const pRes = await fetch(`https://pokeapi.co/api/v2/pokemon/${encodeURIComponent(query)}`);
      if (!pRes.ok) throw new Error('Not found');
      const p = await pRes.json();

      const existing = SPECIMENS.find((s) => s.dex === p.id);
      if (existing) {
        close();
        searchInput.value = '';
        onSelectSpecimen(existing);
        return;
      }

      const spRes = await fetch(p.species.url);
      const sp = spRes.ok ? await spRes.json() : null;

      const name = capitalize(p.name.replace(/-/g, ' '));
      const no = String(p.id).padStart(3, '0');
      const types = p.types.map((t) => capitalize(t.type.name));
      const genusObj = sp?.genera?.find((g) => g.language.name === 'en');
      const genus = genusObj ? genusObj.genus : 'Field Specimen';
      const flavorObj = sp?.flavor_text_entries?.find((f) => f.language.name === 'en');
      const lede = flavorObj
        ? flavorObj.flavor_text.replace(/[\n\f\r]+/g, ' ').replace(/\s+/g, ' ').trim()
        : `A catalogued ${types.join('/')} specimen recorded in the National Pokédex as entry #${no}.`;
      const genKey = sp?.generation?.name || 'generation-i';
      const [yr, eraLabel] = GEN_YEARS[genKey] || [1996, 'Kanto, 1996'];
      const heightM = (p.height / 10).toFixed(1) + ' m';
      const weightKg = (p.weight / 10).toFixed(1) + ' kg';
      const abilities = p.abilities
        .slice(0, 2)
        .map((a) => capitalize(a.ability.name.replace(/-/g, ' ')))
        .join(' · ');
      const habitatName = sp?.habitat?.name
        ? capitalize(sp.habitat.name.replace(/-/g, ' '))
        : 'Varied regional biomes';

      let hasShiny = false;
      try {
        const sh = await fetch(modelUrl(p.id, true), { method: 'HEAD' });
        hasShiny = sh.ok;
      } catch {}

      const dupAfterAwait = SPECIMENS.find((s) => s.dex === p.id);
      if (dupAfterAwait) {
        close();
        searchInput.value = '';
        onSelectSpecimen(dupAfterAwait);
        return;
      }

      const newSpec = {
        id: `dex-${p.id}`,
        dex: p.id,
        no,
        era: [yr, yr],
        eraLabel,
        scale: heightM,
        name,
        latin: `${types[0]}us ${p.name.split('-')[0]}`,
        family: `${types[0]} Lineage`,
        sections: ['all'],
        hasShiny,
        yaw: 0.35,
        pitch: 0.08,
        tags: [...types, genus],
        lede,
        traits: [
          ['t-ruler', 'Height', heightM],
          ['t-weight', 'Weight', weightKg],
          ['t-speed', 'Ability', abilities || 'Recorded'],
          ['t-range', 'Catalogue', eraLabel],
        ],
        habitat: `${habitatName}; field entry retrieved from the National Pokédex.`,
        caption: `${genus} — National Pokédex specimen #${no}.`,
        closeup: `Surface morphology and coloration observed on specimen #${no}.`,
        lens: '50% 30%',
        feature: [`Specimen #${no}.`, `${genus} added to the current atlas session.`],
        image: artUrl(p.id, false),
        shinyImage: artUrl(p.id, true),
        model: modelUrl(p.id, false),
        shinyModel: modelUrl(p.id, true),
      };

      SPECIMENS.push(newSpec);
      close();
      searchInput.value = '';
      onAddSpecimen(newSpec);
    } catch {
      searchMenu.innerHTML = `<div class="search-status">No specimen found for “${query}”. Try a name (e.g. Mewtwo, Snorlax) or #number.</div>`;
    } finally {
      if (fetchingQuery === query) fetchingQuery = null;
    }
  }

  function activate(idx) {
    const item = results[idx];
    if (!item) return;
    if (item.type === 'local') {
      close();
      searchInput.value = '';
      onSelectSpecimen(item.specimen);
    } else {
      fetchRemotePokemon(item.query);
    }
  }

  searchInput.addEventListener('input', () => renderMenu(searchInput.value));
  searchInput.addEventListener('keydown', (e) => {
    if (!searchMenu.classList.contains('open')) return;
    const items = searchMenu.querySelectorAll('.search-item');
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      cursor = (cursor + 1) % items.length;
      items.forEach((el, i) => el.classList.toggle('active', i === cursor));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      cursor = (cursor - 1 + items.length) % items.length;
      items.forEach((el, i) => el.classList.toggle('active', i === cursor));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      activate(cursor >= 0 ? cursor : 0);
    }
  });

  searchLabel.addEventListener('click', () => {
    if (window.matchMedia('(max-width:760px)').matches) {
      searchBox.classList.add('mobile-open');
      setTimeout(() => searchInput.focus(), 20);
    }
  });

  return { close };
}

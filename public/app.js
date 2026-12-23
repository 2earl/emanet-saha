// Emanet Saha's one script. Each part works on its own and the pages work without any of them.

// 2earl combobox (2EARL_THEME.md → Combobox). A <select data-combo> becomes a text field that
// filters a list as you type: an ARIA 1.2 combobox with a listbox popup. The select stays in the
// form, hidden, and keeps the value, so the form works the same with or without this script.
//
//   <label>City <select name="city" data-combo>…</select></label>
//   <label>District <select name="district" data-combo data-combo-parent="city">
//     <optgroup label="Adana"><option>Seyhan</option>…</optgroup>…</select></label>
//
// With data-combo-parent, the options are the ones in the optgroup named by the parent's value.
// Matching ignores case and Turkish marks: "izmir", "IZMIR" and "İzmir" find İzmir; "cankaya"
// finds Çankaya. Words may come in any order ("bah ev" finds Bahçelievler only if both match).
(() => {
  const tr = document.documentElement.lang === 'tr';
  const say = {
    none: tr ? 'Eşleşen yok' : 'No match',
    results: (n) => (tr ? `${n} sonuç` : `${n} result${n === 1 ? '' : 's'}`),
    toggle: tr ? 'Seçenekleri göster' : 'Show options',
    more: (n) => (tr ? `${n} sonuç daha: yazmaya devam edin` : `${n} more: keep typing`),
    first: tr ? 'Önce üst alanı seçin' : 'Choose the field above first',
  };
  const fold = (s) =>
    s
      .toLocaleLowerCase('tr-TR')
      .replace(/ı/g, 'i')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
  const LIMIT = 60;
  let seq = 0;

  function enhance(select) {
    const n = ++seq;
    const id = `combo-${n}`;
    const all = [];
    for (const option of select.options) {
      if (option.value === '') continue;
      const group =
        option.parentElement instanceof HTMLOptGroupElement ? option.parentElement.label : '';
      all.push({
        value: option.value,
        label: option.textContent.trim(),
        key: fold(option.textContent),
        group,
      });
    }
    const empty = Array.from(select.options).find((o) => o.value === '');
    const parentName = select.dataset.comboParent;
    const parent = parentName ? select.form?.elements.namedItem(parentName) : null;

    const box = document.createElement('div');
    box.className = 'combo';
    const input = document.createElement('input');
    input.type = 'text';
    input.id = `${id}-input`;
    input.className = 'combo-input';
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', `${id}-list`);
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('translate', 'no');
    // The text field carries "required": a hidden select can't show the browser's message.
    if (select.required) {
      input.required = true;
      select.required = false;
    }
    if (empty && empty.textContent.trim()) input.placeholder = empty.textContent.trim();
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'combo-toggle';
    toggle.tabIndex = -1;
    toggle.setAttribute('aria-label', say.toggle);
    toggle.innerHTML =
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    const list = document.createElement('ul');
    list.id = `${id}-list`;
    list.className = 'combo-list';
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    const status = document.createElement('span');
    status.className = 'visually-hidden';
    status.setAttribute('role', 'status');
    box.append(input, toggle, list, status);
    select.after(box);
    select.hidden = true;
    select.tabIndex = -1;
    // The label now names the text field.
    const label =
      select.closest('label') || (select.id && document.querySelector(`label[for="${select.id}"]`));
    if (label) {
      label.htmlFor = input.id;
      if (!label.id) label.id = `${id}-label`;
      list.setAttribute('aria-labelledby', label.id);
    }

    let shown = [];
    let active = -1;
    const pool = () => {
      if (!parent) return all;
      const p = parent.value;
      return p ? all.filter((o) => o.group === p) : [];
    };
    const selected = () =>
      all.find(
        (o) => o.value === select.value && (!parent || !parent.value || o.group === parent.value),
      );
    const sync = () => {
      const s = selected();
      input.value = s ? s.label : '';
      input.disabled = Boolean(parent) && !parent.value && pool().length === 0;
      input.placeholder = input.disabled ? say.first : empty?.textContent.trim() || '';
    };
    const close = () => {
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      active = -1;
    };
    const mark = (label, query) => {
      if (!query) return document.createTextNode(label);
      // Highlight where the first word matches, comparing folded text letter by letter.
      const word = query.split(' ')[0];
      const folded = fold(label);
      const at = folded.indexOf(word);
      const span = document.createElement('span');
      if (at < 0 || folded.length !== label.length) {
        span.textContent = label;
        return span;
      }
      const m = document.createElement('mark');
      m.textContent = label.slice(at, at + word.length);
      span.append(label.slice(0, at), m, label.slice(at + word.length));
      return span;
    };
    const render = (query) => {
      const words = query ? query.split(' ') : [];
      const hits = pool().filter((o) => words.every((w) => o.key.includes(w)));
      // Names that start with what was typed come first, then the rest in list order.
      hits.sort(
        (a, b) =>
          Number(!a.key.startsWith(words[0] ?? '')) - Number(!b.key.startsWith(words[0] ?? '')),
      );
      shown = hits.slice(0, LIMIT);
      list.replaceChildren();
      shown.forEach((o, i) => {
        const li = document.createElement('li');
        li.id = `${id}-o${i}`;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', String(o.value === select.value));
        li.setAttribute('translate', 'no');
        li.append(mark(o.label, query));
        li.addEventListener('mousedown', (e) => e.preventDefault());
        li.addEventListener('click', () => choose(o));
        list.append(li);
      });
      if (shown.length === 0) {
        const li = document.createElement('li');
        li.className = 'combo-empty';
        li.textContent = say.none;
        list.append(li);
      } else if (hits.length > shown.length) {
        const li = document.createElement('li');
        li.className = 'combo-more';
        li.textContent = say.more(hits.length - shown.length);
        list.append(li);
      }
      status.textContent = shown.length ? say.results(hits.length) : say.none;
    };
    const highlight = (i) => {
      const items = list.querySelectorAll('[role="option"]');
      items.forEach((el) => el.classList.remove('is-active'));
      active = Math.max(-1, Math.min(i, items.length - 1));
      const el = items[active];
      if (el) {
        el.classList.add('is-active');
        input.setAttribute('aria-activedescendant', el.id);
        el.scrollIntoView({ block: 'nearest' });
      } else input.removeAttribute('aria-activedescendant');
    };
    const open = (query = '') => {
      render(query);
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      const current = shown.findIndex((o) => o.value === select.value);
      highlight(query ? 0 : current);
    };
    const set = (value) => {
      if (select.value === value) return;
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const choose = (o) => {
      input.value = o.label;
      close();
      set(o.value);
    };
    // Leaving the field: an exact name is taken, an empty field clears, anything else goes back
    // to the last choice, so the form never holds a value that isn't on the list.
    const commit = () => {
      const typed = fold(input.value);
      if (!typed) {
        if (empty) set('');
        input.value = '';
      } else {
        const exact = pool().find((o) => o.key === typed);
        if (exact) set(exact.value);
        const s = selected();
        input.value = s ? s.label : '';
      }
      close();
    };

    input.addEventListener('input', () => open(fold(input.value)));
    input.addEventListener('focus', () => input.select());
    input.addEventListener('click', () => (list.hidden ? open('') : close()));
    input.addEventListener('blur', commit);
    toggle.addEventListener('mousedown', (e) => e.preventDefault());
    toggle.addEventListener('click', () => {
      input.focus();
      if (list.hidden) open('');
      else close();
    });
    input.addEventListener('keydown', (e) => {
      const items = list.querySelectorAll('[role="option"]').length;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (list.hidden)
          open(e.altKey ? '' : fold(input.value === selected()?.label ? '' : input.value));
        else highlight(active + 1 < items ? active + 1 : 0);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (list.hidden) open('');
        else highlight(active > 0 ? active - 1 : items - 1);
      } else if (e.key === 'Home' && !list.hidden) {
        e.preventDefault();
        highlight(0);
      } else if (e.key === 'End' && !list.hidden) {
        e.preventDefault();
        highlight(items - 1);
      } else if (e.key === 'Enter') {
        if (!list.hidden && shown[active]) {
          e.preventDefault();
          choose(shown[active]);
        } else if (!list.hidden) {
          e.preventDefault();
          commit();
        }
      } else if (e.key === 'Escape') {
        if (!list.hidden) {
          e.preventDefault();
          const s = selected();
          input.value = s ? s.label : '';
          close();
        } else if (input.value) {
          e.preventDefault();
          input.value = '';
        }
      } else if (e.key === 'Tab' && !list.hidden && shown[active] && fold(input.value)) {
        choose(shown[active]);
      }
    });
    if (parent) {
      parent.addEventListener('change', () => {
        const s = all.find((o) => o.value === select.value);
        if (s && s.group !== parent.value) set('');
        sync();
      });
    }
    select.addEventListener('change', sync);
    // Enter in another field submits the form without a blur: settle the typed name first.
    select.form?.addEventListener('submit', () => {
      if (document.activeElement === input) commit();
    });
    sync();
  }

  // Parents first, so a district list knows its city when it starts.
  const selects = Array.from(document.querySelectorAll('select[data-combo]'));
  selects.sort(
    (a, b) => Number(Boolean(a.dataset.comboParent)) - Number(Boolean(b.dataset.comboParent)),
  );
  for (const select of selects) enhance(select);
})();

// 2earl file picker (2EARL_THEME.md → File picker). One button stands in for the browser's file
// control; once something is chosen the field shows it (a thumbnail for a photo, the name and size
// for anything else), the button turns into "Retake photo" or "Choose another", and only then does
// the form's submit button appear. Without this script the form still works: the button opens the
// file chooser and the submit button is always there.
//
//   <div class="picker" data-picker="photo" data-max-bytes="15728640">
//     <span class="label" id="p1">Photo of the vehicle</span>
//     <ul class="picked" data-picked hidden></ul>
//     <label class="camera"><input type="file" name="photo" accept="image/*" capture="environment"
//       required aria-labelledby="p1"><span class="button" data-pick>Take a photo</span></label>
//   </div>
//   …<button type="submit" data-picker-submit>Upload photo</button>
//
// data-picker is the kind: photo ("Retake photo"), document ("Choose another") or files (several,
// optional; "Choose other files"). data-max-bytes and data-max-files are checked before anything
// is sent, so a phone on a slow network doesn't upload 40 MB to hear it was too big. The server
// checks again; this only saves the wait.
(() => {
  const tr = document.documentElement.lang === 'tr';
  const say = {
    again: {
      photo: tr ? 'Yeniden çek' : 'Retake photo',
      document: tr ? 'Başka dosya seç' : 'Choose another',
      files: tr ? 'Başka dosyalar seç' : 'Choose other files',
    },
    tooBig: (mb) =>
      tr
        ? `${mb} MB’tan büyük. Daha küçüğünü seçin.`
        : `Larger than ${mb} MB. Choose a smaller one.`,
    tooMany: (n) => (tr ? `En çok ${n} dosya seçebilirsiniz.` : `Choose at most ${n} files.`),
    choosePhoto: tr ? 'Fotoğraf seç' : 'Choose a photo',
    anotherPhoto: tr ? 'Başka fotoğraf seç' : 'Choose another photo',
    sending: tr ? 'Gönderiliyor…' : 'Sending…',
  };
  const size = (bytes) =>
    bytes < 1024 * 1024
      ? `${Math.max(1, Math.round(bytes / 1024))} KB`
      : `${(bytes / 1024 / 1024).toFixed(1).replace('.', tr ? ',' : '.')} MB`;
  const extension = (name) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? '').toUpperCase();

  for (const field of document.querySelectorAll('[data-picker]')) {
    const input = field.querySelector('input[type=file]');
    const list = field.querySelector('[data-picked]');
    const button = field.querySelector('[data-pick]');
    const form = input?.form;
    if (!input || !list || !button || !form) continue;
    const kind = field.dataset.picker || 'document';
    const maxBytes = Number(field.dataset.maxBytes) || Infinity;
    const maxFiles = Number(field.dataset.maxFiles) || (input.multiple ? Infinity : 1);
    const submits = form.querySelectorAll('[data-picker-submit]');
    // The button's icon stays; only its words change (text, never HTML).
    const glyph = button.querySelector('svg');
    const large = field.classList.contains('picker-large');
    // A computer has no camera to open: its button says what will happen there.
    const computer =
      kind === 'photo' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const first = computer ? say.choosePhoto : button.textContent.trim();
    if (computer) button.replaceChildren(...(glyph ? [glyph, ' '] : []), first);
    const primary = !button.classList.contains('secondary');

    const show = () => {
      list.replaceChildren();
      const files = Array.from(input.files || []);
      let problem = '';
      if (files.length > maxFiles) problem = say.tooMany(maxFiles);
      for (const file of files) {
        const li = document.createElement('li');
        const big = file.size > maxBytes;
        if (big) {
          li.className = 'is-error';
          problem ||= say.tooBig(Math.round(maxBytes / 1024 / 1024));
        }
        // The photo itself, drawn small on a canvas: decoded on the phone, never turned into a URL
        // (no blob: in the CSP). What the browser can't decode (HEIC on most) gets a badge.
        const thumb = badge(file);
        li.append(thumb);
        if (file.type.startsWith('image/') && 'createImageBitmap' in window) {
          window
            .createImageBitmap(file, { resizeHeight: large ? 900 : 176, resizeQuality: 'medium' })
            .then((bitmap) => {
              const canvas = document.createElement('canvas');
              canvas.width = bitmap.width;
              canvas.height = bitmap.height;
              canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
              bitmap.close();
              canvas.setAttribute('aria-hidden', 'true');
              thumb.replaceWith(canvas);
            })
            .catch(() => {});
        }
        const text = document.createElement('span');
        const name = document.createElement('span');
        name.className = 'picked-name';
        name.textContent = file.name;
        const meta = document.createElement('span');
        meta.className = 'picked-size';
        meta.textContent = size(file.size);
        text.append(name, meta);
        li.append(text);
        list.append(li);
      }
      if (problem) {
        const li = document.createElement('li');
        li.className = 'picked-problem';
        li.setAttribute('role', 'alert');
        li.textContent = problem;
        list.append(li);
      }
      list.hidden = files.length === 0;
      // The browser refuses to send the form while this is set, and says why.
      input.setCustomValidity(problem);
      // Something chosen: the button offers to do it again, quieter, and the submit steps in.
      const chosen = files.length > 0;
      button.replaceChildren(
        ...(glyph ? [glyph, ' '] : []),
        chosen ? (computer ? say.anotherPhoto : (say.again[kind] ?? say.again.document)) : first,
      );
      if (primary) button.classList.toggle('secondary', chosen);
      wait();
    };
    const badge = (file) => {
      const b = document.createElement('span');
      b.className = 'picked-badge';
      b.setAttribute('aria-hidden', 'true');
      b.textContent = extension(file.name) || (tr ? 'DOSYA' : 'FILE');
      return b;
    };
    // A required picker hides its form's submit until there is something valid to send.
    const wait = () => {
      if (!input.required) return;
      const ready = (input.files?.length ?? 0) > 0 && input.checkValidity();
      for (const submit of submits) submit.classList.toggle('is-waiting', !ready);
    };
    input.addEventListener('change', show);
    field.addEventListener('dragenter', (event) => {
      event.preventDefault();
      field.classList.add('is-dragover');
    });
    field.addEventListener('dragover', (event) => {
      event.preventDefault();
      field.classList.add('is-dragover');
    });
    field.addEventListener('dragleave', (event) => {
      if (!field.contains(event.relatedTarget)) field.classList.remove('is-dragover');
    });
    field.addEventListener('drop', (event) => {
      event.preventDefault();
      field.classList.remove('is-dragover');
      const dropped = event.dataTransfer?.files;
      if (!dropped?.length) return;
      input.files = dropped;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    form.addEventListener('submit', (event) => {
      if (event.defaultPrevented || !form.checkValidity()) return;
      // One tap, one upload: a slow network invites a second tap.
      for (const submit of submits) {
        submit.dataset.label ??= submit.textContent;
        submit.disabled = true;
        submit.textContent = say.sending;
      }
    });
    // Back from the next page (the browser's page cache): ready to send again.
    window.addEventListener('pageshow', (event) => {
      if (!event.persisted) return;
      for (const submit of submits) {
        submit.disabled = false;
        if (submit.dataset.label) submit.textContent = submit.dataset.label;
      }
    });
    if (input.files?.length) show();
    else wait();
  }
})();

// A list that shows what was chosen at once (the city on the vehicle list); the button stays for
// when the script doesn't run.
(() => {
  for (const select of document.querySelectorAll('select[data-submit]')) {
    select.addEventListener('change', () => select.form?.requestSubmit());
    const show = select.form?.querySelector('button[type=submit]');
    if (show) show.hidden = true;
  }
})();

// Emanet Saha: fills in the phone's location and time when an agent reports a sighting.
// Without it (location refused, no script) the server falls back to the photo's own GPS data.
(() => {
  const form = document.getElementById('sighting');
  if (!form || !('geolocation' in navigator)) return;
  const status = form.querySelector('[data-location]');
  const box = form.querySelector('[data-location-box]');
  const set = (name, value) => {
    const input = form.elements.namedItem(name);
    if (input) input.value = String(value);
  };
  const say = (text) => {
    if (status) status.textContent = text;
  };
  const tr = document.documentElement.lang === 'tr';
  const again = form.querySelector('[data-location-retry]');
  let watchId;
  const watch = () => {
    if (watchId !== undefined) navigator.geolocation.clearWatch(watchId);
    watchId = navigator.geolocation.watchPosition(
      (position) => {
        set('lat', position.coords.latitude.toFixed(6));
        set('lng', position.coords.longitude.toFixed(6));
        set('accuracy', Math.round(position.coords.accuracy));
        set('taken_at', Date.now());
        box?.classList.add('is-found');
        box?.classList.remove('is-error');
        if (again) again.hidden = true;
        say(
          tr
            ? `Konum alındı (±${Math.round(position.coords.accuracy)} m).`
            : `Location found (±${Math.round(position.coords.accuracy)} m).`,
        );
      },
      () => {
        box?.classList.add('is-error');
        box?.classList.remove('is-found');
        if (again) again.hidden = false;
        say(
          tr
            ? 'Konum alınamadı. Bu site için konuma izin verin ya da fotoğrafı konum açıkken çekin.'
            : 'No location. Allow location for this site, or take the photo with location on.',
        );
      },
      { enableHighAccuracy: true, maximumAge: 30000, timeout: 20000 },
    );
  };
  watch();
  again?.addEventListener('click', () => {
    box?.classList.remove('is-error');
    again.hidden = true;
    say(tr ? 'Konumunuz alınıyor…' : 'Finding your location…');
    watch();
  });
  window.addEventListener('pagehide', () => navigator.geolocation.clearWatch(watchId));
})();

// Emanet Saha: the vehicle list starts in the province the agent is standing in. The phone's
// location never leaves the phone: /provinces.json holds the 81 province borders (OpenStreetMap
// via geoBoundaries, ODbL, simplified to about 1 km) and the province is worked out here. Only its
// name goes into the page address, as if the agent had chosen it.
//
// When location is already allowed this happens on its own, unless the address names a city (the
// agent chose one). Otherwise a "Near me" button asks first; nothing asks on page load.
(() => {
  const KEY = 'emanet.near-city';
  const remembered = () => {
    try {
      return window.sessionStorage.getItem(KEY);
    } catch {
      return null;
    }
  };
  // Everywhere in the app, "Vehicles" opens on the province found earlier in this visit.
  const known = remembered();
  if (known) {
    for (const link of document.querySelectorAll('a[href="/hunts"]')) {
      link.href = `/hunts?${new URLSearchParams({ city: known }).toString()}`;
    }
  }
  const form = document.querySelector('form[data-hunts]');
  const near = form?.querySelector('[data-near]');
  if (!form || !near || !('geolocation' in navigator)) return;
  const status = form.querySelector('[data-near-status]');
  const field = form.elements.namedItem('city');
  const tr = document.documentElement.lang === 'tr';
  const explicit = new URL(window.location.href).searchParams.has('city');
  const current = () => (field && 'value' in field ? field.value : '');
  const tell = (text) => {
    if (status) status.textContent = text;
  };
  const remember = (city) => {
    try {
      window.sessionStorage.setItem(KEY, city);
    } catch {
      // Private mode: it is worked out again next time.
    }
  };
  const go = (city, replace) => {
    const url = `/hunts?${new URLSearchParams({ city }).toString()}`;
    if (replace) window.location.replace(url);
    else window.location.assign(url);
  };

  // Ray casting over one ring of [lng*100, lat*100, …].
  const inside = (x, y, ring) => {
    let hit = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const [xi, yi, xj, yj] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  // Off the simplified coast or on a border: the province with the nearest border point, if
  // it is within about 10 km. Farther than that is outside Turkey.
  const nearest = (x, y, provinces) => {
    let best = null;
    let distance = 10 * 10;
    const k = Math.cos((y / 100) * (Math.PI / 180));
    for (const [name, rings] of provinces) {
      for (const ring of rings) {
        for (let i = 0; i < ring.length; i += 2) {
          const d = ((ring[i] - x) * k) ** 2 + (ring[i + 1] - y) ** 2;
          if (d < distance) [best, distance] = [name, d];
        }
      }
    }
    return best;
  };
  const province = async (position) => {
    const response = await fetch('/provinces.json');
    if (!response.ok) return null;
    const { provinces } = await response.json();
    const x = position.coords.longitude * 100;
    const y = position.coords.latitude * 100;
    for (const [name, rings] of provinces)
      if (rings.some((ring) => inside(x, y, ring))) return name;
    return nearest(x, y, provinces);
  };

  const locate = (asked) => {
    near.disabled = true;
    if (asked) tell(tr ? 'Konumunuz bulunuyor…' : 'Finding where you are…');
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const city = await province(position).catch(() => null);
        near.disabled = false;
        if (!city) {
          if (asked)
            tell(tr ? 'Türkiye’de bir il bulunamadı.' : 'That isn’t in a province of Turkey.');
          return;
        }
        remember(city);
        if (city !== current()) go(city, !asked);
        else if (asked) tell(tr ? `${city} içindesiniz.` : `You are in ${city}.`);
      },
      () => {
        near.disabled = false;
        if (asked) {
          tell(
            tr
              ? 'Konum alınamadı. Bu site için konuma izin verin.'
              : 'No location. Allow location for this site.',
          );
        }
      },
      // A province, not a doorstep: a rough, recent fix will do.
      { enableHighAccuracy: false, maximumAge: 10 * 60 * 1000, timeout: 10000 },
    );
  };

  near.hidden = false;
  near.addEventListener('click', () => locate(true));
  if (explicit) return;
  if (known && known !== current()) {
    go(known, true);
    return;
  }
  if (known) return;
  navigator.permissions
    ?.query({ name: 'geolocation' })
    .then((permission) => {
      if (permission.state === 'granted') locate(false);
      if (permission.state === 'denied') near.hidden = true;
    })
    .catch(() => {});
})();

// Emanet Saha: a photo taken where there is no signal isn't lost. A form marked data-offline (the
// sighting, the documents after it) is sent by this script; if the network fails, the form's
// fields and photo are kept on the phone (IndexedDB) with the time and place they were taken,
// and sent as soon as the phone is online again: on the 'online' event, or the next time any
// Emanet Saha page opens. The server checks them exactly as if they had been sent at once.
//
// The agent is told at once to call 112 anyway: a phone call doesn't need data.
(() => {
  if (!('indexedDB' in window) || !('fetch' in window)) return;
  const tr = document.documentElement.lang === 'tr';
  const say = {
    kept: tr
      ? 'Şu an gönderilemedi: fotoğraf bu telefonda saklandı ve bağlantı düzelince kendiliğinden gönderilecek. Aracı gördüyseniz şimdi 112’yi arayın; arama için veri gerekmez.'
      : 'Couldn’t send just now: the photo is kept on this phone and will be sent by itself as soon as it can. If you see the vehicle, call 112 now; a call needs no data.',
    waiting: (n) =>
      tr
        ? `${n} gönderim bu telefonda bekliyor; internet gelince gönderilecek.`
        : `${n} ${n === 1 ? 'upload is' : 'uploads are'} waiting on this phone; they go as soon as you are online.`,
    sending: tr ? 'Bekleyen gönderimler gönderiliyor…' : 'Sending what was waiting…',
    sent: tr ? 'Bekleyen gönderim gönderildi.' : 'What was waiting has been sent.',
    refused: tr
      ? 'Bekleyen bir gönderim kabul edilmedi (ör. araç artık sizde değil). Ayrıntı için İşlerim’e bakın.'
      : 'A waiting upload wasn’t accepted (for example, the vehicle is no longer yours). See My work.',
  };

  const DB = 'emanet-saha';
  const STORE = 'outbox';
  const open = () =>
    new Promise((resolve, reject) => {
      const request = indexedDB.open(DB, 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  const tx = async (mode, work) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const result = work(t.objectStore(STORE));
      t.oncomplete = () => resolve(result?.result);
      t.onerror = () => reject(t.error);
    });
  };
  const all = () => tx('readonly', (s) => s.getAll());
  const add = (item) => tx('readwrite', (s) => s.add(item));
  const remove = (id) => tx('readwrite', (s) => s.delete(id));

  // A line at the top of the page while something waits, plus a persistent rail status pill.
  const banner = document.createElement('p');
  banner.className = 'offline-queue';
  banner.setAttribute('role', 'status');
  banner.hidden = true;
  document.getElementById('main')?.prepend(banner);
  const pill = document.createElement('span');
  pill.className = 'net-pill';
  pill.setAttribute('role', 'status');
  pill.hidden = true;
  // Place directly in .rail (outside mobile-hidden .menu-body) so phone agents always see sync status.
  const railBrand = document.querySelector('.rail .brand');
  if (railBrand) railBrand.after(pill);
  else document.querySelector('.rail')?.prepend(pill);

  let pendingCount = 0;
  let justSynced = false;
  let syncTimer = 0;
  let syncing = false;
  const refreshPill = () => {
    const offline = !navigator.onLine;
    pill.classList.remove('is-synced');
    pill.classList.toggle('is-syncing', syncing);
    if (syncing && pendingCount > 0) {
      pill.textContent = tr ? `Gönderiliyor: ${pendingCount}` : `Syncing: ${pendingCount}`;
      pill.hidden = false;
    } else if (pendingCount > 0) {
      pill.textContent = tr ? `Bekleyen: ${pendingCount}` : `Waiting: ${pendingCount}`;
      pill.hidden = false;
    } else if (offline) {
      pill.textContent = tr ? 'Çevrimdışı' : 'Offline';
      pill.hidden = false;
    } else if (justSynced) {
      pill.textContent = tr ? 'Gönderildi' : 'Synced';
      pill.classList.add('is-synced');
      pill.hidden = false;
    } else {
      pill.hidden = true;
    }
  };
  const announce = (text) => {
    if (typeof window.CustomEvent === 'function') {
      document.dispatchEvent(new window.CustomEvent('emanet:toast', { detail: text }));
    }
  };
  const show = (text, count = 0) => {
    pendingCount = count;
    banner.textContent = text;
    banner.hidden = !text;
    refreshPill();
  };
  window.addEventListener('offline', refreshPill);
  window.addEventListener('online', refreshPill);
  refreshPill();

  const entries = (form) =>
    Array.from(new FormData(form).entries()).filter(
      ([, value]) => !(value instanceof File) || value.size > 0,
    );
  const body = (fields) => {
    const data = new FormData();
    for (const [name, value] of fields) data.append(name, value);
    return data;
  };
  // Sent when the server moved on to the next page (a redirect); the same page again means it
  // said no, with the reason on that page. A slow network may take minutes over a photo, so only
  // one that stands still for 45 seconds is given up.
  const STALLED = 45_000;
  const post = (action, fields, onProgress) =>
    new Promise((resolve, reject) => {
      const request = new window.XMLHttpRequest();
      let timer = 0;
      const alive = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => request.abort(), STALLED);
      };
      const failed = () => {
        window.clearTimeout(timer);
        reject(new Error('network'));
      };
      request.open('POST', action);
      request.upload.addEventListener('progress', (event) => {
        alive();
        if (event.lengthComputable) onProgress?.(event.loaded / event.total);
      });
      request.addEventListener('progress', alive);
      request.addEventListener('error', failed);
      request.addEventListener('abort', failed);
      request.addEventListener('load', () => {
        window.clearTimeout(timer);
        const url = request.responseURL || action;
        resolve({
          ok: request.status >= 200 && request.status < 300,
          status: request.status,
          url,
          redirected: new URL(url).pathname !== new URL(action, window.location.href).pathname,
          text: request.responseText,
        });
      });
      alive();
      request.send(body(fields));
    });

  // Sent: the server moved on to another page, and not to sign-in (a session that ran out).
  const accepted = (response) =>
    response.ok && response.redirected && !new URL(response.url).pathname.startsWith('/signin');
  const toSignIn = (response) =>
    response.redirected && new URL(response.url).pathname.startsWith('/signin');
  // The server (or Cloudflare in front of it) couldn't take it just now: an outage, a deploy, too
  // many requests. Nothing was decided, so it is kept and tried again, never thrown away.
  const transient = (response) =>
    response.status >= 500 || response.status === 429 || response.status === 408;

  // What this page is sending itself, so the queue doesn't send it a second time.
  const inFlight = new Set();
  let flushing = false;
  // While online the 'online' event won't fire again, so server trouble gets a timed retry.
  let retryTimer = 0;
  const retry = () => {
    window.clearTimeout(retryTimer);
    retryTimer = window.setTimeout(() => void flush(), 30_000);
  };
  const flush = async () => {
    if (flushing || !navigator.onLine) return;
    flushing = true;
    syncing = true;
    try {
      const waiting = (await all())?.filter((item) => !inFlight.has(item.id));
      if (!waiting?.length) return inFlight.size ? undefined : show('', 0);
      show(say.sending, waiting.length);
      let refused = false;
      for (const [index, item] of waiting.entries()) {
        const left = waiting.length - index;
        let response;
        try {
          response = await post(item.action, item.fields);
        } catch {
          // Still no network: try again later.
          return show(say.waiting(left), left);
        }
        // Signed out meanwhile: keep it; it goes after the next sign-in.
        if (toSignIn(response)) return show(say.waiting(left), left);
        // Server trouble: keep this one and the rest for the next try.
        if (transient(response)) {
          retry();
          return show(say.waiting(left), left);
        }
        await remove(item.id);
        document.dispatchEvent(
          new window.CustomEvent('emanet:outbox', { detail: { id: item.id, response } }),
        );
        if (!accepted(response)) refused = true;
      }
      if (!refused) {
        justSynced = true;
        window.clearTimeout(syncTimer);
        syncTimer = window.setTimeout(() => {
          justSynced = false;
          refreshPill();
        }, 4000);
      }
      const message = refused ? say.refused : say.sent;
      show(message, 0);
      announce(message);
    } catch {
      // Storage unavailable (private mode): nothing kept, nothing to send.
    } finally {
      flushing = false;
      syncing = false;
      refreshPill();
    }
  };

  const parsed = (response) => new window.DOMParser().parseFromString(response.text, 'text/html');
  // The server's reason, from the page it answered with.
  const reasonOf = (response) =>
    parsed(response).querySelector('main .error[role=alert]')?.textContent.trim() ?? '';

  // Sends a form: kept on the phone first, so closing the page or losing the signal halfway loses
  // nothing. Answers how it went: sent, refused, signin, kept, or failed (it couldn't be kept).
  const deliver = async (form, onProgress) => {
    const fields = entries(form);
    const id = await add({ action: form.action, fields, saved_at: Date.now() }).catch(() => null);
    if (id !== null) inFlight.add(id);
    const response = await post(form.action, fields, onProgress).catch(() => null);
    let how = 'kept';
    if (response && accepted(response)) how = 'sent';
    else if (response && toSignIn(response)) how = 'signin';
    else if (response && !transient(response)) how = 'refused';
    else if (id === null) how = 'failed';
    if (id !== null && (how === 'sent' || how === 'refused')) await remove(id).catch(() => {});
    inFlight.delete(id);
    if (how === 'kept' && navigator.onLine) retry();
    return { how, id, response };
  };
  const unlock = (form) => {
    for (const button of form.querySelectorAll('[data-picker-submit]')) {
      button.disabled = false;
      if (button.dataset.label) button.textContent = button.dataset.label;
    }
  };
  const percent = (part) => (tr ? `%${Math.floor(part * 100)}` : `${Math.floor(part * 100)}%`);

  // The sighting: the call to 112 comes up at once and the photo goes behind it.
  const sighting = document.getElementById('sighting');
  const view = document.querySelector('[data-sight]');
  const callView = document.querySelector('[data-call]');
  const callsAtOnce = Boolean(sighting && view && callView);
  if (callsAtOnce) {
    const words = {
      sending: tr
        ? 'Fotoğraf gönderiliyor. Siz aramaya geçin.'
        : 'Sending the photo. Go ahead and call.',
      sent: tr ? 'Fotoğraf ve konum gönderildi.' : 'Photo and location sent.',
      kept: tr
        ? 'Şu an gönderilemedi. Fotoğraf bu telefonda duruyor, bağlantı gelince kendiliğinden gidecek. 112’yi aramak için internet gerekmez.'
        : 'Couldn’t send just now. The photo stays on this phone and goes by itself once there is a connection. Calling 112 needs no internet.',
      fix: tr ? 'Düzelt ve yeniden gönder' : 'Fix it and send again',
      refused: tr ? 'Gönderilemedi.' : 'It wasn’t sent.',
      map: tr ? 'Sokak adını haritada gör' : 'See the street name on the map',
    };
    const status = callView.querySelector('[data-send-status]');
    const after = callView.querySelector('[data-after]');
    const where = callView.querySelector('[data-where]');
    let keptId = null;
    const tell = (state, text, extra) => {
      status.hidden = false;
      status.className = `send-status is-${state}`;
      status.replaceChildren(text, ...(extra ? [' ', extra] : []));
    };
    const sent = (response) => {
      keptId = null;
      tell('sent', words.sent);
      // The server knows which address is close by.
      const known = parsed(response).querySelector('[data-where]');
      if (known) where.replaceChildren(...known.childNodes);
      after.hidden = false;
      window.history.replaceState(null, '', response.url);
    };
    const refused = (response) => {
      keptId = null;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary';
      button.textContent = words.fix;
      button.addEventListener('click', () => {
        callView.hidden = true;
        view.hidden = false;
        window.scrollTo(0, 0);
      });
      tell('refused', reasonOf(response) || words.refused, button);
      status.scrollIntoView({ block: 'center' });
    };
    // Until the server answers: the point the phone knows, to find the street name on a map.
    const place = () => {
      const lat = sighting.elements.namedItem('lat').value;
      const lng = sighting.elements.namedItem('lng').value;
      where.querySelector('[data-point]')?.remove();
      if (!lat || !lng) return;
      const line = document.createElement('p');
      line.dataset.point = '';
      const link = document.createElement('a');
      link.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.textContent = words.map;
      const point = document.createElement('span');
      point.className = 'hint';
      point.textContent = `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
      line.append(link, ' ', point);
      where.append(line);
    };
    document.addEventListener('emanet:outbox', (event) => {
      const { id, response } = event.detail;
      if (keptId === null || id !== keptId) return;
      if (accepted(response)) sent(response);
      else refused(response);
    });
    sighting.addEventListener('submit', async (event) => {
      if (event.defaultPrevented || !sighting.checkValidity()) return;
      event.preventDefault();
      place();
      after.hidden = true;
      view.hidden = true;
      callView.hidden = false;
      tell('sending', words.sending);
      window.scrollTo(0, 0);
      callView.querySelector('h1')?.focus({ preventScroll: true });
      // The number changes without being read out each time.
      const part = document.createElement('span');
      part.setAttribute('aria-hidden', 'true');
      const { how, id, response } = await deliver(sighting, (done) => {
        part.textContent = percent(done);
        if (!part.isConnected) status.append(' ', part);
      });
      unlock(sighting);
      if (how === 'sent') sent(response);
      else if (how === 'refused') refused(response);
      else if (how === 'signin') window.location.assign(response.url);
      else if (how === 'failed') HTMLFormElement.prototype.submit.call(sighting);
      else {
        keptId = id;
        tell('kept', words.kept);
        show('', (await all().catch(() => null))?.length ?? 1);
      }
    });
  }

  for (const form of document.querySelectorAll('form[data-offline]')) {
    if (callsAtOnce && form === sighting) continue;
    form.addEventListener('submit', async (event) => {
      if (event.defaultPrevented || !form.checkValidity()) return;
      event.preventDefault();
      form.querySelector(':scope > .error')?.remove();
      const { how, response } = await deliver(form, (done) => {
        for (const button of form.querySelectorAll('[data-picker-submit]')) {
          button.textContent = tr ? `Gönderiliyor… ${percent(done)}` : `Sending… ${percent(done)}`;
        }
      });
      if (how === 'sent' || how === 'signin') {
        window.location.assign(response.url);
        return;
      }
      const reason = how === 'refused' ? reasonOf(response) : '';
      if (how === 'failed' || (how === 'refused' && !reason)) {
        // The ordinary way, which at least shows the server's or the browser's error.
        HTMLFormElement.prototype.submit.call(form);
        return;
      }
      unlock(form);
      if (how === 'refused') {
        const line = document.createElement('p');
        line.className = 'error';
        line.setAttribute('role', 'alert');
        line.textContent = reason;
        form.prepend(line);
        return;
      }
      form.reset();
      for (const input of form.querySelectorAll('input[type=file]')) {
        input.dispatchEvent(new Event('change'));
      }
      show(say.kept, (await all().catch(() => null))?.length ?? 1);
      announce(
        tr
          ? 'Çevrimdışı kuyruğa alındı; internet gelince gönderilecek.'
          : 'Saved offline; will sync when online.',
      );
      banner.scrollIntoView({ block: 'center' });
    });
  }

  window.addEventListener('online', () => void flush());
  // Back to the app after a while (the phone was in a pocket): try what is waiting.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void flush();
  });
  void all()
    .then((waiting) => {
      if (waiting?.length) {
        show(say.waiting(waiting.length), waiting.length);
        void flush();
      }
    })
    .catch(() => {});
})();

// One-tap copy for vehicle plates, addresses, and references (buttons carry data-copy).
(() => {
  const tr = document.documentElement.lang === 'tr';
  const done = tr ? 'Kopyalandı' : 'Copied';
  const writeText = async (text) => {
    if (window.navigator?.clipboard?.writeText) {
      await window.navigator.clipboard.writeText(text);
      return true;
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.className = 'visually-hidden';
    document.body.append(area);
    area.select();
    let ok;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  };
  document.addEventListener('click', (event) => {
    const target = event.target;
    const button =
      target && typeof target.closest === 'function' ? target.closest('button[data-copy]') : null;
    if (!button) return;
    const text = button.dataset.copy;
    if (!text) return;
    const label = button.dataset.label || button.textContent || '';
    button.dataset.label = label;
    void writeText(text)
      .then((ok) => {
        if (!ok) return;
        const iconOnly = button.classList.contains('copy-icon');
        if (!iconOnly) button.textContent = done;
        button.classList.add('copied');
        if (typeof window.CustomEvent === 'function') {
          document.dispatchEvent(
            new window.CustomEvent('emanet:toast', {
              detail: tr ? 'Panoya kopyalandı' : 'Copied to clipboard',
            }),
          );
        }
        window.clearTimeout(Number(button.dataset.timer || 0));
        button.dataset.timer = String(
          window.setTimeout(() => {
            if (!iconOnly) button.textContent = button.dataset.label || label;
            button.classList.remove('copied');
          }, 1800),
        );
      })
      .catch(() => {});
  });
})();

// 2earl theme switcher: Auto (device) / Light (sunlight) / Dark, persisted in localStorage.
(() => {
  const KEY = 'emanet.theme';
  const MODES = ['auto', 'light', 'dark'];
  const tr = document.documentElement.lang === 'tr';
  const labels = {
    auto: tr ? 'Tema: Otomatik' : 'Theme: Auto',
    light: tr ? 'Tema: Açık' : 'Theme: Light',
    dark: tr ? 'Tema: Koyu' : 'Theme: Dark',
  };
  const icons = {
    auto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3v18M12 7l5 5-5 5"/></svg>',
    light:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  };
  const read = () => {
    try {
      const saved = window.localStorage.getItem(KEY);
      return saved && MODES.includes(saved) ? saved : 'auto';
    } catch {
      return 'auto';
    }
  };
  const apply = (mode) => {
    if (mode === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.dataset.theme = mode;
    const isDark =
      mode === 'dark' ||
      (mode === 'auto' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
      meta.setAttribute('content', isDark ? '#0d0e11' : '#f6f7f9');
    }
  };
  let current = read();
  apply(current);

  const buttons = [];
  const syncButtons = () => {
    for (const btn of buttons) {
      btn.setAttribute('aria-label', labels[current]);
      btn.setAttribute('title', labels[current]);
      btn.innerHTML = `${icons[current]}<span>${labels[current]}</span>`;
    }
  };
  const makeButton = () => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-btn';
    btn.addEventListener('click', () => {
      current = MODES[(MODES.indexOf(current) + 1) % MODES.length];
      try {
        window.localStorage.setItem(KEY, current);
      } catch {
        // Private browsing: applies for this view only.
      }
      apply(current);
      syncButtons();
      if (typeof window.CustomEvent === 'function') {
        document.dispatchEvent(new window.CustomEvent('emanet:toast', { detail: labels[current] }));
      }
    });
    buttons.push(btn);
    return btn;
  };
  const railAccount = document.querySelector('.rail .account');
  if (railAccount) railAccount.prepend(makeButton());
  const appTools = document.querySelector('.saha .rail .app-tools');
  if (appTools) appTools.prepend(makeButton());
  syncButtons();
})();

// Emanet Saha: instant client-side plate/make/district filter + reward sort on /hunts.
(() => {
  const form = document.querySelector('form[data-hunts]');
  const list = document.querySelector('ul.cards');
  const cards = list ? Array.from(list.querySelectorAll(':scope > li.card')) : [];
  if (!form || !list || cards.length < 2) return;
  const tr = document.documentElement.lang === 'tr';
  const fold = (s) =>
    s
      .toLocaleLowerCase('tr-TR')
      .replace(/ı/g, 'i')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/\s+/g, ' ')
      .trim();

  const bar = document.createElement('div');
  bar.className = 'hunts-filter';
  const box = document.createElement('div');
  box.className = 'hunts-filter-box';
  box.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg>';
  const input = document.createElement('input');
  input.type = 'search';
  input.placeholder = tr ? 'Plaka, marka veya ilçe filtrele…' : 'Filter plate, make or district…';
  input.setAttribute(
    'aria-label',
    tr ? 'Listedeki araçları filtrele' : 'Filter vehicles in this list',
  );
  input.autocomplete = 'off';
  input.spellcheck = false;
  box.append(input);

  const sort = document.createElement('select');
  sort.className = 'hunts-filter-sort';
  sort.setAttribute('aria-label', tr ? 'Araçları sırala' : 'Sort vehicles');
  for (const [value, label] of [
    ['default', tr ? 'Sıralama: Varsayılan' : 'Sort: Default'],
    ['high', tr ? 'Ödül: En yüksek' : 'Reward: Highest'],
    ['low', tr ? 'Ödül: En düşük' : 'Reward: Lowest'],
  ]) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    sort.append(opt);
  }

  const count = document.createElement('span');
  count.className = 'hunts-filter-count count';
  count.setAttribute('role', 'status');
  count.setAttribute('aria-live', 'polite');
  bar.append(box, sort, count);
  list.before(bar);

  const emptyBox = document.createElement('div');
  emptyBox.className = 'panel empty hunts-filter-empty';
  emptyBox.hidden = true;
  const emptyText = document.createElement('p');
  emptyText.textContent = tr
    ? 'Aramanızla eşleşen araç bulunamadı.'
    : 'No vehicles match your filter.';
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'secondary';
  clearBtn.textContent = tr ? 'Filtreyi temizle' : 'Clear filter';
  emptyBox.append(emptyText, clearBtn);
  list.after(emptyBox);

  const index = cards.map((card, order) => {
    const text = fold(card.textContent || '');
    const earn = Number(card.dataset.earn || 0);
    return { card, order, earn, text, compact: text.replace(/\s+/g, '') };
  });
  const applySort = () => {
    const mode = sort.value;
    const sorted = [...index].sort((a, b) =>
      mode === 'high'
        ? b.earn - a.earn || a.order - b.order
        : mode === 'low'
          ? a.earn - b.earn || a.order - b.order
          : a.order - b.order,
    );
    for (const item of sorted) list.append(item.card);
  };
  const filter = () => {
    const q = fold(input.value);
    const qc = q.replace(/\s+/g, '');
    let shown = 0;
    for (const item of index) {
      const match = !q || item.text.includes(q) || item.compact.includes(qc);
      item.card.hidden = !match;
      if (match) shown++;
    }
    emptyBox.hidden = !(Boolean(q) && shown === 0);
    count.classList.toggle('is-filtered', Boolean(q));
    count.classList.toggle('is-empty', Boolean(q) && shown === 0);
    count.textContent = q
      ? tr
        ? `${shown} / ${cards.length} araç`
        : `${shown} / ${cards.length} vehicles`
      : tr
        ? `${cards.length} araç`
        : `${cards.length} vehicles`;
  };
  clearBtn.addEventListener('click', () => {
    input.value = '';
    filter();
    input.focus();
  });
  sort.addEventListener('change', applySort);
  input.addEventListener('input', filter);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && input.value) {
      event.preventDefault();
      input.value = '';
      filter();
    }
  });
  filter();
})();

// Lightweight floating toast helper (aria-live="polite") for theme, copy, and sync feedback.
(() => {
  let toast = null;
  let timer = 0;
  const ensure = () => {
    if (toast) return toast;
    toast = document.createElement('div');
    toast.className = 'ui-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.setAttribute('aria-atomic', 'true');
    document.body.append(toast);
    return toast;
  };
  document.addEventListener('emanet:toast', (event) => {
    const text = typeof event.detail === 'string' ? event.detail.trim() : '';
    if (!text) return;
    const el = ensure();
    el.textContent = text;
    el.classList.add('is-visible');
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      el.classList.remove('is-visible');
    }, 2400);
  });
})();

// Native light-dismiss for <dialog> elements (closedby="any" + Safari backdrop fallback).
(() => {
  for (const dialog of document.querySelectorAll('dialog')) {
    if (!dialog.hasAttribute('closedby')) dialog.setAttribute('closedby', 'any');
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog && dialog.open) dialog.close();
    });
  }
})();

// Emanet Saha: live countdown update for open claim deadlines ([data-expires]).
(() => {
  const nodes = Array.from(document.querySelectorAll('[data-expires]'));
  if (nodes.length === 0) return;
  const tr = document.documentElement.lang === 'tr';
  const format = (expires) => {
    const minutes = Math.max(0, Math.floor((expires - Date.now() / 1000) / 60));
    if (minutes === 0) return tr ? 'Süre doldu' : 'Time is up';
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    const text =
      h > 0 ? `${h} ${tr ? 'sa' : 'h'} ${m} ${tr ? 'dk' : 'min'}` : `${m} ${tr ? 'dk' : 'min'}`;
    return tr ? `${text} kaldı` : `${text} left`;
  };
  const tick = () => {
    const now = Date.now() / 1000;
    for (const el of nodes) {
      const exp = Number(el.dataset.expires);
      if (!Number.isFinite(exp)) continue;
      el.textContent = format(exp);
      const urgent = exp - now < 3 * 3600;
      if (el.classList.contains('status')) {
        el.classList.toggle('expired', urgent);
        el.classList.toggle('active', !urgent);
      } else if (el.classList.contains('countdown-text')) {
        el.classList.toggle('is-urgent', urgent);
      }
    }
  };
  tick();
  window.setInterval(tick, 30_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tick();
  });
})();

// Emanet Saha: Turkish IBAN auto-formatting (4-character groups) + live ISO 13616 MOD-97 check.
(() => {
  const tr = document.documentElement.lang === 'tr';
  const mod97 = (iban) => {
    const rearranged = iban.slice(4) + iban.slice(0, 4);
    let rem = 0;
    for (const ch of rearranged) {
      const code = ch.charCodeAt(0);
      const digits = code >= 65 && code <= 90 ? String(code - 55) : ch;
      for (const d of digits) {
        rem = (rem * 10 + Number(d)) % 97;
      }
    }
    return rem === 1;
  };
  const formatIban = (raw) => {
    let clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean && /^\d/.test(clean)) clean = `TR${clean}`;
    clean = clean.slice(0, 26);
    return { clean, grouped: clean.replace(/(.{4})/g, '$1 ').trim() };
  };

  for (const input of document.querySelectorAll('[data-iban-input]')) {
    const status = input.closest('.iban-field')?.querySelector('[data-iban-status]');
    const update = (reformat) => {
      const { clean, grouped } = formatIban(input.value);
      if (reformat && input.value !== grouped) {
        const pos = input.selectionStart ?? grouped.length;
        const beforeClean = input.value
          .slice(0, pos)
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '').length;
        input.value = grouped;
        const nextPos = beforeClean + Math.floor(Math.max(0, beforeClean - 1) / 4);
        try {
          input.setSelectionRange(nextPos, nextPos);
        } catch {
          // Ignore selection errors on unsupported input types.
        }
      }
      if (!status) return;
      status.classList.remove('is-ok', 'is-warn', 'is-err');
      if (!clean) {
        status.textContent = tr
          ? 'TR ile başlayan, kendi adınıza 26 karakterlik IBAN. Boşluklar otomatik düzenlenir.'
          : '26 characters starting with TR, in your own name. Spaces are formatted automatically.';
        return;
      }
      if (!clean.startsWith('TR')) {
        status.classList.add('is-err');
        status.textContent = tr
          ? 'Türkiye IBAN’ı “TR” ile başlamalıdır.'
          : 'A Turkish IBAN must start with “TR”.';
        return;
      }
      if (clean.length < 26) {
        status.classList.add('is-warn');
        status.textContent = tr
          ? `${clean.length} / 26 karakter girildi.`
          : `${clean.length} / 26 characters entered.`;
        return;
      }
      if (!/^TR\d{24}$/.test(clean) || !mod97(clean)) {
        status.classList.add('is-err');
        status.textContent = tr
          ? 'IBAN doğrulama hanesi hatalı — lütfen rakamları kontrol edin.'
          : 'IBAN checksum is invalid — please check the digits.';
        return;
      }
      status.classList.add('is-ok');
      status.textContent = tr
        ? 'Geçerli Türkiye IBAN’ı (26 karakter).'
        : 'Valid Turkish IBAN (26 characters).';
    };

    input.addEventListener('input', () => update(true));
    input.addEventListener('blur', () => update(true));
    update(false);
  }
})();

// Emanet Saha: show VKN only when the chosen tax class requires it (commercial, professional, company).
(() => {
  const tr = document.documentElement.lang === 'tr';
  for (const fieldset of document.querySelectorAll('[data-tax-fieldset]')) {
    const wrap = fieldset.querySelector('[data-vkn-wrap]');
    const label = fieldset.querySelector('[data-vkn-label]');
    const vknInput = wrap?.querySelector('input[name="vkn"]');
    const radios = Array.from(fieldset.querySelectorAll('input[type="radio"][name="tax_class"]'));
    if (!wrap || !vknInput || radios.length === 0) continue;

    const sync = () => {
      const checked = radios.find((r) => r.checked)?.value || 'non_taxpayer';
      const needed =
        checked === 'commercial' || checked === 'professional' || checked === 'company';
      wrap.hidden = !needed;
      vknInput.required = needed && !fieldset.disabled;
      if (!needed) {
        vknInput.value = '';
      } else if (label) {
        label.textContent =
          checked === 'company'
            ? tr
              ? 'Şirket vergi kimlik numarası (VKN — 10 hane)'
              : 'Company tax number (VKN, 10 digits)'
            : tr
              ? 'Vergi kimlik numarası (VKN) veya T.C. kimlik no (10–11 hane)'
              : 'Tax number (VKN or T.C. kimlik no, 10–11 digits)';
      }
    };

    for (const r of radios) r.addEventListener('change', sync);
    sync();
  }
})();

// Emanet Saha: the addresses of a vehicle being looked for. How far each one is and which ones the
// agent has already looked at are worked out and kept on the phone only; an address is remembered
// as a short number, never as text, and forgotten after a week.
(() => {
  const list = document.querySelector('[data-places]');
  if (!list) return;
  const tr = document.documentElement.lang === 'tr';
  const cards = Array.from(list.querySelectorAll(':scope > [data-place]'));
  const KEY = 'emanet.looked';
  const WEEK = 7 * 86_400_000;
  const shortNumber = (text) => {
    let n = 5381;
    for (const ch of text) n = ((n * 33) ^ ch.codePointAt(0)) >>> 0;
    return n.toString(36);
  };
  let looked = {};
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEY) ?? '{}');
    looked = Object.fromEntries(
      Object.entries(kept).filter(([, at]) => typeof at === 'number' && Date.now() - at < WEEK),
    );
  } catch {
    // Nothing remembered.
  }
  const save = () => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(looked));
    } catch {
      // Private mode: remembered until the page closes.
    }
  };
  save();
  const metres = new Map();
  const key = (card) => `${list.dataset.places}:${shortNumber(card.dataset.place)}`;
  // Not looked at first, then the nearest, then as the creditor listed them.
  const order = () => {
    const far = (card) => metres.get(card) ?? Number.MAX_VALUE;
    const sorted = [...cards].sort(
      (a, b) =>
        Number(Boolean(looked[key(a)])) - Number(Boolean(looked[key(b)])) ||
        far(a) - far(b) ||
        cards.indexOf(a) - cards.indexOf(b),
    );
    for (const card of sorted) list.append(card);
  };
  const everywhere = document.querySelector('[data-all-looked]');
  const paint = () => {
    for (const card of cards) {
      const at = looked[key(card)];
      const button = card.querySelector('[data-looked]');
      card.classList.toggle('is-looked', Boolean(at));
      button.setAttribute('aria-pressed', String(Boolean(at)));
      const time =
        at &&
        new Date(at).toLocaleString(tr ? 'tr-TR' : 'en-GB', {
          weekday: 'short',
          hour: '2-digit',
          minute: '2-digit',
        });
      button.querySelector('[data-looked-text]').textContent = at
        ? tr
          ? `Bakıldı: ${time} · Geri al`
          : `Looked: ${time} · Undo`
        : tr
          ? 'Baktım, burada yok'
          : 'I looked, it isn’t here';
    }
    if (everywhere) everywhere.hidden = !cards.every((card) => looked[key(card)]);
  };
  for (const card of cards) {
    const button = card.querySelector('[data-looked]');
    button.hidden = false;
    button.addEventListener('click', () => {
      const { [key(card)]: before, ...rest } = looked;
      looked = before ? rest : { ...looked, [key(card)]: Date.now() };
      save();
      paint();
      order();
      button.focus({ preventScroll: true });
    });
  }
  paint();
  order();

  const located = cards.filter((card) => card.dataset.lat);
  if (!located.length || !('geolocation' in navigator)) return;
  const box = document.querySelector('[data-nearest]');
  const status = box?.querySelector('[data-nearest-status]');
  const measure = (asked) =>
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const rad = Math.PI / 180;
        for (const card of located) {
          const lat = Number(card.dataset.lat);
          const x =
            (Number(card.dataset.lng) - coords.longitude) *
            rad *
            Math.cos(((lat + coords.latitude) / 2) * rad);
          const y = (lat - coords.latitude) * rad;
          const away = Math.hypot(x, y) * 6_371_000;
          metres.set(card, away);
          const label = card.querySelector('[data-distance]');
          label.textContent =
            away < 950
              ? `${Math.max(50, Math.round(away / 50) * 50)} m`
              : `${(away / 1000).toLocaleString(tr ? 'tr-TR' : 'en-GB', { maximumFractionDigits: away < 10_000 ? 1 : 0 })} km`;
          label.hidden = false;
        }
        if (box) box.hidden = true;
        order();
      },
      () => {
        if (asked && status)
          status.textContent = tr
            ? 'Konum alınamadı. Bu site için konuma izin verin.'
            : 'No location. Allow location for this site.';
      },
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 10_000 },
    );
  // Asked only when the agent wants it; done by itself where location is already allowed.
  if (box) box.hidden = false;
  box?.querySelector('[data-nearest-ask]')?.addEventListener('click', () => measure(true));
  navigator.permissions
    ?.query({ name: 'geolocation' })
    .then((permission) => {
      if (permission.state === 'granted') measure(false);
    })
    .catch(() => {});
})();

// Print buttons (data-print): the CSP allows no inline handlers.
(() => {
  document.addEventListener('click', (event) => {
    if (event.target.closest?.('button[data-print]')) window.print();
  });
})();

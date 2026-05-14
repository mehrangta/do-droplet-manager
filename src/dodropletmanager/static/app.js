/* ══════════════════════════════════════
   DO DROPLET MANAGER  ·  app.js
   ══════════════════════════════════════ */

/* ── State ── */
const state = {
  token: '',
  connected: false,
  regions: [],
  sizes: [],
  images: [],
  sshKeys: [],
  selected: {
    region: null,
    size: null,
    image: null,
    sshKeys: [],
  },
};

/* ── DOM refs ── */
const $ = id => document.getElementById(id);
const $$ = sel => document.querySelectorAll(sel);

const apiBanner    = $('api-banner');
const tokenInput   = $('token-input');
const connectBtn   = $('connect-btn');
const toggleBtn    = $('toggle-token');
const accountEmail = $('account-email');
const accountLabel = apiBanner.closest('.app')
  ? document.querySelector('.account-label') : null;
const statusDot    = $('status-dot');
const createBtn    = $('create-btn');
const creatorForm  = $('creator-form');
const regionGrid   = $('region-grid');
const sizeGrid     = $('size-grid');
const imageGrid    = $('image-grid');
const osTabs       = $('os-tabs');
const costValue    = $('cost-value');
const sshKeyList   = $('ssh-key-list');

// Add Initialization scripts (User Data) UI
const optUserdata      = $('opt-userdata');
const userdataContainer= $('userdata-container');

if (optUserdata && userdataContainer) {
  optUserdata.addEventListener('change', (e) => {
    userdataContainer.style.display = e.target.checked ? 'block' : 'none';
  });
}
const dropletsContainer = $('droplets-container');
const refreshBtn   = $('refresh-btn');

// Past Configs UI
const pastConfigsField = $('past-configs-field');
const pastConfigsSelect = $('past-configs-select');
const loadConfigBtn = $('load-config-btn');

// Modal
const modalBackdrop = $('modal-backdrop');
const modalTitle    = $('modal-title');
const modalBody     = $('modal-body');
const modalClose    = $('modal-close');
const modalClose2   = $('modal-close2');
const modalCopy     = $('modal-copy');
let modalData = null;

/* ── Canvas Background ── */
(function initCanvas() {
  const canvas = $('bg-canvas');
  const ctx = canvas.getContext('2d');
  let W, H, particles = [];

  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }

  function randomParticle() {
    return {
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.5 + 0.3,
      vx: (Math.random() - 0.5) * 0.15,
      vy: (Math.random() - 0.5) * 0.15,
      alpha: Math.random() * 0.4 + 0.05,
    };
  }

  resize();
  window.addEventListener('resize', () => { resize(); particles = []; });

  for (let i = 0; i < 120; i++) particles.push(randomParticle());

  function draw() {
    ctx.clearRect(0, 0, W, H);
    // Grid lines
    ctx.strokeStyle = 'rgba(0,148,255,0.04)';
    ctx.lineWidth = 1;
    const step = 80;
    for (let x = 0; x < W; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y < H; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    // Particles
    particles.forEach(p => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(0,200,255,${p.alpha})`;
      ctx.fill();
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0 || p.x > W) p.vx *= -1;
      if (p.y < 0 || p.y > H) p.vy *= -1;
    });
    requestAnimationFrame(draw);
  }
  draw();
})();

/* ── Past Configs ── */
let pastConfigsMap = [];

async function fetchConfigs() {
  const res = await apiPost('/api/configs', {});
  if (res?.ok && res.configs && res.configs.length > 0) {
    pastConfigsMap = res.configs;
    pastConfigsSelect.innerHTML = '<option value="">-- Select a past configuration --</option>';
    res.configs.forEach((cfg, idx) => {
      const opt = document.createElement('option');
      opt.value = idx;
      opt.textContent = `${cfg.name || 'Unnamed'} (${cfg.region || '?'}, ${cfg.size || '?'})`;
      pastConfigsSelect.appendChild(opt);
    });
    pastConfigsField.style.display = 'block';
  } else {
    pastConfigsField.style.display = 'none';
  }
}

pastConfigsSelect.addEventListener('change', () => {
  loadConfigBtn.disabled = pastConfigsSelect.value === "";
});

loadConfigBtn.addEventListener('click', () => {
  const idx = parseInt(pastConfigsSelect.value, 10);
  if (isNaN(idx) || !pastConfigsMap[idx]) return;
  const cfg = pastConfigsMap[idx];

  // Try to set name
  if (cfg.name) $('droplet-name').value = cfg.name;

  // Try to select region
  if (cfg.region) {
    const rBtn = document.querySelector(`.region-card[data-slug="${cfg.region}"]`);
    if (rBtn) rBtn.click();
  }

  // Try to select size
  if (cfg.size) {
    // If not found in current filter, try "all"
    let sBtn = document.querySelector(`.size-card[data-slug="${cfg.size}"]`);
    if (!sBtn) {
      const allBtn = document.querySelector('.filter-btn[data-filter="all"]');
      if (allBtn) allBtn.click();
      sBtn = document.querySelector(`.size-card[data-slug="${cfg.size}"]`);
    }
    if (sBtn) sBtn.click();
  }

  // Try to select image
  if (cfg.image) {
    const imgObj = state.images.find(i => i.slug === cfg.image);
    if (imgObj && imgObj.distribution) {
      const t = document.querySelector(`.os-tab[data-dist="${imgObj.distribution}"]`);
      if (t) t.click();
      const iBtn = document.querySelector(`.os-card[data-slug="${cfg.image}"]`);
      if (iBtn) iBtn.click();
    }
  }

  // SSH keys
  state.selected.sshKeys = cfg.ssh_key_ids || [];
  $$('.ssh-key-item input[type="checkbox"]').forEach(cb => {
    cb.checked = state.selected.sshKeys.includes(parseInt(cb.value, 10));
  });

  // Extras
  $('opt-ipv6').checked = !!cfg.ipv6;
  $('opt-monitoring').checked = !!cfg.monitoring;
  $('opt-backups').checked = !!cfg.backups;

  // User data
  if (cfg.user_data) {
    $('opt-userdata').checked = true;
    userdataContainer.style.display = 'block';
    $('input-userdata').value = cfg.user_data;
  } else {
    $('opt-userdata').checked = false;
    userdataContainer.style.display = 'none';
    $('input-userdata').value = '';
  }

  updateCost();
  toast('Configuration loaded', 'info');
});

/* ── Toast ── */
function toast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const icons = { success: '✅', error: '❌', info: 'ℹ️', warn: '⚠️' };
  el.textContent = `${icons[type] || ''} ${msg}`;
  $('toast-container').appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

/* ── Loading ── */
function setLoading(btn, loading, text = null) {
  if (loading) {
    btn.dataset.origText = btn.innerHTML;
    btn.classList.add('loading');
    if (text) btn.innerHTML = text;
  } else {
    btn.classList.remove('loading');
    if (btn.dataset.origText) btn.innerHTML = btn.dataset.origText;
  }
}

/* ── API helpers ── */
async function apiPost(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

/* ── Connect ── */
connectBtn.addEventListener('click', async () => {
  const token = tokenInput.value.trim();
  if (!token) { toast('Please enter an API token', 'error'); return; }

  setLoading(connectBtn, true, '  Connecting…');
  const data = await apiPost('/api/validate', { token }).catch(() => null);
  setLoading(connectBtn, false);

  if (!data?.ok) {
    toast(data?.error || 'Connection failed', 'error');
    return;
  }

  state.token = token;
  state.connected = true;

  // Update UI
  apiBanner.classList.add('connected');
  statusDot.classList.add('connected');
  accountEmail.textContent = data.email;
  document.querySelector('.account-label').textContent = 'Connected';
  createBtn.disabled = false;

  toast(`Connected as ${data.email}`, 'success');
  await fetchOptions();
  await fetchConfigs();
  await fetchDroplets();
});

/* ── Toggle token visibility ── */
toggleBtn.addEventListener('click', () => {
  tokenInput.type = tokenInput.type === 'password' ? 'text' : 'password';
});

/* ── Token enter key ── */
tokenInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') connectBtn.click();
});

/* ── Nav tabs ── */
$$('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('.nav-item').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.tab;
    $$('.tab-panel').forEach(p => p.classList.add('hidden'));
    $(`tab-${tab}`).classList.remove('hidden');
    if (tab === 'list' && state.connected) fetchDroplets();
  });
});

/* ── Fetch options ── */
async function fetchOptions() {
  if (!state.connected) return;

  regionGrid.innerHTML = '<div class="skeleton-row"><span></span><span></span><span></span><span></span></div>';
  sizeGrid.innerHTML   = '<div class="skeleton-row"><span></span><span></span><span></span><span></span></div>';
  imageGrid.innerHTML  = '<div class="skeleton-row"><span></span><span></span><span></span><span></span></div>';

  const data = await apiPost('/api/options', { token: state.token });
  if (!data?.ok) { toast(data?.error || 'Failed to load options', 'error'); return; }

  state.regions  = data.regions;
  state.sizes    = data.sizes;
  state.images   = data.images;
  state.sshKeys  = data.ssh_keys;

  renderRegions();
  renderSizes('basic');
  renderImageTabs();
  renderSSHKeys();
}

/* ── REGIONS ── */
const regionFlags = {
  nyc: '🇺🇸', sfo: '🇺🇸', ams: '🇳🇱', sgp: '🇸🇬',
  lon: '🇬🇧', fra: '🇩🇪', tor: '🇨🇦', blr: '🇮🇳',
  syd: '🇦🇺', atl: '🇺🇸', ric: '🇺🇸', default: '🌐',
};
function regionFlag(slug) {
  const key = Object.keys(regionFlags).find(k => slug.startsWith(k));
  const emojiStr = regionFlags[key] || regionFlags.default;
  const code = Array.from(emojiStr)
    .map(c => c.codePointAt(0).toString(16))
    .filter(c => c !== 'fe0f')
    .join('-');
  return `<img class="emoji" src="https://cdnjs.cloudflare.com/ajax/libs/twemoji/14.0.2/svg/${code}.svg" alt="${emojiStr}" data-code="${code}" />`;
}

function renderRegions() {
  regionGrid.innerHTML = '';
  state.regions.forEach(r => {
    const el = document.createElement('div');
    el.className = 'card region-card';
    el.dataset.slug = r.slug;
    el.innerHTML = `
      <div class="card-check">✓</div>
      <div class="region-flag">${regionFlag(r.slug)}</div>
      <div class="region-name">${r.name}</div>
      <div class="region-slug">${r.slug}</div>
    `;
    el.addEventListener('click', () => selectCard(regionGrid, el, () => {
      state.selected.region = r.slug;
      
      const activeFilterBtn = document.querySelector('.filter-btn.active');
      const filter = activeFilterBtn ? activeFilterBtn.dataset.filter : 'basic';
      renderSizes(filter);

      updateCost();
    }));
    regionGrid.appendChild(el);
  });
}

/* ── SIZES ── */
const sizeCategories = {
  basic:   s => s.slug.startsWith('s-'),
  general: s => s.slug.startsWith('g-') || s.slug.startsWith('gd-'),
  cpu:     s => s.slug.startsWith('c-') || s.slug.startsWith('co-'),
  mem:     s => s.slug.startsWith('m-') || s.slug.startsWith('mo-'),
  all:     () => true,
};

function renderSizes(filter) {
  sizeGrid.innerHTML = '';
  
  // Create a base filter with category and region filtering
  let filtered = state.sizes.filter(sizeCategories[filter] || (() => true));
  
  // If a region is selected, only show sizes available in that region
  if (state.selected.region) {
    filtered = filtered.filter(s => Array.isArray(s.regions) && s.regions.includes(state.selected.region));
  }
  
  if (!filtered.length) {
    sizeGrid.innerHTML = '<span class="muted">No sizes in this category for the selected region.</span>';
    return;
  }
  filtered.forEach(s => {
    const el = document.createElement('div');
    el.className = 'card size-card';
    el.dataset.slug = s.slug;
    el.innerHTML = `
      <div class="card-check">✓</div>
      <div class="size-slug">${s.slug}</div>
      <div class="size-specs">
        <span class="spec"><strong>${s.vcpus}</strong> vCPU</span>
        <span class="spec"><strong>${(s.memory/1024).toFixed(s.memory>=1024?1:0)}</strong> GB RAM</span>
        <span class="spec"><strong>${s.disk}</strong> GB SSD</span>
      </div>
      <div class="size-price">$${s.price_monthly}/mo</div>
    `;
    el.addEventListener('click', () => selectCard(sizeGrid, el, () => {
      state.selected.size = s;
      updateCost();
    }));
    sizeGrid.appendChild(el);
  });

  // Re-select if previously selected and still available
  if (state.selected.size) {
    const prev = sizeGrid.querySelector(`[data-slug="${state.selected.size.slug}"]`);
    if (prev) {
      prev.classList.add('selected');
    } else {
      // Clear selection if the current size is no longer available
      state.selected.size = null;
    }
  }
}

$$('.filter-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('.filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    renderSizes(btn.dataset.filter);
  });
});

/* ── IMAGES ── */
const osIcons = {
  ubuntu:  '🟠', debian: '🌀', fedora: '🎩', centos: '🔵',
  rocky:   '🪨', almalinux: '🟡', freebsd: '😈', arch: '🏹',
  default: '🐧',
};
function osIcon(dist) {
  const key = Object.keys(osIcons).find(k => dist?.toLowerCase().includes(k));
  return osIcons[key] || osIcons.default;
}

function renderImageTabs() {
  const dists = [...new Set(state.images.map(i => i.distribution))].sort();
  osTabs.innerHTML = '';
  dists.forEach((d, idx) => {
    const el = document.createElement('button');
    el.className = `os-tab${idx === 0 ? ' active' : ''}`;
    el.type = 'button';
    el.dataset.dist = d;
    el.textContent = d;
    el.addEventListener('click', () => {
      $$('.os-tab').forEach(b => b.classList.remove('active'));
      el.classList.add('active');
      renderImages(d);
    });
    osTabs.appendChild(el);
  });
  if (dists.length) renderImages(dists[0]);
}

function renderImages(dist) {
  imageGrid.innerHTML = '';
  const filtered = state.images.filter(i => i.distribution === dist);
  filtered.forEach(img => {
    const el = document.createElement('div');
    el.className = 'card os-card';
    el.dataset.slug = img.slug;
    el.innerHTML = `
      <div class="card-check">✓</div>
      <div class="os-icon">${osIcon(img.distribution)}</div>
      <div class="os-name">${img.name}</div>
      <div class="os-dist">${img.distribution}</div>
    `;
    el.addEventListener('click', () => selectCard(imageGrid, el, () => {
      state.selected.image = img.slug;
    }));
    imageGrid.appendChild(el);
  });

  if (state.selected.image) {
    const prev = imageGrid.querySelector(`[data-slug="${state.selected.image}"]`);
    if (prev) prev.classList.add('selected');
  }
}

/* ── SSH Keys ── */
function renderSSHKeys() {
  sshKeyList.innerHTML = '';
  if (!state.sshKeys.length) {
    sshKeyList.innerHTML = '<span class="muted">No SSH keys on your account. <a href="https://cloud.digitalocean.com/account/security" target="_blank" style="color:var(--accent)">Add one →</a></span>';
    return;
  }
  state.sshKeys.forEach(k => {
    const label = document.createElement('label');
    label.className = 'ssh-key-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = k.id;
    cb.addEventListener('change', () => {
      if (cb.checked) {
        if (!state.selected.sshKeys.includes(k.id))
          state.selected.sshKeys.push(k.id);
      } else {
        state.selected.sshKeys = state.selected.sshKeys.filter(id => id !== k.id);
      }
    });
    label.appendChild(cb);
    const name = document.createElement('span');
    name.className = 'key-name';
    name.textContent = k.name;
    const id = document.createElement('span');
    id.className = 'key-id';
    id.textContent = `ID: ${k.id}`;
    label.appendChild(name);
    label.appendChild(id);
    sshKeyList.appendChild(label);
  });
}

/* ── Select card helper ── */
function selectCard(grid, el, cb) {
  grid.querySelectorAll('.card').forEach(c => c.classList.remove('selected'));
  el.classList.add('selected');
  cb();
}

/* ── Cost preview ── */
function updateCost() {
  if (state.selected.size) {
    costValue.textContent = `$${state.selected.size.price_monthly}/mo`;
  }
}

/* ── CREATE DROPLET ── */
creatorForm.addEventListener('submit', async e => {
  e.preventDefault();
  if (!state.connected) { toast('Connect your API token first', 'error'); return; }

  const name   = $('droplet-name').value.trim() || 'my-droplet';
  const region = state.selected.region;
  const size   = state.selected.size?.slug;
  const image  = state.selected.image;

  if (!region) { toast('Select a region', 'error'); return; }
  if (!size)   { toast('Select a size', 'error'); return; }
  if (!image)  { toast('Select an operating system', 'error'); return; }

  const body = {
    token: state.token,
    name,
    region,
    size,
    image,
    ssh_key_ids: state.selected.sshKeys,
    ipv6:       $('opt-ipv6').checked,
    monitoring: $('opt-monitoring').checked,
    backups:    $('opt-backups').checked,
    user_data:  $('opt-userdata').checked ? $('input-userdata').value : "",
  };

  setLoading(createBtn, true, '  Creating…');
  createBtn.disabled = true;

  const resp = await apiPost('/api/create', body).catch(() => null);

  setLoading(createBtn, false);
  createBtn.disabled = false;

  if (!resp?.ok) {
    toast(resp?.error || 'Failed to create droplet', 'error');
    return;
  }

  toast('Droplet created successfully!', 'success');
  showResultModal(resp);
});

/* ── Result Modal ── */
function showResultModal(d) {
  modalData = d;
  $('modal-icon').textContent = '🚀';
  modalTitle.textContent = 'Droplet Created!';

  const loginInfo = d.ssh_key_ids?.length
    ? `ssh root@${d.ipv4 || '<IP pending>'}`
    : 'Set via DigitalOcean console (no SSH key)';

  modalBody.innerHTML = `
    <div class="info-grid">
      <div class="info-row">
        <span class="info-key">Name</span>
        <span class="info-val">${d.name}</span>
      </div>
      <div class="info-row">
        <span class="info-key">Droplet ID</span>
        <span class="info-val highlight">${d.id}</span>
      </div>
      <div class="info-row">
        <span class="info-key">Status</span>
        <span class="info-val">${d.status}</span>
      </div>
      <div class="info-row">
        <span class="info-key">Region</span>
        <span class="info-val">${d.region}</span>
      </div>
      <div class="info-row">
        <span class="info-key">Size</span>
        <span class="info-val">${d.size}</span>
      </div>
      <div class="info-row">
        <span class="info-key">Image</span>
        <span class="info-val">${d.image}</span>
      </div>
      <div class="info-row">
        <span class="info-key">IPv4</span>
        <span class="info-val highlight">${d.ipv4 || 'Pending…'}</span>
      </div>
      ${d.ipv6 ? `<div class="info-row">
        <span class="info-key">IPv6</span>
        <span class="info-val highlight">${d.ipv6}</span>
      </div>` : ''}
      <div class="info-row">
        <span class="info-key">SSH Login</span>
        <span class="info-val highlight">${loginInfo}</span>
      </div>
    </div>
    <div class="info-note">
      ℹ️ ${d.note}
    </div>
  `;

  modalBackdrop.classList.remove('hidden');
}

modalClose.addEventListener('click',  () => modalBackdrop.classList.add('hidden'));
modalClose2.addEventListener('click', () => modalBackdrop.classList.add('hidden'));
modalBackdrop.addEventListener('click', e => {
  if (e.target === modalBackdrop) modalBackdrop.classList.add('hidden');
});

modalCopy.addEventListener('click', () => {
  if (!modalData) return;
  const text = [
    `Droplet: ${modalData.name}`,
    `ID: ${modalData.id}`,
    `Region: ${modalData.region}`,
    `Size: ${modalData.size}`,
    `Image: ${modalData.image}`,
    `IPv4: ${modalData.ipv4 || 'Pending'}`,
    `IPv6: ${modalData.ipv6 || 'N/A'}`,
    `SSH: ssh root@${modalData.ipv4 || '<IP pending>'}`,
  ].join('\n');
  navigator.clipboard.writeText(text).then(() => toast('Details copied!', 'success'));
});

/* ── Droplets List ── */
async function fetchDroplets() {
  if (!state.connected) return;
  dropletsContainer.innerHTML = '<div class="empty-state">Loading…</div>';

  const data = await apiPost('/api/droplets', { token: state.token });
  if (!data?.ok) {
    dropletsContainer.innerHTML = `<div class="empty-state">Error: ${data?.error}</div>`;
    return;
  }

  if (!data.droplets.length) {
    dropletsContainer.innerHTML = '<div class="empty-state">No droplets found in your account.</div>';
    return;
  }

  dropletsContainer.innerHTML = '';
  data.droplets.forEach(d => {
    const card = document.createElement('div');
    card.className = 'droplet-card';
    const statusClass = d.status === 'active' ? 'status-active'
                      : d.status === 'new'    ? 'status-new'
                      : 'status-off';
    const created = d.created_at ? new Date(d.created_at).toLocaleDateString() : '–';
    card.innerHTML = `
      <div class="droplet-status ${statusClass}"></div>
      <div class="droplet-info">
        <div class="droplet-name">${d.name}</div>
        <div class="droplet-meta">
          <span>ID: <strong>${d.id}</strong></span>
          <span>Region: <strong>${d.region}</strong></span>
          <span>Size: <strong>${d.size}</strong></span>
          <span>Status: <strong>${d.status}</strong></span>
          <span>Created: <strong>${created}</strong></span>
        </div>
      </div>
      <div class="droplet-ips">
        <div class="droplet-ip" style="cursor: pointer; cursor: pointer; text-decoration: underline; text-underline-offset: 4px; text-decoration-style: dotted;" title="Click to copy IPv4">IPv4: ${d.ipv4}</div>
        <div class="droplet-ip" style="cursor: pointer; cursor: pointer; text-decoration: underline; text-underline-offset: 4px; text-decoration-style: dotted; font-size: 0.85em; color: var(--fg-muted);" title="Click to copy IPv6">IPv6: ${d.ipv6}</div>
      </div>
      <div class="droplet-actions">
        <button class="btn btn-secondary btn-restart" data-id="${d.id}" data-name="${d.name}" title="Gracefully reboot this droplet">↻ Restart</button>
        <button class="btn btn-danger btn-delete" data-id="${d.id}" data-name="${d.name}">Delete</button>
      </div>
    `;
    
    // Add copy listener for IPs
    card.querySelectorAll('.droplet-ip').forEach(ipEl => {
      ipEl.addEventListener('click', () => {
        const ip = ipEl.textContent.replace('IPv4: ', '').replace('IPv6: ', '').trim();
        if (ip && ip !== '–') {
          navigator.clipboard.writeText(ip);
          toast(`Copied ${ip} to clipboard!`, 'success');
        }
      });
    });

    card.querySelector('.btn-restart').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const id = btn.dataset.id;
      const name = btn.dataset.name;
      if (!confirm(`Restart droplet "${name}"?`)) return;

      setLoading(btn, true, 'Restarting…');
      const res = await apiPost('/api/restart', { token: state.token, droplet_id: id }).catch(() => null);
      setLoading(btn, false);

      if (res?.ok) {
        toast(`Restart requested for "${name}"`, 'success');
        fetchDroplets();
      } else {
        toast(res?.error || 'Restart failed', 'error');
      }
    });

    card.querySelector('.btn-delete').addEventListener('click', async (e) => {
      const id   = e.currentTarget.dataset.id;
      const name = e.currentTarget.dataset.name;
      if (!confirm(`Delete droplet "${name}"? This cannot be undone.`)) return;
      const res = await apiPost('/api/delete', { token: state.token, droplet_id: id });
      if (res?.ok) { toast(`Droplet "${name}" deleted`, 'success'); fetchDroplets(); }
      else toast(res?.error || 'Delete failed', 'error');
    });
    dropletsContainer.appendChild(card);
  });
}

refreshBtn.addEventListener('click', fetchDroplets);

/* ── Initialization ── */
window.addEventListener('DOMContentLoaded', () => {
  const injectedTokenMeta = document.querySelector('meta[name="do-token"]');
  if (injectedTokenMeta && injectedTokenMeta.content) {
    tokenInput.value = injectedTokenMeta.content;
    connectBtn.click();
  }
});

const API_BASE = '';

const state = {
  token: localStorage.getItem('seller_token') || null,
  role: localStorage.getItem('user_role') || null,
  seller: null,
  currentProductId: null,
  selectedRating: 0,
};

// Integrazione Telegram WebApp
const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
if (tg) {
  tg.ready();
  tg.expand();
  const tgUser = tg.initDataUnsafe && tg.initDataUnsafe.user;
  if (tgUser) {
    document.getElementById('userPill').textContent = '@' + (tgUser.username || tgUser.first_name || 'utente');
  }
}

function toast(message, type = '') {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = 'toast show ' + type;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2600);
}

async function api(path, { method = 'GET', body, auth = false, isForm = false } = {}) {
  const headers = {};
  if (!isForm) headers['Content-Type'] = 'application/json';
  if (auth && state.token) headers['Authorization'] = 'Bearer ' + state.token;

  const res = await fetch(API_BASE + path, {
    method,
    headers,
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  });

  let data;
  try { data = await res.json(); } catch (e) { data = {}; }
  if (!res.ok) throw new Error(data.error || `Errore (${res.status})`);
  return data;
}

function starsHtml(avg, count) {
  const rounded = Math.round(avg || 0);
  let s = '';
  for (let i = 1; i <= 5; i++) s += i <= rounded ? '&#9733;' : '&#9734;';
  return `<span class="stars">${s}<span class="count">(${count || 0})</span></span>`;
}

function escapeHtml(str) {
  return (str || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function showView(id) {
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

function openModal(id) { document.getElementById(id).classList.add('active'); }
function closeModal(id) { document.getElementById(id).classList.remove('active'); }

document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.dataset.close));
});

// Controllo navigazione Tabbar
document.querySelectorAll('.tabbar button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tabbar button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    if (btn.dataset.tab === 'home') {
      showView('view-home');
      loadHome();
    } else {
      routeAreaPrivata();
    }
  });
});

function routeAreaPrivata() {
  if (state.token) {
    if (state.role === 'admin') {
      showView('view-admin');
      loadAdminDashboard();
    } else {
      showView('view-dashboard');
      loadDashboard();
    }
  } else {
    showView('view-seller-auth');
  }
}

// -----------------------------------------------------------------------------
// SEZIONE PUBBLICA - VETRINA & HOME
// -----------------------------------------------------------------------------
async function loadHome(search) {
  const container = document.getElementById('homeContent');
  container.innerHTML = '<div class="spinner">Aggiornamento vetrina...</div>';
  try {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    const { products } = await api('/api/products' + qs);

    if (!products.length) {
      container.innerHTML = `<div class="empty-state"><div class="stamp">&#128722;</div><p>Nessun articolo disponibile in questo momento.</p></div>`;
      return;
    }

    container.innerHTML = `<div class="product-grid">${products.map(p => `
      <div class="tag-card" data-id="${p.id}">
        <div class="photo" ${p.photo_url ? `style="background-image:url('${p.photo_url}')"` : ''}>${p.photo_url ? '' : 'Nessuna Foto'}</div>
        <div class="body">
          <div class="name">${escapeHtml(p.name)}</div>
          <div class="price">&euro; ${Number(p.price).toFixed(2)}</div>
          ${starsHtml(p.rating_avg, p.rating_count)}
          <div class="shop">${escapeHtml(p.shop_name)}</div>
        </div>
      </div>
    `).join('')}</div>`;

    container.querySelectorAll('.tag-card').forEach(card => {
      card.addEventListener('click', () => openProduct(card.dataset.id));
    });
  } catch (err) {
    container.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
  }
}

async function openProduct(id) {
  state.currentProductId = id;
  showView('view-product');
  const container = document.getElementById('productContent');
  container.innerHTML = '<div class="spinner">Caricamento scheda articolo...</div>';
  try {
    const { product, reviews } = await api(`/api/products/${id}`);
    container.innerHTML = `
      <div class="detail-photo" ${product.photo_url ? `style="background-image:url('${product.photo_url}')"` : ''}></div>
      <div class="detail-header">
        <div>
          <div class="detail-name">${escapeHtml(product.name)}</div>
          <div class="detail-shop">Venduto da: ${escapeHtml(product.shop_name)}</div>
        </div>
        <div class="detail-price">&euro; ${Number(product.price).toFixed(2)}</div>
      </div>
      <div class="rating-stamp">${starsHtml(product.rating_avg, product.rating_count)} Valutazione Recensioni</div>
      <div class="detail-desc">${escapeHtml(product.description) || '<em>Nessuna descrizione.</em>'}</div>
      <div class="contact-box"><strong>Riferimenti Diretti Venditore:</strong><br/>${escapeHtml(product.contact || product.seller_contact)}</div>
      
      <button class="btn-primary" id="buyCryptoBtn" style="background:var(--ok); margin-bottom:12px;">⚡ Compra Subito con Criptovalute</button>
      <button class="btn-outline" id="openReviewBtn">Ho acquistato esternamente: Lascia Recensione</button>
      <hr class="divider" />
      <div class="section-title" style="font-size:15px">Recensioni Clienti (${reviews.length})</div>
      <div id="reviewList">${reviews.length ? reviews.map(r => `
        <div class="review-item">
          <div class="meta"><span class="who">${escapeHtml(r.client_name)}</span><span>${new Date(r.created_at).toLocaleDateString('it-IT')}</span></div>
          <div class="stars">${'&#9733;'.repeat(r.rating)}${'&#9734;'.repeat(5 - r.rating)}</div>
          <div style="margin-top:4px;">${escapeHtml(r.comment)}</div>
        </div>
      `).join('') : '<p class="field-hint">Questo articolo non è ancora stato recensito.</p>'}</div>
    `;

    document.getElementById('openReviewBtn').addEventListener('click', () => {
      state.selectedRating = 0;
      document.getElementById('rvCode').value = '';
      document.getElementById('rvName').value = '';
      document.getElementById('rvComment').value = '';
      renderStarPicker();
      openModal('modalReview');
    });

    document.getElementById('buyCryptoBtn').addEventListener('click', async () => {
      try {
        const { wallet } = await api('/api/crypto-wallet');
        document.getElementById('cryptoAddressDisplay').textContent = wallet;
        openModal('modalCryptoPayment');
      } catch (e) {
        toast('Errore recupero wallet crypto.', 'error');
      }
    });

  } catch (err) {
    container.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
  }
}

// -----------------------------------------------------------------------------
// LOGICA FLUSSO DI PAGAMENTO CRIPTO
// -----------------------------------------------------------------------------
document.getElementById('confirmCryptoPaymentBtn').addEventListener('click', async () => {
  closeModal('modalCryptoPayment');
  toast('Verifica Blockchain in corso...', 'ok');
  try {
    const res = await api(`/api/products/${state.currentProductId}/buy-crypto`, { method: 'POST' });
    if (res.success) {
      alert(`PAGAMENTO CONFERMATO!\n\nIl tuo codice sblocco recensione è:\n${res.code}\n\nCopialo subito! Ti servirà nel modulo recensioni.`);
      openProduct(state.currentProductId);
    }
  } catch (e) {
    toast(e.message, 'error');
  }
});

// Selettore stelle recensione
function renderStarPicker() {
  document.querySelectorAll('#rvStars span').forEach((s) => {
    s.classList.toggle('filled', Number(s.dataset.v) <= state.selectedRating);
  });
}
document.querySelectorAll('#rvStars span').forEach((s) => {
  s.addEventListener('click', () => {
    state.selectedRating = Number(s.dataset.v);
    renderStarPicker();
  });
});

document.getElementById('rvSubmit').addEventListener('click', async () => {
  const code = document.getElementById('rvCode').value.trim();
  const comment = document.getElementById('rvComment').value.trim();
  const clientName = document.getElementById('rvName').value.trim();

  if (!code) return toast('Inserisci il codice d\'acquisto.', 'error');
  if (!state.selectedRating) return toast('Seleziona le stelle.', 'error');

  try {
    const tgUser = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
    await api('/api/reviews', {
      method: 'POST',
      body: {
        productId: state.currentProductId,
        code,
        rating: state.selectedRating,
        comment,
        clientName: clientName || undefined,
        clientTgId: tgUser ? String(tgUser.id) : undefined,
      },
    });
    toast('Recensione inviata online!', 'ok');
    closeModal('modalReview');
    if (state.currentProductId) openProduct(state.currentProductId);
  } catch (err) {
    toast(err.message, 'error');
  }
});

// -----------------------------------------------------------------------------
// AUTENTICAZIONE UTENTI (VENDITORE / MASTER ADMIN)
// -----------------------------------------------------------------------------
document.getElementById('tabLogin').addEventListener('click', () => {
  document.getElementById('tabLogin').classList.add('active');
  document.getElementById('tabRegister').classList.remove('active');
  document.getElementById('loginForm').style.display = 'block';
  document.getElementById('registerForm').style.display = 'none';
});
document.getElementById('tabRegister').addEventListener('click', () => {
  document.getElementById('tabRegister').classList.add('active');
  document.getElementById('tabLogin').classList.remove('active');
  document.getElementById('loginForm').style.display = 'none';
  document.getElementById('registerForm').style.display = 'block';
});

document.getElementById('loginSubmit').addEventListener('click', async () => {
  const username = document.getElementById('loginUsername').value.trim();
  const password = document.getElementById('loginPassword').value;

  try {
    const { token, user } = await api('/api/auth/login', { method: 'POST', body: { username, password } });
    state.token = token;
    state.role = user.role;
    localStorage.setItem('seller_token', token);
    localStorage.setItem('user_role', user.role);
    
    toast(`Benvenuto, ${user.shop_name}!`, 'ok');
    routeAreaPrivata();
  } catch (err) {
    toast(err.message, 'error');
  }
});

document.getElementById('registerSubmit').addEventListener('click', async () => {
  const shopName = document.getElementById('regShopName').value.trim();
  const username = document.getElementById('regUsername').value.trim();
  const password = document.getElementById('regPassword').value;
  const contact = document.getElementById('regContact').value.trim();

  if (!shopName || !username || !password || !contact) return toast('Compila ogni campo.', 'error');

  try {
    const tgUser = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
    const res = await api('/api/auth/register', {
      method: 'POST',
      body: { shopName, username, password, contact, telegramId: tgUser ? String(tgUser.id) : undefined }
    });
    alert(res.message);
    document.getElementById('tabLogin').click();
  } catch (err) {
    toast(err.message, 'error');
  }
});

function logoutCompleto() {
  state.token = null;
  state.role = null;
  localStorage.removeItem('seller_token');
  localStorage.removeItem('user_role');
  showView('view-seller-auth');
}
document.getElementById('logoutBtn').addEventListener('click', logoutCompleto);
document.getElementById('adminLogoutBtn').addEventListener('click', logoutCompleto);

// -----------------------------------------------------------------------------
// INTERFACCIA DEL VENDITORE APPROVATO
// -----------------------------------------------------------------------------
async function loadDashboard() {
  try {
    const { seller } = await api('/api/sellers/me', { auth: true });
    document.getElementById('dashShopName').textContent = seller.shop_name;
  } catch (err) {
    logoutCompleto();
    return;
  }
  loadDashProducts();
  loadDashCodes();
}

async function loadDashProducts() {
  const container = document.getElementById('dashProductList');
  container.innerHTML = '<div class="spinner">Caricamento articoli...</div>';
  try {
    const { products } = await api('/api/sellers/me/products', { auth: true });
    document.getElementById('statProducts').textContent = products.length;
    
    if(!products.length) {
      container.innerHTML = '<p class="field-hint">La tua bottega è vuota.</p>';
    } else {
      container.innerHTML = products.map(p => `
        <div class="product-row">
          <div class="thumb" ${p.photo_url ? `style="background-image:url('${p.photo_url}')"` : ''}></div>
          <div class="info">
            <div class="name">${escapeHtml(p.name)}</div>
            <div class="sub">&euro; ${Number(p.price).toFixed(2)} &middot; ${starsHtml(p.rating_avg, p.rating_count)}</div>
          </div>
          <div class="actions"><button class="btn-outline btn-small" data-del="${p.id}" style="color:var(--danger); border-color:var(--danger)">Rimuovi</button></div>
        </div>
      `).join('');
      
      container.querySelectorAll('[data-del]').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (confirm('Eliminare questo articolo?')) {
            await api(`/api/products/${btn.dataset.del}`, { method: 'DELETE', auth: true });
            loadDashProducts();
          }
        });
      });
    }

    const select = document.getElementById('gcProduct');
    select.innerHTML = '<option value="">Qualsiasi Prodotto</option>' + products.map(p => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');
  } catch (e) { container.innerHTML = '<p class="field-hint">Errore caricamento dati.</p>'; }
}

async function loadDashCodes() {
  const container = document.getElementById('dashCodeList');
  try {
    const { codes } = await api('/api/sellers/me/codes', { auth: true });
    document.getElementById('statCodesUnused').textContent = codes.filter(c => !c.is_used).length;
    container.innerHTML = codes.map(c => `
      <div class="code-pill ${c.is_used ? 'used' : ''}">
        <div>
          <div class="code-val">${c.code}</div>
          <div class="field-hint">${c.product_name ? escapeHtml(c.product_name) : 'Qualsiasi Articolo'}</div>
        </div>
        <span class="badge ${c.is_used ? 'used-badge' : 'unused'}">${c.is_used ? 'Usato' : 'Attivo'}</span>
      </div>
    `).join('');
  } catch(e){}
}

document.getElementById('openNewProduct').addEventListener('click', () => {
  document.getElementById('npName').value = '';
  document.getElementById('npDescription').value = '';
  document.getElementById('npPrice').value = '';
  document.getElementById('npPhoto').value = '';
  openModal('modalNewProduct');
});

document.getElementById('npSubmit').addEventListener('click', async () => {
  const name = document.getElementById('npName').value.trim();
  const description = document.getElementById('npDescription').value.trim();
  const price = document.getElementById('npPrice').value;
  const contact = document.getElementById('npContact').value.trim();
  const file = document.getElementById('npPhoto').files[0];

  if(!name || !price || !contact) return toast('Compila i campi obbligatori.', 'error');
  const fd = new FormData();
  fd.append('name', name);
  fd.append('description', description);
  fd.append('price', price);
  fd.append('contact', contact);
  if(file) fd.append('photo', file);

  try {
    await api('/api/products', { method: 'POST', auth: true, isForm: true, body: fd });
    closeModal('modalNewProduct');
    toast('Prodotto inserito online!', 'ok');
    loadDashProducts();
  } catch(e){ toast(e.message, 'error'); }
});

document.getElementById('openGenCode').addEventListener('click', () => {
  document.getElementById('gcResult').innerHTML = '';
  openModal('modalGenCode');
});
document.getElementById('gcSubmit').addEventListener('click', async () => {
  const pId = document.getElementById('gcProduct').value;
  try {
    const { code } = await api('/api/sellers/me/codes', { method: 'POST', auth: true, body: { productId: pId || undefined } });
    document.getElementById('gcResult').innerHTML = `<div class="code-pill"><div class="code-val">${code.code}</div></div>`;
    loadDashCodes();
  } catch(e){ toast(e.message, 'error'); }
});

// -----------------------------------------------------------------------------
// INTERFACCIA AMMINISTRATORE SUPREMO
// -----------------------------------------------------------------------------
async function loadAdminDashboard() {
  try {
    const { wallet } = await api('/api/crypto-wallet');
    document.getElementById('adminWalletInput').value = wallet;

    // Carica venditori
    const { sellers } = await api('/api/admin/sellers', { auth: true });
    const sContainer = document.getElementById('adminSellersList');
    sContainer.innerHTML = sellers.map(s => `
      <div class="product-row" style="flex-wrap: wrap; gap:4px;">
        <div class="info" style="min-width:200px;">
          <strong>${escapeHtml(s.shop_name)}</strong> (@${escapeHtml(s.username)})<br/>
          <span class="field-hint">Contatto: ${escapeHtml(s.contact)} | Registrato: ${new Date(s.created_at).toLocaleDateString()}</span>
        </div>
        <div class="actions">
          ${s.is_approved === 0 ? `
            <button class="btn-primary btn-small" data-approve="${s.id}" style="background:var(--ok)">Approva</button>
            <button class="btn-outline btn-small" data-reject="${s.id}" style="color:var(--danger); border-color:var(--danger)">Rifiuta</button>
          ` : s.is_approved === 1 ? '<span class="badge unused">Approvato</span>' : '<span class="badge used-badge">Rifiutato</span>'}
        </div>
      </div>
    `).join('');

    sContainer.querySelectorAll('[data-approve]').forEach(b => {
      b.addEventListener('click', () => setSellerStatus(b.dataset.approve, 1));
    });
    sContainer.querySelectorAll('[data-reject]').forEach(b => {
      b.addEventListener('click', () => setSellerStatus(b.dataset.reject, -1));
    });

    // Carica recensioni
    const { reviews } = await api('/api/admin/reviews', { auth: true });
    const rContainer = document.getElementById('adminReviewsList');
    rContainer.innerHTML = reviews.map(r => `
      <div class="review-item">
        <div class="meta">
          <strong>${escapeHtml(r.client_name)}</strong> su <em>${escapeHtml(r.product_name)} (${escapeHtml(r.shop_name)})</em>
          <button class="btn-link" data-delrev="${r.id}" style="color:var(--danger); font-size:12px;">Elimina</button>
        </div>
        <div class="stars">${'&#9733;'.repeat(r.rating)}</div>
        <p style="margin:4px 0 0; font-size:13px;">${escapeHtml(r.comment)}</p>
      </div>
    `).join('');

    rContainer.querySelectorAll('[data-delrev]').forEach(b => {
      b.addEventListener('click', async () => {
        if(confirm('Rimuovere definitivamente questa recensione?')) {
          await api(`/api/admin/reviews/${b.dataset.delrev}`, { method: 'DELETE', auth: true });
          loadAdminDashboard();
        }
      });
    });

  } catch(e) { toast('Errore caricamento pannello di controllo.', 'error'); }
}

async function setSellerStatus(id, status) {
  try {
    await api(`/api/admin/sellers/${id}/approve`, { method: 'POST', auth: true, body: { status } });
    toast('Stato venditore aggiornato correttamente.', 'ok');
    loadAdminDashboard();
  } catch(e){ toast(e.message, 'error'); }
}

document.getElementById('saveWalletBtn').addEventListener('click', async () => {
  const wallet = document.getElementById('adminWalletInput').value.trim();
  try {
    await api('/api/admin/config/wallet', { method: 'POST', auth: true, body: { wallet } });
    toast('Wallet Crypto aggiornato globale!', 'ok');
  } catch(e){ toast(e.message, 'error'); }
});

document.getElementById('searchBtn').addEventListener('click', () => loadHome(document.getElementById('searchInput').value.trim()));
document.getElementById('backToHome').addEventListener('click', () => {
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.remove('active'));
  document.querySelector('.tabbar button[data-tab="home"]').classList.add('active');
  showView('view-home');
  loadHome();
});

// Avvio
loadHome();
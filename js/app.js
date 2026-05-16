// ============================================================
// ヤフオク在庫管理アプリ - メインロジック
// ============================================================

const App = (() => {
  // ============================================================
  // 設定
  // ============================================================

  const DEFAULT_GAS_URL = '';

  let config = {
    gasUrl: localStorage.getItem('gasUrl') || DEFAULT_GAS_URL,
  };

  // ============================================================
  // 状態
  // ============================================================

  let state = {
    currentPage: 'register',
    photoData: null,
    searchQuery: '',
    statusFilter: 'all',
    items: [],
    currentItem: null,
    isLoading: false,
    stats: { total: 0, inStock: 0, sold: 0 },
  };

  // ============================================================
  // DOM 参照
  // ============================================================

  const dom = {};

  function cacheDom() {
    dom.pages = document.querySelectorAll('.page');
    dom.navBtns = document.querySelectorAll('.nav-btn');
    dom.photoArea = document.getElementById('photoArea');
    dom.photoPreview = document.getElementById('photoPreview');
    dom.photoPlaceholder = document.getElementById('photoPlaceholder');
    dom.cameraInput = document.getElementById('cameraInput');
    dom.galleryInput = document.getElementById('galleryInput');
    dom.btnCamera = document.getElementById('btnCamera');
    dom.btnGallery = document.getElementById('btnGallery');
    dom.formName = document.getElementById('formName');
    dom.formType = document.getElementById('formType');
    dom.formLocation = document.getElementById('formLocation');
    dom.formPrice = document.getElementById('formPrice');
    dom.formNotes = document.getElementById('formNotes');
    dom.btnSubmit = document.getElementById('btnSubmit');
    dom.searchInput = document.getElementById('searchInput');
    dom.searchClear = document.getElementById('searchClear');
    dom.filterTabs = document.querySelectorAll('.filter-tab');
    dom.searchResults = document.getElementById('searchResults');
    dom.resultsCount = document.getElementById('resultsCount');
    dom.modalOverlay = document.getElementById('modalOverlay');
    dom.modalContent = document.getElementById('modalContent');
    dom.toastContainer = document.getElementById('toastContainer');
    dom.loadingOverlay = document.getElementById('loadingOverlay');
    dom.navBadge = document.getElementById('navBadge');
    dom.settingsGasUrl = document.getElementById('settingsGasUrl');
    dom.btnSaveSettings = document.getElementById('btnSaveSettings');
    dom.statTotal = document.getElementById('statTotal');
    dom.statInStock = document.getElementById('statInStock');
    dom.statSold = document.getElementById('statSold');
  }

  // ============================================================
  // ナビゲーション
  // ============================================================

  function showPage(page) {
    state.currentPage = page;
    dom.pages.forEach(p => p.classList.toggle('active', p.dataset.page === page));
    dom.navBtns.forEach(b => b.classList.toggle('active', b.dataset.page === page));

    if (page === 'search') {
      loadItems();
    } else if (page === 'register') {
      // 統計更新
      updateStats();
    }
  }

  function updateStats() {
    if (!config.gasUrl) return;
    callApi('search', { action: 'search', q: '' }).then(res => {
      if (!res.items) return;
      const total = res.items.length;
      const inStock = res.items.filter(i => i.status === '在庫あり').length;
      const sold = res.items.filter(i => i.status === '売却済').length;
      state.stats = { total, inStock, sold };
      if (dom.statTotal) dom.statTotal.textContent = total;
      if (dom.statInStock) dom.statInStock.textContent = inStock;
      if (dom.statSold) dom.statSold.textContent = sold;
      if (dom.navBadge) {
        dom.navBadge.textContent = inStock;
        dom.navBadge.style.display = inStock > 0 ? 'flex' : 'none';
      }
    }).catch(() => {});
  }

  // ============================================================
  // 写真
  // ============================================================

  function handlePhotoSelect(file) {
    if (!file || !file.type.startsWith('image/')) return;

    const maxSize = 5 * 1024 * 1024; // 5MB

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        // リサイズ
        const canvas = document.createElement('canvas');
        const MAX = 1200;
        let w = img.width, h = img.height;
        if (w > MAX || h > MAX) {
          if (w > h) { h = Math.round(h * MAX / w); w = MAX; }
          else { w = Math.round(w * MAX / h); h = MAX; }
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        state.photoData = canvas.toDataURL('image/jpeg', 0.82);
        dom.photoPreview.src = state.photoData;
        dom.photoPreview.classList.add('visible');
        dom.photoPlaceholder.style.display = 'none';
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  // ============================================================
  // API コール
  // ============================================================

  async function callApi(method, data) {
    if (!config.gasUrl) {
      throw new Error('GAS URLが設定されていません。設定画面でURLを入力してください。');
    }

    if (method === 'search') {
      const params = new URLSearchParams({
        action: 'search',
        q: data.q || '',
        status: data.status || 'all',
      });
      const res = await fetch(`${config.gasUrl}?${params}`);
      return res.json();
    } else {
      const res = await fetch(config.gasUrl, {
        method: 'POST',
        body: JSON.stringify(data),
      });
      return res.json();
    }
  }

  // ============================================================
  // 在庫登録
  // ============================================================

  async function submitItem() {
    const name = dom.formName.value.trim();
    const type = dom.formType.value.trim();
    const location = dom.formLocation.value.trim();
    const price = dom.formPrice.value.trim();
    const notes = dom.formNotes.value.trim();

    if (!name) {
      showToast('商品名を入力してください', 'error');
      dom.formName.focus();
      return;
    }
    if (!location) {
      showToast('配置場所を入力してください', 'error');
      dom.formLocation.focus();
      return;
    }
    if (!config.gasUrl) {
      showToast('設定画面でGAS URLを入力してください', 'error');
      showPage('settings');
      return;
    }

    setLoading(true, '登録中...');
    try {
      const result = await callApi('post', {
        action: 'addItem',
        photo: state.photoData,
        name,
        type,
        location,
        price,
        notes,
      });

      if (result.success) {
        showToast(`「${name}」を登録しました`, 'success');
        resetForm();
        updateStats();
      } else {
        throw new Error(result.error || '登録に失敗しました');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  function resetForm() {
    state.photoData = null;
    dom.photoPreview.src = '';
    dom.photoPreview.classList.remove('visible');
    dom.photoPlaceholder.style.display = '';
    dom.formName.value = '';
    dom.formType.value = '';
    dom.formLocation.value = '';
    dom.formPrice.value = '';
    dom.formNotes.value = '';
    dom.cameraInput.value = '';
    dom.galleryInput.value = '';
  }

  // ============================================================
  // 検索
  // ============================================================

  let searchTimer = null;

  function onSearchInput() {
    const q = dom.searchInput.value;
    dom.searchClear.classList.toggle('visible', q.length > 0);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.searchQuery = q;
      loadItems();
    }, 300);
  }

  async function loadItems() {
    if (!config.gasUrl) {
      dom.searchResults.innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M10.5 1.5H8.25A2.25 2.25 0 006 3.75v16.5a2.25 2.25 0 002.25 2.25h7.5A2.25 2.25 0 0018 20.25V3.75a2.25 2.25 0 00-2.25-2.25H13.5m-3 0V3h3V1.5m-3 0h3m-3 8.25h3m-3 3.75h3m-6-7.5H6m0 3.75H6" />
          </svg>
          <h3>設定が必要です</h3>
          <p>設定画面でGoogle Apps ScriptのURLを入力してください</p>
        </div>`;
      return;
    }

    setLoading(true, '検索中...');
    try {
      const res = await callApi('search', {
        q: state.searchQuery,
        status: state.statusFilter,
      });

      if (res.error) throw new Error(res.error);

      state.items = res.items || [];
      renderResults();
    } catch (err) {
      showToast(err.message, 'error');
      dom.searchResults.innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.95 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
          </svg>
          <h3>エラーが発生しました</h3>
          <p>${err.message}</p>
        </div>`;
    } finally {
      setLoading(false);
    }
  }

  function renderResults() {
    const items = state.items;

    dom.resultsCount.innerHTML = items.length > 0
      ? `<strong>${items.length}件</strong>の商品が見つかりました`
      : '';

    if (items.length === 0) {
      dom.searchResults.innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 15.803 7.5 7.5 0 0015.803 15.803z" />
          </svg>
          <h3>商品が見つかりません</h3>
          <p>${state.searchQuery ? `「${state.searchQuery}」に一致する商品はありません` : '在庫がまだ登録されていません'}</p>
        </div>`;
      return;
    }

    dom.searchResults.innerHTML = items.map(item => itemCardHTML(item)).join('');

    // カードにクリックイベント
    dom.searchResults.querySelectorAll('.item-card').forEach(card => {
      card.addEventListener('click', () => {
        const id = card.dataset.id;
        const item = items.find(i => i.id === id);
        if (item) openModal(item);
      });
    });
  }

  function itemCardHTML(item) {
    const isSold = item.status === '売却済';
    const imageHtml = item.photoUrl
      ? `<img src="${escapeHtml(item.photoUrl)}" alt="${escapeHtml(item.name)}" loading="lazy">`
      : `<div class="no-image"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" /></svg></div>`;

    return `
      <div class="item-card${isSold ? ' sold' : ''}" data-id="${escapeHtml(item.id)}">
        <div class="item-card-image">
          ${imageHtml}
          ${isSold ? '<div class="sold-overlay"><div class="sold-label">SOLD</div></div>' : ''}
        </div>
        <div class="item-card-body">
          <div class="item-card-name">${escapeHtml(item.name)}</div>
          <div class="item-card-meta">
            ${item.type ? `<span class="meta-chip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3z"/><path stroke-linecap="round" stroke-linejoin="round" d="M6 6h.008v.008H6V6z"/></svg>${escapeHtml(item.type)}</span>` : ''}
            ${item.location ? `<span class="meta-chip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z"/></svg>${escapeHtml(item.location)}</span>` : ''}
          </div>
          ${item.price ? `<div class="item-card-price">¥${Number(item.price).toLocaleString()}</div>` : ''}
          <div class="item-card-date">${item.createdAt ? item.createdAt.substring(0, 10) : ''}</div>
        </div>
      </div>`;
  }

  // ============================================================
  // 商品詳細モーダル
  // ============================================================

  function openModal(item) {
    state.currentItem = item;
    const isSold = item.status === '売却済';

    dom.modalContent.innerHTML = `
      <div class="modal-drag-handle"></div>
      ${item.photoUrl
        ? `<img class="modal-image" src="${escapeHtml(item.photoUrl)}" alt="${escapeHtml(item.name)}">`
        : `<div class="modal-image-placeholder"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" /></svg></div>`}
      <div class="modal-body">
        <div class="modal-status-row">
          <span class="status-badge ${isSold ? 'sold' : 'in-stock'}">
            ${isSold ? '売却済' : '在庫あり'}
          </span>
          <span class="modal-date">${item.createdAt || ''}</span>
        </div>
        <div class="modal-name">${escapeHtml(item.name)}</div>
        <div class="modal-info-grid">
          <div class="info-block">
            <div class="info-block-label">種類</div>
            <div class="info-block-value">${escapeHtml(item.type || '-')}</div>
          </div>
          <div class="info-block">
            <div class="info-block-label">配置場所</div>
            <div class="info-block-value">${escapeHtml(item.location || '-')}</div>
          </div>
          ${item.price ? `
          <div class="info-block" style="grid-column: 1/-1;">
            <div class="info-block-label">参考価格</div>
            <div class="info-block-value price">¥${Number(item.price).toLocaleString()}</div>
          </div>` : ''}
        </div>
        ${item.notes ? `
        <div class="modal-notes">
          <div class="modal-notes-label">備考</div>
          <div class="modal-notes-text">${escapeHtml(item.notes)}</div>
        </div>` : ''}
        <div class="modal-actions">
          ${!isSold ? `
          <button class="btn-sold" id="btnMarkSold">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="18" height="18">
              <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            売却済みにする
          </button>` : `
          <button class="btn-sold" disabled>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="18" height="18">
              <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            売却済み
          </button>`}
          <button class="btn-outline" id="btnDelete">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
              <path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
            </svg>
            削除する
          </button>
        </div>
      </div>`;

    dom.modalOverlay.classList.add('open');
    document.body.style.overflow = 'hidden';

    // ボタンイベント
    const btnSold = document.getElementById('btnMarkSold');
    if (btnSold) {
      btnSold.addEventListener('click', () => markSold(item.id, item.name));
    }
    const btnDelete = document.getElementById('btnDelete');
    if (btnDelete) {
      btnDelete.addEventListener('click', () => deleteItem(item.id, item.name));
    }
  }

  function closeModal() {
    dom.modalOverlay.classList.remove('open');
    document.body.style.overflow = '';
    state.currentItem = null;
  }

  // ============================================================
  // 売却済み / 削除
  // ============================================================

  async function markSold(id, name) {
    if (!confirm(`「${name}」を売却済みにしますか？`)) return;

    setLoading(true, '更新中...');
    try {
      const res = await callApi('post', { action: 'markSold', id });
      if (res.success) {
        showToast(`「${name}」を売却済みにしました`, 'success');
        closeModal();
        loadItems();
        updateStats();
      } else {
        throw new Error(res.error || '更新に失敗しました');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function deleteItem(id, name) {
    if (!confirm(`「${name}」を削除しますか？\nこの操作は元に戻せません。`)) return;

    setLoading(true, '削除中...');
    try {
      const res = await callApi('post', { action: 'deleteItem', id });
      if (res.success) {
        showToast(`「${name}」を削除しました`, 'success');
        closeModal();
        loadItems();
        updateStats();
      } else {
        throw new Error(res.error || '削除に失敗しました');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  // ============================================================
  // UI ユーティリティ
  // ============================================================

  function showToast(message, type = 'info') {
    const iconSvg = {
      success: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`,
      error: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"/></svg>`,
      info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z"/></svg>`,
    };

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `${iconSvg[type] || iconSvg.info}${escapeHtml(message)}`;
    dom.toastContainer.appendChild(toast);
    setTimeout(() => toast.remove(), 3200);
  }

  function setLoading(visible, text = '') {
    state.isLoading = visible;
    dom.loadingOverlay.classList.toggle('visible', visible);
    if (text) {
      dom.loadingOverlay.querySelector('.loading-text').textContent = text;
    }
  }

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // ============================================================
  // 設定
  // ============================================================

  function saveSettings() {
    const url = dom.settingsGasUrl.value.trim();
    if (!url) {
      showToast('URLを入力してください', 'error');
      return;
    }
    config.gasUrl = url;
    localStorage.setItem('gasUrl', url);
    showToast('設定を保存しました', 'success');
    updateStats();
  }

  // ============================================================
  // イベント設定
  // ============================================================

  function bindEvents() {
    // ナビゲーション
    dom.navBtns.forEach(btn => {
      btn.addEventListener('click', () => showPage(btn.dataset.page));
    });

    // 写真エリア
    dom.photoArea.addEventListener('click', () => dom.cameraInput.click());
    dom.btnCamera.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.cameraInput.click();
    });
    dom.btnGallery.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.galleryInput.click();
    });

    dom.cameraInput.addEventListener('change', (e) => {
      if (e.target.files[0]) handlePhotoSelect(e.target.files[0]);
    });
    dom.galleryInput.addEventListener('change', (e) => {
      if (e.target.files[0]) handlePhotoSelect(e.target.files[0]);
    });

    // フォーム送信
    dom.btnSubmit.addEventListener('click', submitItem);

    // Enter キーでの送信（テキストエリア以外）
    [dom.formName, dom.formType, dom.formLocation, dom.formPrice].forEach(input => {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); submitItem(); }
      });
    });

    // 検索
    dom.searchInput.addEventListener('input', onSearchInput);
    dom.searchClear.addEventListener('click', () => {
      dom.searchInput.value = '';
      dom.searchClear.classList.remove('visible');
      state.searchQuery = '';
      loadItems();
    });

    // フィルタータブ
    dom.filterTabs.forEach(tab => {
      tab.addEventListener('click', () => {
        dom.filterTabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        state.statusFilter = tab.dataset.status;
        loadItems();
      });
    });

    // モーダル閉じる
    dom.modalOverlay.addEventListener('click', (e) => {
      if (e.target === dom.modalOverlay) closeModal();
    });

    // 設定保存
    dom.btnSaveSettings.addEventListener('click', saveSettings);

    // 設定入力フィールドにURLを反映
    dom.settingsGasUrl.value = config.gasUrl || '';
  }

  // ============================================================
  // 初期化
  // ============================================================

  function init() {
    cacheDom();
    bindEvents();
    showPage('register');

    // 設定未完了の場合はトースト表示
    if (!config.gasUrl) {
      setTimeout(() => {
        showToast('設定画面でGAS URLを入力してください', 'info');
      }, 800);
    }
  }

  return { init };
})();

document.addEventListener('DOMContentLoaded', App.init);

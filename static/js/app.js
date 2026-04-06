'use strict';

// ── DOM refs ──────────────────────────────────────────────────────────────
const form            = document.getElementById('research-form');
const industryInput   = document.getElementById('industry');
const regionInput     = document.getElementById('region');
const submitBtn       = document.getElementById('submit-btn');
const inputSection    = document.getElementById('input-section');
const progressSection = document.getElementById('progress-section');
const resultSection   = document.getElementById('result-section');
const progressBar     = document.getElementById('progress-bar');
const progressTitle   = document.getElementById('progress-title');
const progressSubtitle= document.getElementById('progress-subtitle');
const resultContent   = document.getElementById('result-content');
const resultTitle     = document.getElementById('result-title');
const resultMeta      = document.getElementById('result-meta');
const downloadBtn     = document.getElementById('download-btn');
const newResearchBtn  = document.getElementById('new-research-btn');
const errorBanner     = document.getElementById('error-banner');
const errorMessage    = document.getElementById('error-message');
const errorClose      = document.getElementById('error-close');
const steps           = document.querySelectorAll('.step');

// ── State ─────────────────────────────────────────────────────────────────
let currentDocId    = null;
let currentIndustry = '';
let currentRegion   = '';
let charCount       = 0;
let startTime       = null;

// Keywords that signal each analysis step has started
const STEP_KEYWORDS = [
  '市場規模',       // step 1  市場環境
  'ターゲット',     // step 2  ターゲット層
  '競合',          // step 3  競合他社
  '認知度',        // step 4  自社評価
  'SWOT',          // step 5  戦略的示唆
];

// ── Example chips ─────────────────────────────────────────────────────────
document.querySelectorAll('.example-chip').forEach(chip => {
  chip.addEventListener('click', () => {
    industryInput.value = chip.dataset.industry;
    regionInput.value   = chip.dataset.region;
    industryInput.focus();
  });
});

// ── Error banner ──────────────────────────────────────────────────────────
errorClose.addEventListener('click', () => errorBanner.classList.add('hidden'));

function showError(msg) {
  errorMessage.textContent = msg;
  errorBanner.classList.remove('hidden');
  errorBanner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ── Simple markdown → HTML renderer ──────────────────────────────────────
function markdownToHtml(md) {
  const lines  = md.split('\n');
  const out    = [];
  let inUl     = false;
  let inOl     = false;

  const closeList = () => {
    if (inUl) { out.push('</ul>'); inUl = false; }
    if (inOl) { out.push('</ol>'); inOl = false; }
  };

  const inlineFormat = (text) =>
    text
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g,     '<em>$1</em>');

  for (const raw of lines) {
    const line = raw;

    if (/^## /.test(line)) {
      closeList();
      out.push(`<h1>${inlineFormat(line.slice(3).trim())}</h1>`);
    } else if (/^### /.test(line)) {
      closeList();
      out.push(`<h2>${inlineFormat(line.slice(4).trim())}</h2>`);
    } else if (/^#### /.test(line)) {
      closeList();
      out.push(`<h3>${inlineFormat(line.slice(5).trim())}</h3>`);
    } else if (/^# /.test(line)) {
      closeList();
      out.push(`<h1>${inlineFormat(line.slice(2).trim())}</h1>`);
    } else if (/^\d+\.\s/.test(line)) {
      if (!inOl) { if (inUl) { out.push('</ul>'); inUl = false; } out.push('<ol>'); inOl = true; }
      out.push(`<li>${inlineFormat(line.replace(/^\d+\.\s+/, ''))}</li>`);
    } else if (/^[-*]\s/.test(line)) {
      if (!inUl) { if (inOl) { out.push('</ol>'); inOl = false; } out.push('<ul>'); inUl = true; }
      out.push(`<li>${inlineFormat(line.slice(2).trim())}</li>`);
    } else if (line.trim() === '') {
      closeList();
    } else {
      closeList();
      out.push(`<p>${inlineFormat(line.trim())}</p>`);
    }
  }
  closeList();
  return out.join('\n');
}

// ── Progress helpers ──────────────────────────────────────────────────────
function setStep(n) {
  steps.forEach((el, idx) => {
    el.classList.remove('step-active', 'step-done');
    if (idx < n - 1)      el.classList.add('step-done');
    else if (idx === n - 1) el.classList.add('step-active');
  });
  const pct = Math.min(5 + (n - 1) * 20, 95);
  progressBar.style.width = pct + '%';
}

function detectStep(text) {
  STEP_KEYWORDS.forEach((kw, idx) => {
    if (text.includes(kw)) setStep(idx + 1);
  });
}

// ── SSE streaming ─────────────────────────────────────────────────────────
async function startResearch(industry, region) {
  currentIndustry = industry;
  currentRegion   = region;
  currentDocId    = null;
  charCount       = 0;
  startTime       = Date.now();

  // UI: show progress
  inputSection.classList.add('hidden');
  errorBanner.classList.add('hidden');
  progressSection.classList.remove('hidden');
  resultSection.classList.add('hidden');
  downloadBtn.classList.add('hidden');
  resultContent.innerHTML = '';
  progressBar.style.width = '5%';
  setStep(1);
  progressTitle.textContent    = `「${industry}」(${region}) の市場調査を実行中...`;
  progressSubtitle.textContent = 'Claude が分析しています。通常1〜2分かかります。';

  let rawBuffer  = '';
  let htmlBuffer = '';

  const res = await fetch('/research', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ industry, region }),
  });

  if (!res.ok) {
    const { error } = await res.json().catch(() => ({ error: 'サーバーエラーが発生しました' }));
    showError(error || 'サーバーエラーが発生しました');
    resetToInput();
    return;
  }

  const reader  = res.body.getReader();
  const decoder = new TextDecoder();
  let   sseBuffer = '';

  // Reveal result section once streaming starts
  let streamingStarted = false;

  const parseSse = (chunk) => {
    sseBuffer += chunk;
    const events = sseBuffer.split('\n\n');
    sseBuffer   = events.pop(); // keep partial event

    for (const ev of events) {
      if (!ev.startsWith('data:')) continue;
      const jsonStr = ev.replace(/^data:\s*/, '').trim();
      if (!jsonStr) continue;

      let msg;
      try { msg = JSON.parse(jsonStr); } catch { continue; }

      if (msg.type === 'text') {
        if (!streamingStarted) {
          streamingStarted = true;
          progressSection.classList.add('hidden');
          resultSection.classList.remove('hidden');
          resultTitle.textContent = `「${industry}」(${region}) の市場調査レポート`;
          resultMeta.textContent  = '生成中... ';
        }

        rawBuffer += msg.content;
        charCount += msg.content.length;
        detectStep(rawBuffer);

        // Re-render HTML from accumulated markdown
        htmlBuffer = markdownToHtml(rawBuffer);
        resultContent.innerHTML = htmlBuffer + '<span class="cursor"></span>';

        // Auto-scroll to bottom
        const wrap = resultContent.parentElement;
        if (wrap.scrollHeight - wrap.scrollTop < wrap.clientHeight + 200) {
          wrap.scrollTop = wrap.scrollHeight;
        }

      } else if (msg.type === 'done') {
        currentDocId = msg.doc_id;
        finishResearch();

      } else if (msg.type === 'error') {
        showError(msg.message || '調査中にエラーが発生しました');
        resetToInput();
      }
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      parseSse(decoder.decode(value, { stream: true }));
    }
  } catch (err) {
    showError('通信エラーが発生しました。再度お試しください。');
    resetToInput();
  }
}

function finishResearch() {
  // Remove cursor
  const cursor = resultContent.querySelector('.cursor');
  if (cursor) cursor.remove();

  const elapsed = Math.round((Date.now() - startTime) / 1000);
  resultMeta.textContent = `生成完了 · ${charCount.toLocaleString()} 文字 · ${elapsed}秒`;

  // Mark all steps done
  steps.forEach(el => {
    el.classList.remove('step-active');
    el.classList.add('step-done');
  });
  progressBar.style.width = '100%';

  // Show download button
  if (currentDocId) {
    downloadBtn.classList.remove('hidden');
    downloadBtn.onclick = () => {
      window.location.href = `/download/${currentDocId}`;
    };
  }
}

function resetToInput() {
  progressSection.classList.add('hidden');
  resultSection.classList.add('hidden');
  inputSection.classList.remove('hidden');
  submitBtn.disabled = false;
  submitBtn.innerHTML = '<span class="btn-icon">🔍</span> 市場調査を開始する';
}

// ── Form submit ────────────────────────────────────────────────────────────
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const industry = industryInput.value.trim();
  const region   = regionInput.value.trim();

  if (!industry || !region) {
    showError('業種と地域を両方入力してください。');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span class="btn-icon">⏳</span> 調査中...';
  errorBanner.classList.add('hidden');

  startResearch(industry, region);
});

// ── New research ───────────────────────────────────────────────────────────
newResearchBtn.addEventListener('click', () => {
  resetToInput();
  submitBtn.disabled = false;
  submitBtn.innerHTML = '<span class="btn-icon">🔍</span> 市場調査を開始する';
  progressBar.style.width = '0%';
  steps.forEach(el => el.classList.remove('step-active', 'step-done'));
});

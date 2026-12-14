/* ===========================
   Header scroll effect
   （ヒーロー上では透明、スクロールでインク面＋細線）
=========================== */
const navbar = document.getElementById('navbar');
window.addEventListener('scroll', () => {
  if (window.scrollY > 50) {
    navbar.classList.add('scrolled');
  } else {
    navbar.classList.remove('scrolled');
  }
});

/* ===========================
   Hamburger menu
=========================== */
const hamburger = document.getElementById('hamburger');
const navMenu = document.getElementById('navMenu');

hamburger.addEventListener('click', () => {
  const opened = navMenu.classList.toggle('open');
  hamburger.setAttribute('aria-expanded', String(opened));
  const spans = hamburger.querySelectorAll('span');
  if (opened) {
    spans[0].style.transform = 'rotate(45deg) translate(5px, 5px)';
    spans[1].style.opacity = '0';
    spans[2].style.transform = 'rotate(-45deg) translate(5px, -5px)';
  } else {
    spans[0].style.transform = '';
    spans[1].style.opacity = '';
    spans[2].style.transform = '';
  }
});

// Close menu on nav link click
navMenu.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', () => {
    navMenu.classList.remove('open');
    hamburger.setAttribute('aria-expanded', 'false');
    hamburger.querySelectorAll('span').forEach(s => {
      s.style.transform = '';
      s.style.opacity = '';
    });
  });
});

/* ===========================
   Scroll reveal animation
   （控えめなフェード＋上昇。グリッド内は80ms刻みのスタッガー）
=========================== */
const revealElements = document.querySelectorAll(
  '.section, .belief-item, .timeline-item, .cert-list li, .contact-grid li, .about-photo-wrap, .hero-photo'
);

revealElements.forEach(el => el.classList.add('reveal'));

const revealObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      // Stagger effect for list/grid items
      const delay = entry.target.closest('.beliefs-list, .timeline, .cert-list, .contact-grid')
        ? Array.from(entry.target.parentElement.children).indexOf(entry.target) * 80
        : 0;
      setTimeout(() => {
        entry.target.classList.add('visible');
      }, delay);
      revealObserver.unobserve(entry.target);
    }
  });
}, {
  threshold: 0.1,
  rootMargin: '0px 0px -40px 0px'
});

revealElements.forEach(el => revealObserver.observe(el));

/* ===========================
   Active nav highlight on scroll
=========================== */
const sections = document.querySelectorAll('section[id]');
const navLinks = document.querySelectorAll('.site-nav a[href^="#"]');

const sectionObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      const id = entry.target.getAttribute('id');
      navLinks.forEach(link => {
        link.classList.toggle('active', link.getAttribute('href') === `#${id}`);
      });
    }
  });
}, { threshold: 0.4 });

sections.forEach(s => sectionObserver.observe(s));

/* ===========================
   Activity report feed
   （note RSS → alloriginsプロキシ経由。取得失敗・0件時は必ずfallbackを表示し、
     「読み込み中...」が永久表示にならないようにする）
=========================== */
// 記事タイトルを属性値に入れるための実体参照化（タイトルに " や & が入っても壊れないように）
function escAttr(s) {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

// 読み込みの成否をスクリーンリーダーに通知する（#reportFeedStatus は画面に出ない）
function setFeedStatus(msg) {
  const el = document.getElementById('reportFeedStatus');
  if (el) el.textContent = msg;
}

// RSS取得失敗・0件時のフォールバック表示（.note-fallback は css/style.css に定義済み）
function showFallback(feed, user) {
  setFeedStatus('活動報告の記事を読み込めませんでした。noteへのリンクを表示しています。');
  feed.innerHTML = `
    <div class="note-fallback">
      <p>記事を読み込めませんでした。noteで最新の活動報告をご覧ください。</p>
      <a href="https://note.com/${user}" target="_blank" rel="noopener" class="btn btn-line">
        <i class="fas fa-book-open"></i> noteで活動報告を読む
      </a>
    </div>`;
}

async function fetchActivityFeed() {
  const feed = document.getElementById('reportFeed');
  if (!feed) return;

  const NOTE_USER = 'yusukesakai_log';
  const RSS_URL = `https://note.com/${NOTE_USER}/rss`;
  // note.com の RSS は CORS を許していないので、ブラウザからは中継を通して読む。
  // 1番手は自前の Cloudflare Worker。無料の allorigins は応答なしが多い（11/26 6回中5回）ので2番手に下げた。
  const WORKER_URL = 'https://sakai-site-mcp.sakai-site-mcp.workers.dev/note-rss';
  const PROXY_URL = `https://api.allorigins.win/raw?url=${encodeURIComponent(RSS_URL)}`;
  const TIMEOUT_MS = 8000;

  // 8秒で打ち切り、res.ok でない応答も失敗として投げる
  async function fetchText(url) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  }

  try {
    let text;
    try {
      text = await fetchText(WORKER_URL);
    } catch (err) {
      console.warn('activity feed: worker failed, trying allorigins:', err);
      text = await fetchText(PROXY_URL);
    }
    const xml = new DOMParser().parseFromString(text, 'text/xml');
    const items = Array.from(xml.querySelectorAll('item')).slice(0, 6);

    if (items.length === 0) {
      showFallback(feed, NOTE_USER);
      return;
    }

    feed.innerHTML = items.map(item => {
      const title = item.querySelector('title')?.textContent || '';
      const link  = item.querySelector('link')?.textContent || '#';
      const pub   = item.querySelector('pubDate')?.textContent || '';
      const date  = pub ? new Date(pub).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
      // 記事本文の抜粋（HTMLタグを除去し先頭80字）。タイトルだけより記事の中身が伝わる
      const descRaw = item.querySelector('description')?.textContent || '';
      const descText = descRaw.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
      const excerpt = descText.length > 80 ? descText.slice(0, 80) + '…' : descText;
      return `
        <div class="note-card">
          <div class="note-card-date">${date}</div>
          <div class="note-card-title">${title}</div>
          ${excerpt ? `<div class="note-card-excerpt">${excerpt}</div>` : ''}
          <a href="${link}" target="_blank" rel="noopener" class="note-card-link" aria-label="${escAttr(title)} を読む">続きを読む <i class="fas fa-arrow-right" aria-hidden="true"></i></a>
        </div>`;
    }).join('');
    setFeedStatus(`活動報告の記事を${items.length}件読み込みました。`);

  } catch (err) {
    console.error('activity feed fetch error:', err);
    showFallback(feed, NOTE_USER);
  } finally {
    // 記事一覧・フォールバックのどちらに差し替わっても「読み込み中」を解除する。
    // 解除しないとスクリーンリーダーは読み込み中のまま次へ進んでしまう。
    feed.setAttribute('aria-busy', 'false');
  }
}

document.addEventListener('DOMContentLoaded', fetchActivityFeed);

/* ===========================
   Smooth offset for fixed header
=========================== */
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
  anchor.addEventListener('click', function (e) {
    const target = document.querySelector(this.getAttribute('href'));
    if (target) {
      e.preventDefault();
      const offset = 64; // header height（css --head-h と揃える）
      const top = target.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top, behavior: 'smooth' });
      // キーボード利用者のフォーカスを移動先へ送る（F-07）
      // 元々 tabindex を持つ要素は上書きしない
      if (!target.hasAttribute('tabindex')) {
        target.setAttribute('tabindex', '-1');
      }
      target.focus({ preventScroll: true });
    }
  });
});

/* ===========================
   Gallery strip
   （写真の帯を右から左へ流す。スマホで指でも送れるよう、CSSアニメーションではなく
     scrollLeft を進める。写真が0枚なら何もしない）
=========================== */
(function () {
  const strip = document.getElementById('galleryStrip');
  const toggle = document.getElementById('galleryToggle');
  if (!strip || !toggle) return;
  const track = strip.querySelector('.gallery-track');
  const originals = Array.from(track.children);
  if (originals.length === 0) return;

  const SPEED = 40;          // px/秒
  const MAX_STEP_MS = 50;    // 1コマで進める時間の上限（タブが裏から戻ったときに飛ばない）
  const RESUME_MS = 2000;    // 触り終わってから流れ直すまで

  let setWidth = 0;          // 写真1組の幅（間隔を含む）
  let pos = 0;               // scrollLeft は端末で丸められるので、小数の位置は自分で持つ
  let last = 0;
  let frame = 0;
  let resync = true;         // 次に流すとき、今の scrollLeft から始める
  let hovering = false;
  let touching = false;
  let holdUntil = 0;
  let visible = false;
  let stopped = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 継ぎ目なく回すための複製。読み上げには元の1組だけを渡す
  function addCopy() {
    originals.forEach(li => {
      const copy = li.cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      copy.querySelectorAll('img').forEach(img => { img.alt = ''; });
      track.appendChild(copy);
    });
  }

  function measure() {
    const n = originals.length;
    if (track.children.length === n) addCopy();
    const w = track.children[n].offsetLeft - track.children[0].offsetLeft;
    if (w <= 0) return;
    // 1組ぶん進んだ所でも帯の右端まで写真があるように足す
    while (track.children.length / n < 1 + Math.ceil(strip.clientWidth / w)) addCopy();
    if (w !== setWidth) {
      if (setWidth > 0) {
        strip.scrollLeft = strip.scrollLeft / setWidth * w;  // 見ていた写真の位置を保つ
        resync = true;
      }
      setWidth = w;
    }
  }

  function hold() { holdUntil = performance.now() + RESUME_MS; }

  function step(now) {
    frame = requestAnimationFrame(step);
    const dt = Math.min(Math.max(now - last, 0), MAX_STEP_MS);
    last = now;
    if (setWidth <= 0 || hovering || touching || now < holdUntil || strip.matches(':focus-visible')) {
      resync = true;
      return;
    }
    if (resync) {
      pos = strip.scrollLeft;
      resync = false;
    }
    pos = (pos + SPEED * dt / 1000) % setWidth;
    strip.scrollLeft = pos;
  }

  // 画面の外・停止ボタンのときは requestAnimationFrame 自体を止める
  function update() {
    const run = visible && !stopped;
    if (run && !frame) {
      last = performance.now();
      resync = true;
      frame = requestAnimationFrame(step);
    } else if (!run && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    toggle.textContent = stopped ? '写真を流す' : '写真の流れを止める';
  }

  // タッチ端末は指を離した後も mouseenter が残るので、マウスのときだけ見る
  strip.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hovering = true; });
  strip.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hovering = false; });
  // 指で送り始めると pointercancel が来るので、指は touch イベントで見る
  strip.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') touching = true; });
  ['pointerup', 'pointercancel'].forEach(type => window.addEventListener(type, e => {
    if (touching && e.pointerType !== 'touch') { touching = false; hold(); }
  }));
  strip.addEventListener('touchstart', () => { touching = true; }, { passive: true });
  ['touchend', 'touchcancel'].forEach(type => window.addEventListener(type, e => {
    if (touching && e.touches.length === 0) { touching = false; hold(); }
  }));
  strip.addEventListener('wheel', hold, { passive: true });
  // 指を離した後の惰性のスクロールが続くあいだは、待ち時間を延ばす
  strip.addEventListener('scroll', () => {
    if (performance.now() < holdUntil) hold();
  }, { passive: true });

  toggle.addEventListener('click', () => {
    stopped = !stopped;
    update();
  });

  new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    update();
  }).observe(strip);

  window.addEventListener('resize', measure);
  measure();
  update();
  toggle.hidden = false;
})();

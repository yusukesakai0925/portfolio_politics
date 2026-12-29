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
   Gallery
   （横に並べた枠の写真を、INTERVAL_MS ごとに1枚ずつふわっと次の写真へ入れ替える。
     並び順は index.html の一覧の順。写真が0枚なら何もしない）
=========================== */
(function () {
  const strip = document.getElementById('galleryStrip');
  const slots = document.getElementById('gallerySlots');
  const more = document.getElementById('galleryMore');
  const list = document.getElementById('photoList');
  const grid = document.getElementById('photoListGrid');
  const view = document.getElementById('photoView');
  if (!strip || !slots || !more || !list || !grid || !view) return;
  const links = Array.from(strip.querySelectorAll('.gallery-track a'));
  if (links.length < 4) return;  // 枠の数より多くなければ一覧のまま見せる

  const INTERVAL_MS = 3000;
  const TICK_MS = 250;
  const narrow = window.matchMedia('(max-width: 768px)');

  const frames = [];         // {li, a, index}
  let next = 0;              // 次に出す写真
  let turn = 0;              // 次に入れ替える枠の順番
  let waited = 0;
  let timer = 0;
  let loading = false;
  let hovering = false;
  let visible = false;
  const stopped = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function takeNext() {
    const i = next;
    next = (next + 1) % links.length;
    return i;
  }

  function makeImg(i) {
    const thumb = links[i].querySelector('img');
    const img = new Image();
    img.alt = thumb.alt;
    img.src = thumb.src;
    return img;
  }

  function put(frame, i, img, fade) {
    const old = Array.from(frame.a.children);
    frame.index = i;
    frame.a.href = links[i].href;
    old.forEach(o => { o.alt = ''; });
    if (fade) {
      img.className = 'is-new';
      img.addEventListener('animationend', () => old.forEach(o => o.remove()), { once: true });
    } else {
      old.forEach(o => o.remove());
    }
    frame.a.appendChild(img);
  }

  // 画面の幅に合わせて枠を足し引きする
  function layout() {
    const count = narrow.matches ? 2 : 4;
    while (frames.length > count) frames.pop().li.remove();
    while (frames.length < count) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      li.appendChild(a);
      slots.appendChild(li);
      const frame = { li, a, index: -1 };
      frames.push(frame);
      const i = takeNext();
      put(frame, i, makeImg(i), false);
    }
    turn = 0;
  }

  // PCは 左端 → 右から2番目 → 左から2番目 → 右端、スマホは 左 → 右 の順に入れ替える
  function swap() {
    const order = frames.length === 4 ? [0, 2, 1, 3] : [0, 1];
    const frame = frames[order[turn % order.length]];
    const i = takeNext();
    const img = makeImg(i);
    loading = true;
    // 読み込みが済んでから入れ替える。読めない写真は飛ばす
    img.decode().then(() => {
      if (!paused() && frames.includes(frame)) {
        put(frame, i, img, true);
        turn++;
      } else {
        next = i;
      }
    }, () => {}).then(() => { loading = false; });
  }

  function paused() {
    return stopped || !visible || hovering || document.hidden || view.open || list.open
      || !!slots.querySelector('a:focus-visible');
  }

  function tick() {
    if (loading) return;
    if (paused()) { waited = 0; return; }
    waited += TICK_MS;
    if (waited >= INTERVAL_MS) { waited = 0; swap(); }
  }

  function update() {
    const run = visible && !stopped;
    if (run && !timer) {
      waited = 0;
      timer = setInterval(tick, TICK_MS);
    } else if (!run && timer) {
      clearInterval(timer);
      timer = 0;
    }
  }

  // タッチ端末は指を離した後も enter が残るので、マウスのときだけ見る
  slots.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hovering = true; });
  slots.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hovering = false; });

  // 写真を押したら大きい画像を開く。大きい画像はこのとき初めて読み込む
  const viewImg = document.getElementById('photoViewImg');
  let shown = 0;
  function show(i) {
    shown = (i + links.length) % links.length;
    const mine = shown;
    const thumb = links[mine].querySelector('img');
    viewImg.style.setProperty('--r', thumb.getAttribute('width') / thumb.getAttribute('height'));
    viewImg.alt = thumb.alt;
    viewImg.src = thumb.src;  // 読み込みが済むまでは小さい画像を引き伸ばして見せる
    const large = new Image();
    large.onload = () => { if (view.open && shown === mine) viewImg.src = large.src; };
    large.src = links[mine].href;
  }
  // 拡大か一覧が開いている間は、後ろのページを動かさない
  function lockPage() {
    document.documentElement.classList.toggle('is-photo-open', view.open || list.open);
  }
  function openOnClick(box, indexOf) {
    box.addEventListener('click', e => {
      const a = e.target.closest('a');
      if (!a || e.ctrlKey || e.metaKey || e.shiftKey || !view.showModal) return;
      e.preventDefault();
      view.showModal();
      lockPage();
      show(indexOf(a));
    });
  }
  openOnClick(slots, a => frames.find(f => f.a === a).index);
  openOnClick(grid, a => Array.from(grid.children).indexOf(a.parentElement));

  // 一覧。初めて開いたときに中身を作る
  more.addEventListener('click', () => {
    if (!grid.children.length) links.forEach(a => grid.appendChild(a.parentElement.cloneNode(true)));
    list.showModal();
    list.scrollTop = 0;
    lockPage();
  });
  list.addEventListener('click', e => {
    if (e.target === list || e.target.closest('.photo-list-close')) list.close();
  });
  list.addEventListener('close', lockPage);
  view.querySelector('.photo-view-prev').addEventListener('click', () => show(shown - 1));
  view.querySelector('.photo-view-next').addEventListener('click', () => show(shown + 1));
  // 写真の外か × を押したら閉じる（Esc はブラウザが閉じる）
  view.addEventListener('click', e => {
    if (e.target === view || e.target.closest('.photo-view-close')) view.close();
  });
  view.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') show(shown - 1);
    if (e.key === 'ArrowRight') show(shown + 1);
  });
  view.addEventListener('close', () => {
    lockPage();
    if (slots.contains(document.activeElement)) document.activeElement.blur();  // 残すと切り替えが止まったままになる
    hovering = slots.matches(':hover') && window.matchMedia('(hover: hover)').matches;
  });

  new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    update();
  }).observe(slots);

  narrow.addEventListener('change', layout);
  layout();
  strip.hidden = true;
  slots.hidden = false;
  update();
  more.hidden = !list.showModal;
})();

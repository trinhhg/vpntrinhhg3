/**
 * Guides CMS Module (Categories, Rich Articles, Quill Editor, Live TOC, FAQ & Related)
 */

import DOMPurify from 'dompurify';
import Sortable from 'sortablejs';

export function registerCmsQuillBlots(escFn, QuillCtor) {
  if (!QuillCtor) return;
  const BlockEmbed = QuillCtor.import('blots/block/embed');
  if (!QuillCtor.imports['formats/hr']) {
    class HrBlot extends BlockEmbed {
      static blotName = 'hr';
      static tagName = 'hr';
      static className = 'guide-hr';
    }
    QuillCtor.register(HrBlot);
  }
  if (!QuillCtor.imports['formats/ctaButton']) {
    class CtaButtonBlot extends BlockEmbed {
      static blotName = 'ctaButton';
      static tagName = 'div';
      static className = 'ql-cta-wrap';

      static create(val) {
        const node = super.create();
        node.setAttribute('contenteditable', 'false');
        const v = typeof val === 'object' ? val : (typeof val === 'string' && val.startsWith('{') ? JSON.parse(val) : { text: val });
        const rawUrl = String(v.url || '#').trim();
        const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : '#';
        const text = String(v.text || 'Tải App');
        const icon = String(v.icon || 'fas fa-download');
        const styleClass = String(v.styleClass || 'cta-indigo');
        const align = ['left', 'center', 'right'].includes(v.align) ? v.align : 'left';
        node.setAttribute('data-cta-json', JSON.stringify({ url, text, icon, styleClass, align }));
        node.style.textAlign = align;
        node.className = 'ql-cta-wrap ql-cta-' + align;
        node.innerHTML = `<a href="${escFn(url)}" target="_blank" rel="noopener noreferrer" data-cta="1" class="guide-cta-btn ${escFn(styleClass)}"><i class="${escFn(icon)} mr-1.5"></i><span>${escFn(text)}</span></a>`;
        return node;
      }

      static value(node) {
        const jsonStr = node.getAttribute('data-cta-json');
        if (jsonStr) {
          try { return JSON.parse(jsonStr); } catch {}
        }
        const a = node.querySelector('a');
        let align = 'left';
        if (node.classList.contains('ql-cta-center') || node.style.textAlign === 'center') align = 'center';
        else if (node.classList.contains('ql-cta-right') || node.style.textAlign === 'right') align = 'right';
        return a ? {
          url: a.getAttribute('href') || '#',
          text: a.querySelector('span')?.textContent || a.textContent.trim(),
          styleClass: a.className.replace('guide-cta-btn', '').trim(),
          icon: a.querySelector('i')?.className.replace('mr-1.5', '').trim(),
          align
        } : {};
      }
    }
    QuillCtor.register(CtaButtonBlot);
  }
}

export function createCmsGuidesModule(deps) {
  const {
    $, arr, esc, q, toast, aj, cp, nowMs, fmtBank, buildAdminHistoryState, logEvent,
    getGuides, getPD
  } = deps;

  let quillLibPromise = null;
  const loadQuill = () => {
    if (!quillLibPromise) {
      quillLibPromise = Promise.all([import('quill'), import('quill/dist/quill.snow.css')]).then(([m]) => {
        const Q = m.default || m;
        registerCmsQuillBlots(esc, Q);
        if (typeof window !== 'undefined') window.Quill = Q;
        return Q;
      });
    }
    return quillLibPromise;
  };
  let swalLibPromise = null;
  const loadSwal = () => {
    if (typeof window !== 'undefined' && window.Swal) return Promise.resolve(window.Swal);
    if (!swalLibPromise) {
      swalLibPromise = import('sweetalert2').then((m) => {
        const S = m.default || m;
        if (typeof window !== 'undefined') window.Swal = S;
        return S;
      });
    }
    return swalLibPromise;
  };

  const DEF_TABS = [
    { id: 'android', name: 'Android', ic: 'fab fa-android', col: 'text-green-500' },
    { id: 'windows', name: 'Windows', ic: 'fab fa-windows', col: 'text-blue-500' },
    { id: 'macos', name: 'MacOS', ic: 'fab fa-apple', col: 'text-slate-800' },
    { id: 'ios', name: 'iOS', ic: 'fab fa-app-store-ios', col: 'text-blue-400' }
  ];

  const toSlug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'bai-viet';
  const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '#');

  let curArtsReady = false;
  let curCms = 'android';
  let curArt = null;
  let curArtSlug = '';
  let curArtName = '';
  let curArtAuthor = '';
  let curArtWatermark = '';
  let curArtHtml = '';
  let curArtShowToc = true;
  let curArtShowFaqs = false;
  let curArtShowRelated = false;
  let curArtWmOpacity = 12;
  let curArtFaqs = [];
  let curArtRelated = [];
  let quillInst = null;
  let cmsTabSyncTimer = null;
  let sortableGuideCats = null;

  const CMS_PURIFY_CONFIG = {
    ADD_TAGS: ['iframe', 'video', 'source', 'figure', 'figcaption', 'hr', 'u', 's', 'span', 'i', 'button', 'a'],
    ADD_ATTR: ['allow', 'allowfullscreen', 'frameborder', 'scrolling', 'src', 'target', 'rel', 'class', 'style', 'width', 'height', 'controls', 'autoplay', 'loop', 'muted', 'poster', 'type', 'data-cta', 'data-cta-json']
  };
  const CMS_NEW_TAB_COLORS = ['text-indigo-500', 'text-emerald-500', 'text-amber-500', 'text-rose-500', 'text-sky-500'];

  const guideTabList = () => {
    const g = getGuides();
    return Array.isArray(g._tabs) && g._tabs.length ? g._tabs : DEF_TABS.map((x) => ({ ...x }));
  };

  function cmsEnsureTabs() {
    const guides = getGuides();
    if (!Array.isArray(guides._tabs) || !guides._tabs.length) {
      guides._tabs = DEF_TABS.map((x) => ({ ...x }));
      return;
    }
    guides._tabs.forEach((t) => {
      const def = DEF_TABS.find((d) => d.id === t.id);
      if (def) {
        if (!t.ic) t.ic = def.ic;
        if (!t.col) t.col = def.col;
      } else {
        if (!t.ic) t.ic = 'fas fa-book-open';
        if (!t.col) t.col = 'text-indigo-500';
      }
    });
  }

  function ensureArts() {
    const guides = getGuides();
    guides._articles = guides._articles && typeof guides._articles === 'object' && !Array.isArray(guides._articles) ? guides._articles : {};
    guideTabList().forEach((t) => {
      if (!Array.isArray(guides._articles[t.id]) || !guides._articles[t.id].length) {
        guides._articles[t.id] = [{
          slug: toSlug(t.name),
          name: t.name,
          author: 'Admin',
          updated: 0,
          html: '<h2>1. Hướng dẫn cài đặt</h2><p>Bắt đầu nhập nội dung bài viết...</p>'
        }];
      } else {
        guides._articles[t.id].forEach((a) => {
          if (!a.slug) a.slug = toSlug(a.name || 'bai-viet');
          delete a.id;
          delete a.blocks;
        });
      }
    });
  }

  const artsOf = (tab) => arr((getGuides()._articles || {})[tab]);

  function initGuides() {
    ensureArts();
    curArtsReady = true;
    const tabs = guideTabList();
    if (!tabs.some((t) => t.id === curCms)) curCms = tabs[0].id;
    curArt = null;
    curArtSlug = '';
    curArtWatermark = '';
    renderGuideAll();
  }

  function renderGuideAll() {
    renderGuideCategoriesTree();
    if (curArt) renderCmsEditor();
  }

  const sanitizeCmsHtml = (rawHtml) => (typeof DOMPurify === 'undefined' ? (rawHtml || '') : DOMPurify.sanitize(rawHtml || '', CMS_PURIFY_CONFIG));

  function copyArtDeepLink(tabId, slug) {
    const s = slug || curArtSlug;
    if (!s) return toast('Hãy mở hoặc lưu bài viết trước!', 'warn');
    cp(`${getPD().replace(/\/$/, '')}/portal/guide/${encodeURIComponent(tabId)}/${encodeURIComponent(s)}`);
  }

  function getEditorHtml() {
    if (quillInst && quillInst.root) return typeof DOMPurify !== 'undefined' ? sanitizeCmsHtml(quillInst.root.innerHTML) : quillInst.root.innerHTML;
    const ed = $('cmsWordEditor');
    return ed ? (typeof DOMPurify !== 'undefined' ? sanitizeCmsHtml(ed.innerHTML) : ed.innerHTML) : curArtHtml;
  }

  function commitCms() {
    if (!curArt) return;
    const a = artsOf(curCms).find((x) => (x.slug || toSlug(x.name)) === curArt) || artsOf(curCms).find((x) => x.slug === curArtSlug);
    if (!a) return;
    if ($('cmsArtNameInp')) curArtName = $('cmsArtNameInp').value.trim();
    if ($('cmsArtSlugInp')) curArtSlug = $('cmsArtSlugInp').value.trim();
    if ($('cmsArtAuthorInp')) curArtAuthor = $('cmsArtAuthorInp').value.trim();
    if ($('cmsArtWatermarkInp')) curArtWatermark = $('cmsArtWatermarkInp').value.trim();
    if ($('cmsArtWmOpacityInp')) curArtWmOpacity = Number($('cmsArtWmOpacityInp').value) || 12;
    if ($('chkArtShowToc')) curArtShowToc = $('chkArtShowToc').checked;
    if ($('chkArtShowFaqs')) curArtShowFaqs = $('chkArtShowFaqs').checked;
    if ($('chkArtShowRelated')) curArtShowRelated = $('chkArtShowRelated').checked;

    if ($('artFaqsContainer')) {
      const faqRows = document.querySelectorAll('#artFaqsContainer > div');
      const parsedFaqs = Array.from(faqRows).map((row) => ({
        q: (row.querySelector('input')?.value || '').trim(),
        a: (row.querySelector('textarea')?.value || '').trim()
      })).filter((f) => f.q || f.a);
      if (parsedFaqs.length > 0 || faqRows.length > 0) curArtFaqs = parsedFaqs;
    }
    if ($('artRelatedContainerWrap')) {
      const checkedRelated = document.querySelectorAll('#artRelatedContainerWrap input[type="checkbox"]:checked');
      curArtRelated = Array.from(checkedRelated).map((cb) => cb.dataset.slug || cb.value).filter(Boolean);
    }

    curArtHtml = getEditorHtml();
    a.html = curArtHtml;
    a.showToc = curArtShowToc;
    a.name = curArtName;
    a.slug = toSlug(curArtSlug || curArtName);
    a.author = curArtAuthor;
    a.watermark = curArtWatermark;
    a.wmOpacity = curArtWmOpacity || 12;
    a.showFaqs = curArtShowFaqs || (Array.isArray(curArtFaqs) && curArtFaqs.length > 0);
    a.showRelated = curArtShowRelated || (Array.isArray(curArtRelated) && curArtRelated.length > 0);
    a.faqs = curArtFaqs;
    a.relatedArts = curArtRelated;
    delete a.id;
    delete a.blocks;
  }

  async function cmsPersistGuideTabs(silent = true) {
    try {
      cmsEnsureTabs();
      ensureArts();
      await aj('/api/guides', { method: 'POST', body: getGuides() });
      if (!silent) toast('Đã đồng bộ danh mục Hướng dẫn!');
    } catch (e) {
      toast('Lỗi đồng bộ danh mục: ' + (e.message || e), 'err');
    }
  }

  function cmsUpdateTabField(tIdx, field, value) {
    cmsEnsureTabs();
    const guides = getGuides();
    if (guides._tabs && guides._tabs[tIdx]) {
      guides._tabs[tIdx][field] = value;
      clearTimeout(cmsTabSyncTimer);
      cmsTabSyncTimer = setTimeout(() => { cmsPersistGuideTabs(true); }, 500);
    }
  }

  function cmsDelTabById(tabId) {
    curCms = tabId;
    cmsDelTab();
  }

  function artDelInTab(tabId, slug) {
    curCms = tabId;
    artDel(slug);
  }

  function setCms(dev) {
    commitCms();
    ensureArts();
    const tabs = guideTabList();
    if (!tabs.some((t) => t.id === dev)) dev = tabs[0].id;
    curCms = dev;
    curArt = null;
    curArtSlug = '';
    curArtHtml = '';
    curArtWatermark = '';
    renderGuideAll();
  }

  function openArt(slug) {
    commitCms();
    const a = artsOf(curCms).find((x) => x.slug === slug || toSlug(x.name) === slug);
    if (!a) return;
    curArt = a.slug || toSlug(a.name);
    curArtSlug = curArt;
    curArtHtml = a.html || '<p>Bắt đầu viết bài...</p>';
    curArtShowToc = a.showToc !== false;
    curArtShowFaqs = a.showFaqs !== false && ((Array.isArray(a.faqs) && a.faqs.length > 0) || a.showFaqs === true);
    curArtShowRelated = a.showRelated !== false && ((Array.isArray(a.relatedArts) && a.relatedArts.length > 0) || a.showRelated === true);
    curArtWmOpacity = Number(a.wmOpacity) || 12;
    curArtName = a.name || '';
    curArtAuthor = a.author || '';
    curArtWatermark = a.watermark || '';
    curArtFaqs = arr(a.faqs).map((f) => ({ ...f }));
    curArtRelated = arr(a.relatedArts);
    renderCmsEditor();
  }

  function artAdd() {
    commitCms();
    const guides = getGuides();
    const a = {
      slug: 'bai-viet-moi-' + Date.now().toString(36),
      name: 'Bài mới',
      author: 'Admin',
      updated: 0,
      html: '<h2>1. Tiêu đề mục đầu tiên</h2><p>Nhập nội dung hướng dẫn tại đây...</p>',
      showToc: true,
      watermark: '',
      wmOpacity: 12
    };
    guides._articles[curCms].push(a);
    openArt(a.slug);
  }

  async function artDel(slug) {
    const guides = getGuides();
    const list = artsOf(curCms);
    if (list.length <= 1) return toast('Mỗi chuyên mục cần ít nhất 1 bài viết', 'err');
    if (!confirm('Bạn có chắc chắn muốn xóa bài viết này không? Thao tác này sẽ đồng bộ ngay lên hệ thống.')) return;
    guides._articles[curCms] = list.filter((a) => (a.slug || toSlug(a.name)) !== slug);
    if (curArt === slug) {
      curArt = null;
      curArtSlug = '';
      curArtHtml = '';
      curArtWatermark = '';
    }
    try {
      await aj('/api/guides', { method: 'POST', body: guides });
      toast('Đã xóa bài viết thành công!');
    } catch (e) {
      toast('Lỗi đồng bộ xóa bài: ' + e.message, 'err');
    }
    renderCmsEditor();
    renderGuideCategoriesTree();
  }

  async function cmsAddTab() {
    const name = prompt('Tên tab mới:', '');
    if (!name || !name.trim()) return;
    commitCms();
    cmsEnsureTabs();
    ensureArts();
    const guides = getGuides();
    const id = 't' + Date.now().toString(36);
    guides._tabs.push({ id, name: name.trim(), img: '', ic: 'fas fa-book-open', col: CMS_NEW_TAB_COLORS[guides._tabs.length % CMS_NEW_TAB_COLORS.length] });
    guides[id] = [];
    guides._articles[id] = [{
      slug: toSlug(name.trim()),
      name: name.trim(),
      author: 'Admin',
      updated: 0,
      blocks: [],
      html: '<h2>1. Tiêu đề mục đầu tiên</h2><p>Nhập nội dung hướng dẫn tại đây...</p>',
      showToc: true,
      watermark: ''
    }];
    setCms(id);
    await cmsPersistGuideTabs(false);
  }

  async function cmsDelTab() {
    cmsEnsureTabs();
    const guides = getGuides();
    if (guides._tabs.length <= 1) return toast('Phải giữ lại ít nhất 1 danh mục!', 'err');
    if (!confirm('Xóa tab này và toàn bộ bài viết của nó?')) return;
    guides._tabs = guides._tabs.filter((x) => x.id !== curCms);
    delete guides[curCms];
    if (guides._articles) delete guides._articles[curCms];
    curArt = null;
    setCms(guides._tabs[0].id);
    await cmsPersistGuideTabs(false);
  }

  function guideScroll(id) {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function openLightbox(u) {
    const d = document.createElement('div');
    d.className = 'lb';
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') closeLb(); };
    const closeLb = () => {
      document.body.style.overflow = prevOverflow;
      d.remove();
      document.removeEventListener('keydown', onKey);
    };
    document.addEventListener('keydown', onKey);
    d.innerHTML = `<button type="button" class="lb-close" title="Đóng ảnh (ESC)"><i class="fas fa-xmark"></i></button><img src="${esc(u)}" onclick="event.stopPropagation()">`;
    d.onclick = closeLb;
    d.querySelector('.lb-close').onclick = (e) => { e.stopPropagation(); closeLb(); };
    document.body.appendChild(d);
  }

  function cmsGoto(tab, artId, detail) {
    commitCms();
    ensureArts();
    if (!guideTabList().some((t) => t.id === tab)) return toast('Tab đích không tồn tại', 'warn');
    curCms = tab;
    curArt = null;
    const list = artsOf(tab);
    const a = list.find((x) => x.id === artId) || list[0];
    if (!a) return;
    openArt(a.id);
    if (detail) setTimeout(() => scrollToHeadingText(detail), 80);
  }

  function cmsGotoArt(tab, name) {
    let t = tab;
    let a = artsOf(t).find((x) => x.name === name);
    if (!a) {
      for (const tt of guideTabList()) {
        const f = artsOf(tt.id).find((x) => x.name === name);
        if (f) { t = tt.id; a = f; break; }
      }
    }
    if (!a) return toast('Không tìm thấy bài khớp 100% tên', 'warn');
    cmsGoto(t, a.id, '');
  }

  function buildRichArticleView(rawHtml, showToc, gid) {
    const temp = document.createElement('div');
    temp.innerHTML = rawHtml || '';
    const headings = [];
    temp.querySelectorAll('h2, h3').forEach((el, idx) => {
      const txt = (el.textContent || '').trim();
      if (!txt) return;
      const tag = el.tagName.toLowerCase();
      const hid = `toc-${gid}-${idx}`;
      el.id = hid;
      el.style.scrollMarginTop = '90px';
      headings.push({ id: hid, tag, label: txt, raw: txt });
    });
    temp.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') || '';
      img.setAttribute('onclick', `openLightbox(${q(src)})`);
      img.style.cursor = 'zoom-in';
      img.setAttribute('referrerpolicy', 'no-referrer');
      img.setAttribute('loading', 'lazy');
    });
    temp.querySelectorAll('a').forEach((a) => {
      const href = a.getAttribute('href') || '';
      if (!a.getAttribute('data-cta')) {
        a.classList.add('word-link');
        a.style.color = '#2563eb';
        a.style.textDecoration = 'underline';
      }
      if (href.startsWith('#anchor:')) {
        a.removeAttribute('href');
        a.setAttribute('onclick', `scrollToHeadingText(${q(decodeURIComponent(href.slice(8)))})`);
      } else if (href.startsWith('#gototab:')) {
        const parts = href.slice(9).split(':');
        a.removeAttribute('href');
        a.setAttribute('onclick', `cmsGoto(${q(decodeURIComponent(parts[0] || ''))},${q(decodeURIComponent(parts[1] || ''))},'')`);
      } else if (href.startsWith('#gotoart:')) {
        const parts = href.slice(9).split(':');
        a.removeAttribute('href');
        a.setAttribute('onclick', `cmsGotoArt(${q(decodeURIComponent(parts[0] || ''))},${q(decodeURIComponent(parts[1] || ''))})`);
      } else if (/^https?:\/\//i.test(href)) {
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener');
      }
    });
    let tocHtml = '';
    if (showToc && headings.length > 0) {
      const bodyId = `toc-body-${gid}`;
      const icId = `toc-ic-${gid}`;
      tocHtml = `<div style="background:#f8faff;border:1px solid #e0e7ff;border-radius:14px;padding:14px 18px;margin:0 0 18px;"><div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;"><span style="font-weight:800;font-size:15px;color:#4338ca;display:flex;align-items:center;gap:8px;"><i class="fas fa-list-ul"></i>Xem nhanh</span><button type="button" onclick="const b=document.getElementById('${bodyId}'),ic=document.getElementById('${icId}');const h=b.classList.toggle('hidden');ic.className=h?'fas fa-chevron-down text-indigo-400':'fas fa-chevron-up text-indigo-400';" style="background:transparent;border:0;color:#4338ca;cursor:pointer;"><i id="${icId}" class="fas fa-chevron-up text-xs text-indigo-400"></i></button></div><div id="${bodyId}" style="display:flex;flex-direction:column;gap:8px;">${headings.map((h) => (
        h.tag === 'h2'
          ? `<a onclick="guideScroll('${h.id}')" style="cursor:pointer;color:#1e1b4b;text-decoration:none;font-weight:700;font-size:14px;display:flex;gap:8px;align-items:flex-start;line-height:1.5;"><span style="color:#818cf8;font-weight:bold;font-size:14px;">&gt;</span><span>${esc(h.label)}</span></a>`
          : `<a onclick="guideScroll('${h.id}')" style="cursor:pointer;color:#334155;text-decoration:none;font-weight:600;font-size:13px;padding-left:20px;display:flex;gap:8px;align-items:flex-start;line-height:1.5;"><span style="color:#818cf8;font-weight:bold;font-size:13px;">&gt;</span><span>${esc(h.label)}</span></a>`
      )).join('')}</div></div>`;
    }
    return tocHtml + temp.innerHTML;
  }

  function scrollToHeadingText(txt) {
    const container = $('cmsPreview');
    if (!container) return;
    for (const el of container.querySelectorAll('h2, h3')) {
      if ((el.textContent || '').trim() === txt.trim()) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
  }

  function toggleCmsLiveToc() {
    const body = $('cmsLiveTocBody');
    const btn = $('cmsLiveTocToggleBtn');
    const chev = $('cmsLiveTocChevron');
    if (!body) return;
    const willHide = !body.classList.contains('hidden');
    body.classList.toggle('hidden', willHide);
    if (btn) btn.setAttribute('aria-expanded', willHide ? 'false' : 'true');
    if (chev) chev.classList.toggle('rotate-180', willHide);
  }

  function cmsPrev() {
    const temp = document.createElement('div');
    temp.innerHTML = curArtHtml || '';
    const headings = [];
    let h2Count = 0;
    let h3Count = 0;
    temp.querySelectorAll('h2, h3').forEach((el, domIdx) => {
      const txt = (el.textContent || '').trim();
      if (!txt) return;
      const tag = el.tagName.toLowerCase();
      let numLabel = '';
      if (tag === 'h2') {
        h2Count++;
        h3Count = 0;
        numLabel = `${h2Count}. `;
      } else {
        h3Count++;
        numLabel = h2Count > 0 ? `${h2Count}.${h3Count}. ` : '• ';
      }
      headings.push({ tag, label: numLabel + txt.replace(/^\d+(\.\d+)*\.?\s*/, ''), domIdx });
    });

    const tocBox = $('cmsLiveTocBox');
    const tocList = $('cmsLiveTocList');
    const countBadge = $('cmsTocCountBadge');
    if (tocBox) tocBox.classList.toggle('opacity-60', !curArtShowToc);
    if (countBadge) countBadge.textContent = curArtShowToc ? `${headings.length} mục` : `${headings.length} mục · Đang tắt`;
    if (tocList) {
      if (headings.length) {
        tocList.innerHTML = headings.map((h) => {
          const jumpAttr = `onclick="document.querySelectorAll('#quillEditor h2, #quillEditor h3')[${h.domIdx}]?.scrollIntoView({behavior:'smooth',block:'center'})"`;
          return h.tag === 'h2'
            ? `<button type="button" ${jumpAttr} class="w-full text-left font-black text-xs md:text-sm text-indigo-950 hover:text-indigo-600 flex items-start gap-2 py-0.5 leading-relaxed transition"><span class="text-indigo-600 font-bold text-sm shrink-0">❯</span><span class="truncate">${esc(h.label)}</span></button>`
            : `<button type="button" ${jumpAttr} class="w-full text-left font-semibold text-xs md:text-[13px] text-slate-700 hover:text-indigo-600 pl-5 flex items-start gap-2 py-0.5 leading-relaxed transition"><span class="text-indigo-500 font-bold text-xs shrink-0">❯</span><span class="truncate">${esc(h.label)}</span></button>`;
        }).join('');
      } else {
        tocList.innerHTML = '<div class="text-xs text-slate-400 italic">Thêm các tiêu đề H2 hoặc H3 trong bài viết để tự động hiện bảng Xem nhanh...</div>';
      }
    }

    const el = $('cmsPreview');
    if (el) {
      let html = buildRichArticleView(curArtHtml, curArtShowToc, `${curCms}-${curArt}`);
      const faqs = (curArtShowFaqs ? curArtFaqs : []).filter((f) => (f.q || '').trim());
      if (faqs.length) html += `<div style="margin-top:28px;padding-top:18px;border-top:1px solid #e2e8f0"><div style="font-weight:800;font-size:15px;margin-bottom:10px;color:#1e293b"><i class="fas fa-circle-question text-indigo-600 mr-1.5"></i>Câu hỏi thường gặp về bài viết này</div>${faqs.map((f) => `<details style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:10px 14px;margin-bottom:8px"><summary style="font-weight:700;font-size:13px;color:#4338ca;cursor:pointer">${esc(f.q)}</summary><p style="margin:8px 0 0;font-size:13px;color:#475569;line-height:1.6">${esc(f.a)}</p></details>`).join('')}</div>`;
      const rel = curArtShowRelated ? guideTabList().flatMap((t) => artsOf(t.id).map((x) => ({ x, tabName: t.name }))).filter(({ x }) => curArtRelated.includes(x.slug || toSlug(x.name))) : [];
      if (rel.length) {
        html += `<div style="margin-top:24px;padding-top:18px;border-top:1px solid #e2e8f0"><div style="font-weight:800;font-size:14px;margin-bottom:10px;color:#1e293b"><i class="fas fa-newspaper text-indigo-600 mr-1.5"></i>Bài viết khác có thể bạn quan tâm:</div><div style="display:flex;flex-direction:column;gap:10px">${rel.map(({ x, tabName }) => {
          const tmp = document.createElement('div');
          tmp.innerHTML = x.html || '';
          const firstP = Array.from(tmp.querySelectorAll('p, li, blockquote')).map((nd) => (nd.textContent || '').replace(/\s+/g, ' ').trim()).find(Boolean) || (tmp.textContent || '').replace(/\s+/g, ' ').trim();
          const snip = firstP.length > 150 ? firstP.slice(0, 150).trim() + '...' : firstP;
          return `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px"><div style="min-width:0;flex:1"><div style="font-size:10px;font-weight:800;color:#4f46e5;text-transform:uppercase;margin-bottom:3px">${esc(tabName)}</div><div style="font-size:13px;font-weight:800;color:#1e293b;line-height:1.35">${esc(x.name || x.id)}</div>${snip ? `<div style="font-size:12px;color:#64748b;margin-top:4px;line-height:1.45">${esc(snip)}</div>` : ''}</div><span style="color:#4f46e5;font-weight:800">→</span></div>`;
        }).join('')}</div></div>`;
      }
      el.innerHTML = html;
    }
  }

  function addArtFaqRow() {
    curArtShowFaqs = true;
    if ($('chkArtShowFaqs')) $('chkArtShowFaqs').checked = true;
    if ($('artFaqsContainerWrap')) $('artFaqsContainerWrap').classList.remove('hidden');
    curArtFaqs.push({ q: '', a: '' });
    renderArtFaqsUI();
  }

  function delArtFaqRow(idx) {
    curArtFaqs.splice(idx, 1);
    cmsPrev();
    renderArtFaqsUI();
  }

  function cmsUpdateArtFaq(idx, field, val) {
    if (!curArtFaqs[idx] || (field !== 'q' && field !== 'a')) return;
    curArtFaqs[idx][field] = val;
    cmsPrev();
  }

  function renderArtFaqsUI() {
    const c = $('artFaqsContainer');
    if (!c) return;
    if (!curArtFaqs.length) {
      c.innerHTML = '<div class="text-[11px] text-slate-400 italic">Chưa có câu hỏi thường gặp riêng cho bài này. Bấm nút phía trên để thêm.</div>';
      return;
    }
    c.innerHTML = curArtFaqs.map((f, idx) => `<div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1.5"><div class="flex items-center justify-between"><span class="text-[10px] font-black text-indigo-700 uppercase">Câu hỏi #${idx + 1}</span><button type="button" onclick="delArtFaqRow(${idx})" class="text-red-500 hover:text-red-700 text-xs px-1"><i class="fas fa-trash"></i></button></div><input type="text" value="${esc(f.q)}" oninput="cmsUpdateArtFaq(${idx}, 'q', this.value)" placeholder="Nhập câu hỏi riêng cho bài này..." class="w-full p-1.5 text-xs border rounded-lg bg-white font-bold outline-none"><textarea rows="2" oninput="cmsUpdateArtFaq(${idx}, 'a', this.value)" placeholder="Nhập câu trả lời..." class="w-full p-1.5 text-xs border rounded-lg bg-white outline-none leading-relaxed">${esc(f.a)}</textarea></div>`).join('');
  }

  function toggleRelatedArtPick(artSlug, checked) {
    const s = new Set(curArtRelated);
    if (checked) s.add(artSlug);
    else s.delete(artSlug);
    curArtRelated = [...s];
    curArtShowRelated = true;
    if ($('chkArtShowRelated')) $('chkArtShowRelated').checked = true;
    if ($('artRelatedContainerWrap')) $('artRelatedContainerWrap').classList.remove('hidden');
    commitCms();
    saveCms(true);
    cmsPrev();
    toast(checked ? 'Đã liên kết bài viết!' : 'Đã hủy liên kết bài viết!');
  }

  async function customCmsImageHandler() {
    const Swal = await loadSwal().catch(() => null);
    if (Swal) {
      const { value: formValues } = await Swal.fire({
        title: 'Chèn hình ảnh',
        html: `<div class="space-y-3 text-left text-xs"><div><label class="block font-bold text-slate-700 mb-1">Cách 1: Tải ảnh từ máy tính (PNG, JPG, WebP, GIF)</label><input type="file" id="swalImgFile" accept="image/*" class="w-full text-xs p-1.5 border border-slate-200 rounded-lg bg-white"></div><div class="relative flex py-1 items-center"><div class="flex-grow border-t border-slate-200"></div><span class="flex-shrink mx-2 text-slate-400 text-[10px] uppercase font-bold">Hoặc</span><div class="flex-grow border-t border-slate-200"></div></div><div><label class="block font-bold text-slate-700 mb-1">Cách 2: Dán đường link ảnh trực tiếp</label><input type="url" id="swalImgUrl" placeholder="https://domain.com/image.png" class="w-full p-2 text-xs border border-slate-200 rounded-lg outline-none font-mono"></div><div><label class="block font-bold text-slate-700 mb-1">Mô tả / Chú thích ảnh bên dưới (tùy chọn)</label><input type="text" id="swalImgCaption" placeholder="VD: Giao diện ứng dụng Hiddify sau khi kết nối thành công..." class="w-full p-2 text-xs border border-slate-200 rounded-lg outline-none"></div></div>`,
        showCancelButton: true,
        confirmButtonText: '<i class="fas fa-check mr-1"></i>Chèn ảnh',
        cancelButtonText: 'Hủy bỏ',
        confirmButtonColor: '#4f46e5',
        preConfirm: () => {
          const file = document.getElementById('swalImgFile')?.files?.[0];
          const url = document.getElementById('swalImgUrl')?.value?.trim() || '';
          const caption = document.getElementById('swalImgCaption')?.value?.trim() || '';
          if (!file && !url) {
            Swal.showValidationMessage('Vui lòng chọn 1 tệp ảnh từ máy hoặc dán link ảnh URL');
            return false;
          }
          return { file, url, caption };
        }
      });
      if (!formValues) return;
      const insertWithCaption = (srcUrl, cap) => {
        const range = quillInst.getSelection(true) || { index: quillInst.getLength() };
        quillInst.insertEmbed(range.index, 'image', srcUrl);
        if (cap) {
          quillInst.insertText(range.index + 1, cap + '\n', { italic: true, color: '#64748b' });
          quillInst.formatLine(range.index + 1, 1, { align: 'center' });
          quillInst.setSelection(range.index + 2);
        } else {
          quillInst.setSelection(range.index + 1);
        }
        curArtHtml = getEditorHtml();
        cmsPrev();
      };
      if (formValues.file) {
        const reader = new FileReader();
        reader.onload = (e) => insertWithCaption(e.target.result, formValues.caption);
        reader.readAsDataURL(formValues.file);
      } else if (formValues.url) {
        insertWithCaption(formValues.url, formValues.caption);
      }
    } else {
      const url = prompt('Nhập đường dẫn URL ảnh (https://...):');
      if (url && /^https?:\/\//i.test(url.trim())) {
        const range = quillInst.getSelection(true) || { index: quillInst.getLength() };
        quillInst.insertEmbed(range.index, 'image', url.trim());
        quillInst.setSelection(range.index + 1);
        cmsPrev();
      }
    }
  }

  async function customCmsVideoHandler() {
    const Swal = await loadSwal().catch(() => null);
    if (Swal) {
      const { value: formValues } = await Swal.fire({
        title: 'Chèn video',
        html: `<div class="space-y-3 text-left text-xs"><div><label class="block font-bold text-slate-700 mb-1">Cách 1: Tải video từ máy tính (MP4, WebM)</label><input type="file" id="swalVideoFile" accept="video/mp4,video/webm" class="w-full text-xs p-1.5 border border-slate-200 rounded-lg bg-white"></div><div class="relative flex py-1 items-center"><div class="flex-grow border-t border-slate-200"></div><span class="flex-shrink mx-2 text-slate-400 text-[10px] uppercase font-bold">Hoặc</span><div class="flex-grow border-t border-slate-200"></div></div><div><label class="block font-bold text-slate-700 mb-1">Cách 2: Dán link YouTube / Video URL trực tiếp</label><input type="url" id="swalVideoUrl" placeholder="https://www.youtube.com/watch?v=... hoặc https://..." class="w-full p-2 text-xs border border-slate-200 rounded-lg outline-none font-mono"><span class="text-[10px] text-slate-400 mt-1 block">Tự động chuyển link YouTube thành chuẩn nhúng iframe mượt mà.</span></div><div><label class="block font-bold text-slate-700 mb-1">Mô tả / Chú thích video bên dưới (tùy chọn)</label><input type="text" id="swalVideoCaption" placeholder="VD: Video hướng dẫn cấu hình từng bước chi tiết..." class="w-full p-2 text-xs border border-slate-200 rounded-lg outline-none"></div></div>`,
        showCancelButton: true,
        confirmButtonText: '<i class="fas fa-check mr-1"></i>Chèn video',
        cancelButtonText: 'Hủy bỏ',
        confirmButtonColor: '#4f46e5',
        preConfirm: () => {
          const file = document.getElementById('swalVideoFile')?.files?.[0];
          let url = document.getElementById('swalVideoUrl')?.value?.trim() || '';
          const caption = document.getElementById('swalVideoCaption')?.value?.trim() || '';
          if (!file && !url) {
            Swal.showValidationMessage('Vui lòng chọn 1 tệp video từ máy hoặc dán link video');
            return false;
          }
          if (url) {
            const ytMatch = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/i);
            if (ytMatch && ytMatch[1]) url = 'https://www.youtube.com/embed/' + ytMatch[1];
          }
          return { file, url, caption };
        }
      });
      if (!formValues) return;
      const insertVideoWithCaption = (vSrc, cap) => {
        const range = quillInst.getSelection(true) || { index: quillInst.getLength() };
        quillInst.insertEmbed(range.index, 'video', vSrc);
        if (cap) {
          quillInst.insertText(range.index + 1, cap + '\n', { italic: true, color: '#64748b' });
          quillInst.formatLine(range.index + 1, 1, { align: 'center' });
          quillInst.setSelection(range.index + 2);
        } else {
          quillInst.setSelection(range.index + 1);
        }
        curArtHtml = getEditorHtml();
        cmsPrev();
      };
      if (formValues.file) {
        const reader = new FileReader();
        reader.onload = (e) => insertVideoWithCaption(e.target.result, formValues.caption);
        reader.readAsDataURL(formValues.file);
      } else if (formValues.url) {
        insertVideoWithCaption(formValues.url, formValues.caption);
      }
    } else {
      let url = prompt('Nhập link video hoặc link YouTube:');
      if (url && url.trim()) {
        url = url.trim();
        const ytMatch = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/i);
        if (ytMatch && ytMatch[1]) url = 'https://www.youtube.com/embed/' + ytMatch[1];
        const range = quillInst.getSelection(true) || { index: quillInst.getLength() };
        quillInst.insertEmbed(range.index, 'video', url);
        quillInst.setSelection(range.index + 1);
        curArtHtml = getEditorHtml();
        cmsPrev();
      }
    }
  }

  async function openCmsCtaButtonModal() {
    const Swal = await loadSwal().catch(() => null);
    if (!Swal) {
      const text = prompt('Tên nút (VD: Tải App Hiddify):');
      const url = prompt('Đường link URL:');
      if (!text || !url) return;
      const range = quillInst.getSelection(true) || { index: quillInst.getLength() };
      quillInst.insertEmbed(range.index, 'ctaButton', { url, text, icon: 'fas fa-download', styleClass: 'cta-indigo' });
      quillInst.insertText(range.index + 1, '\n');
      quillInst.setSelection(range.index + 2);
      curArtHtml = getEditorHtml();
      cmsPrev();
      return;
    }
    const { value: v } = await Swal.fire({
      title: 'Chèn Nút Bấm / CTA Tải App',
      html: `<div class="space-y-3 text-left text-xs"><div><label class="block font-bold text-slate-700 mb-1">Tên hiển thị trên nút bấm</label><input type="text" id="ctaBtnText" placeholder="VD: Tải App Hiddify cho Android" value="Tải App Hiddify" class="w-full p-2 text-xs border border-slate-200 rounded-lg outline-none font-bold"></div><div><label class="block font-bold text-slate-700 mb-1">Đường dẫn liên kết (URL)</label><input type="url" id="ctaBtnUrl" placeholder="https://..." class="w-full p-2 text-xs border border-slate-200 rounded-lg outline-none font-mono"></div><div class="grid grid-cols-1 sm:grid-cols-3 gap-2"><div><label class="block font-bold text-slate-700 mb-1">Màu sắc nút</label><select id="ctaBtnStyle" class="w-full p-2 text-xs border border-slate-200 rounded-lg outline-none font-bold"><option value="indigo">Gradient Xanh tím</option><option value="rose">Gradient Đỏ cam</option><option value="emerald">Gradient Xanh lá</option><option value="amber">Gradient Vàng cam</option></select></div><div><label class="block font-bold text-slate-700 mb-1">Icon kèm theo</label><select id="ctaBtnIcon" class="w-full p-2 text-xs border border-slate-200 rounded-lg outline-none font-bold"><option value="fas fa-download">Tải xuống (Download)</option><option value="fab fa-google-play">Google Play</option><option value="fab fa-apple">Apple App Store</option><option value="fas fa-bolt">Sấm sét (Nhanh)</option><option value="fas fa-arrow-up-right-from-square">Mở liên kết</option></select></div><div><label class="block font-bold text-slate-700 mb-1">Căn lề hiển thị</label><select id="ctaBtnAlign" class="w-full p-2 text-xs border border-slate-200 rounded-lg outline-none font-bold"><option value="left" selected>Căn lề trái (Mặc định)</option><option value="center">Căn giữa</option><option value="right">Căn lề phải</option></select></div></div></div>`,
      showCancelButton: true,
      confirmButtonText: '<i class="fas fa-check mr-1"></i>Chèn nút',
      cancelButtonText: 'Hủy bỏ',
      confirmButtonColor: '#4f46e5',
      preConfirm: () => {
        const text = (document.getElementById('ctaBtnText')?.value || '').trim();
        const url = (document.getElementById('ctaBtnUrl')?.value || '').trim();
        const style = document.getElementById('ctaBtnStyle')?.value || 'indigo';
        const icon = document.getElementById('ctaBtnIcon')?.value || 'fas fa-download';
        const align = document.getElementById('ctaBtnAlign')?.value || 'left';
        if (!text) { Swal.showValidationMessage('Vui lòng nhập tên hiển thị trên nút'); return false; }
        if (!url) { Swal.showValidationMessage('Vui lòng nhập đường dẫn URL'); return false; }
        return { text, url, style, icon, align };
      }
    });
    if (!v) return;
    const styleClassMap = { indigo: 'cta-indigo', rose: 'cta-rose', emerald: 'cta-green', amber: 'cta-amber' };
    const range = quillInst.getSelection(true) || { index: quillInst.getLength() };
    quillInst.insertEmbed(range.index, 'ctaButton', { url: v.url, text: v.text, icon: v.icon, styleClass: styleClassMap[v.style] || 'cta-indigo', align: v.align || 'left' });
    quillInst.insertText(range.index + 1, '\n');
    quillInst.setSelection(range.index + 2);
    curArtHtml = getEditorHtml();
    cmsPrev();
  }

  function insertCmsDivider() {
    const range = quillInst.getSelection(true) || { index: quillInst.getLength() };
    quillInst.insertEmbed(range.index, 'hr', true);
    quillInst.insertText(range.index + 1, '\n');
    quillInst.setSelection(range.index + 2);
    curArtHtml = getEditorHtml();
    cmsPrev();
  }

  function renderCmsEditor() {
    const w = $('cmsEditorWrap');
    if (!curArt) {
      if (w) w.classList.add('hidden');
      return;
    }
    $('cmsCategoriesView')?.classList.add('hidden');
    if (w) w.classList.remove('hidden');
    const deepLink = `${getPD().replace(/\/$/, '')}/portal/guide/${encodeURIComponent(curCms)}/${encodeURIComponent(curArtSlug || curArt)}`;
    const stickyTitleEl = $('cmsStickyArtTitle');
    if (stickyTitleEl) stickyTitleEl.textContent = curArtName || curArtSlug || 'Soạn bài viết';
    const relatedOpts = guideTabList().flatMap((t) => artsOf(t.id).filter((x) => (x.slug || toSlug(x.name)) !== curArt).map((other) => ({ tName: t.name, slug: other.slug || toSlug(other.name), label: other.name || other.slug })));

    if ($('cmsArtMeta')) {
      $('cmsArtMeta').innerHTML = `
        <div class="sm:col-span-2"><label class="block text-[10px] font-bold text-slate-500 mb-1">Tên bài viết</label><input id="cmsArtNameInp" value="${esc(curArtName)}" oninput="curArtName=this.value;if($('cmsStickyArtTitle'))$('cmsStickyArtTitle').textContent=this.value||'Soạn bài viết';if(!curArtSlug||curArtSlug.startsWith('bai-viet-moi-')){$('cmsArtSlugInp').value=toSlug(this.value);curArtSlug=toSlug(this.value);}" class="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl outline-none focus:border-indigo-500 font-extrabold"></div>
        <div><label class="block text-[10px] font-bold text-indigo-600 mb-1">Slug URL (không dấu)</label><input id="cmsArtSlugInp" value="${esc(curArtSlug || curArt)}" oninput="this.value=toSlug(this.value);curArtSlug=this.value;" class="w-full px-2.5 py-2 text-xs border border-indigo-200 rounded-xl outline-none focus:border-indigo-500 font-mono font-bold"></div>
        <div><label class="block text-[10px] font-bold text-slate-500 mb-1">Tác giả</label><input id="cmsArtAuthorInp" value="${esc(curArtAuthor)}" oninput="curArtAuthor=this.value" class="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:border-indigo-500 font-semibold"></div>
        <div class="sm:col-span-2 lg:col-span-4 flex items-center gap-2 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 min-w-0">
          <span class="text-[11px] font-bold text-slate-500 shrink-0 whitespace-nowrap"><i class="fas fa-link text-indigo-600 mr-1"></i>Link:</span>
          <code class="text-[11px] bg-white text-indigo-700 px-2 py-1 rounded-lg border border-slate-200 truncate min-w-0 flex-1 font-mono">${esc(deepLink)}</code>
          <button type="button" onclick="copyArtDeepLink(${q(curCms)},${q(curArtSlug || curArt)})" class="bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white font-bold px-2.5 py-1 rounded-lg text-[11px] transition shrink-0 whitespace-nowrap flex items-center gap-1"><i class="fas fa-copy"></i><span>Copy</span></button>
        </div>`;
    }

    const optWrap = $('cmsArtOptionsWrap');
    if (optWrap) {
      optWrap.innerHTML = `
        <details class="prism-disclosure rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <summary class="cursor-pointer select-none flex items-center justify-between gap-2 text-xs font-extrabold text-slate-800 list-none"><span class="flex items-center gap-1.5"><i class="fas fa-sliders text-indigo-600"></i><span>Hiển thị &amp; Watermark</span></span><span class="flex items-center gap-2 shrink-0"><span class="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">${curArtShowToc ? 'Bật TOC' : 'Tắt TOC'} · ${curArtWmOpacity || 12}%</span><i class="fas fa-chevron-down prism-disclosure-chevron text-[10px] text-slate-400 transition-transform duration-200"></i></span></summary>
          <div class="space-y-2.5 pt-3 mt-2.5 border-t border-slate-100">
            <label class="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer"><input type="checkbox" id="chkArtShowToc" ${curArtShowToc ? 'checked' : ''} onchange="curArtShowToc=this.checked;cmsPrev();" class="w-4 h-4 accent-indigo-600 shrink-0"><span>Tự động hiện Mục lục Xem nhanh (từ H2, H3)</span></label>
            <div class="grid grid-cols-1 sm:grid-cols-3 xl:grid-cols-1 gap-2">
              <div class="sm:col-span-2 xl:col-span-1"><label class="block text-[10px] font-bold text-slate-500 mb-0.5">Watermark nền</label><input id="cmsArtWatermarkInp" value="${esc(curArtWatermark)}" oninput="curArtWatermark=this.value;cmsPrev();" placeholder="VD: VPNTrinhHg" class="w-full p-2 text-xs border border-slate-200 bg-white rounded-xl outline-none"></div>
              <div><label class="block text-[10px] font-bold text-slate-500 mb-0.5 flex justify-between"><span>Độ mờ Watermark</span><span id="wmOpacityVal" class="text-indigo-600 font-bold">${curArtWmOpacity || 12}%</span></label><input type="range" id="cmsArtWmOpacityInp" min="5" max="60" step="1" value="${curArtWmOpacity || 12}" oninput="curArtWmOpacity=Number(this.value);$('wmOpacityVal').innerText=this.value+'%';cmsPrev();" class="w-full accent-indigo-600 h-8 cursor-pointer"></div>
            </div>
          </div>
        </details>
        <details class="prism-disclosure rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <summary class="cursor-pointer select-none flex items-center justify-between gap-2 text-xs font-extrabold text-slate-800 list-none"><span class="flex items-center gap-1.5"><i class="fas fa-circle-question text-indigo-600"></i><span>FAQ riêng bài viết</span></span><span class="flex items-center gap-2 shrink-0"><span class="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">${curArtFaqs.length} câu${curArtShowFaqs ? ' · Bật' : ''}</span><i class="fas fa-chevron-down prism-disclosure-chevron text-[10px] text-slate-400 transition-transform duration-200"></i></span></summary>
          <div class="space-y-2.5 pt-3 mt-2.5 border-t border-slate-100">
            <div class="flex flex-wrap items-center justify-between gap-2"><label class="flex items-center gap-2 font-bold text-xs text-slate-700 cursor-pointer"><input type="checkbox" id="chkArtShowFaqs" ${curArtShowFaqs ? 'checked' : ''} onchange="curArtShowFaqs=this.checked;$('artFaqsContainerWrap').classList.toggle('hidden',!this.checked);commitCms();saveCms(true);cmsPrev();" class="accent-indigo-600 w-4 h-4 shrink-0"><span>Hiển thị FAQ cuối bài</span></label><button type="button" onclick="addArtFaqRow()" class="bg-indigo-600 text-white hover:bg-indigo-700 font-bold px-2.5 py-1.5 rounded-lg text-[11px] whitespace-nowrap transition shadow-xs"><i class="fas fa-plus mr-1"></i>Thêm</button></div>
            <div id="artFaqsContainerWrap" class="${curArtShowFaqs ? '' : 'hidden'} space-y-2"><div id="artFaqsContainer" class="space-y-2"></div></div>
          </div>
        </details>
        <details class="prism-disclosure rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <summary class="cursor-pointer select-none flex items-center justify-between gap-2 text-xs font-extrabold text-slate-800 list-none"><span class="flex items-center gap-1.5"><i class="fas fa-newspaper text-indigo-600"></i><span>Bài viết liên quan</span></span><span class="flex items-center gap-2 shrink-0"><span class="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">${curArtRelated.length} bài${curArtShowRelated ? ' · Bật' : ''}</span><i class="fas fa-chevron-down prism-disclosure-chevron text-[10px] text-slate-400 transition-transform duration-200"></i></span></summary>
          <div class="space-y-2 pt-3 mt-2.5 border-t border-slate-100">
            <label class="flex items-center gap-2 font-bold text-xs text-slate-700 cursor-pointer"><input type="checkbox" id="chkArtShowRelated" ${curArtShowRelated ? 'checked' : ''} onchange="curArtShowRelated=this.checked;$('artRelatedContainerWrap').classList.toggle('hidden',!this.checked);cmsPrev();commitCms();saveCms(true);" class="accent-indigo-600 w-4 h-4 shrink-0"><span>Hiện mục bài liên quan</span></label>
            <div id="artRelatedContainerWrap" class="${curArtShowRelated ? '' : 'hidden'}"><div class="max-h-44 overflow-y-auto border border-slate-200 rounded-xl p-2 bg-slate-50 space-y-1.5 scroll-hide">${relatedOpts.map((other) => `<label class="flex items-center gap-2 text-xs font-semibold text-slate-700 bg-white p-1.5 rounded-lg border border-slate-100 cursor-pointer hover:bg-indigo-50/50"><input type="checkbox" data-slug="${esc(other.slug)}" value="${esc(other.slug)}" ${curArtRelated.includes(other.slug) ? 'checked' : ''} onchange="toggleRelatedArtPick('${esc(other.slug)}', this.checked)" class="accent-indigo-600 w-4 h-4 shrink-0"><span class="text-[10px] font-bold text-slate-400 shrink-0">[${esc(other.tName)}]</span><span class="truncate flex-1">${esc(other.label)}</span></label>`).join('') || '<div class="text-[11px] text-slate-400 italic">Chưa có bài viết khác trên website.</div>'}</div></div>
          </div>
        </details>`;
    }

    setTimeout(renderArtFaqsUI, 20);
    if ($('cmsAddBtns')) {
      $('cmsAddBtns').innerHTML = `<div class="flex items-center justify-between gap-2 min-w-0 flex-1"><span class="font-bold text-xs text-slate-700 truncate"><i class="fas fa-pen-nib text-slate-400 mr-1.5"></i>Soạn thảo Quill</span><span class="text-[11px] text-slate-400 whitespace-nowrap shrink-0">H2/H3 tự tạo mục lục · Ctrl+S lưu</span></div>`;
    }

    if ($('quillEditor')) {
      const targetArt = curArt;
      const syncQuillContent = () => {
        if (!quillInst || targetArt !== curArt) return;
        const cleanHtml = typeof DOMPurify !== 'undefined' ? sanitizeCmsHtml(curArtHtml) : curArtHtml;
        if (quillInst.root.innerHTML !== cleanHtml) quillInst.root.innerHTML = cleanHtml;
      };
      if (quillInst) {
        syncQuillContent();
      } else {
        loadQuill().then((Quill) => {
          if (targetArt !== curArt || !$('quillEditor')) return;
          if (!quillInst) {
            quillInst = new Quill('#quillEditor', {
              theme: 'snow',
              placeholder: 'Bắt đầu soạn thảo hoặc dán bài viết Word vào đây...',
              modules: { toolbar: [[{ header: [2, 3, false] }], ['bold', 'italic', 'underline', 'strike'], [{ color: [] }, { background: [] }], [{ list: 'ordered' }, { list: 'bullet' }], [{ align: [] }], ['link', 'image', 'video'], ['clean']] }
            });
            if (quillInst.keyboard && quillInst.keyboard.bindings) {
              for (const k of Object.keys(quillInst.keyboard.bindings)) {
                quillInst.keyboard.bindings[k] = (quillInst.keyboard.bindings[k] || []).filter((b) => {
                  if (b.format && b.format.list) return false;
                  if (String(b.handler || '').includes('list')) return false;
                  if (b.prefix && typeof b.prefix.test === 'function' && (b.prefix.test('1.') || b.prefix.test('*') || b.prefix.test('-'))) return false;
                  return true;
                });
              }
            }
            const tbMod = quillInst.getModule('toolbar');
            if (tbMod) {
              tbMod.addHandler('image', customCmsImageHandler);
              tbMod.addHandler('video', customCmsVideoHandler);
            }
            const tbEl = document.querySelector('#cmsEditorWrap .ql-toolbar');
            if (tbEl && !tbEl.querySelector('.ql-btn-cta')) {
              const customGroup = document.createElement('span');
              customGroup.className = 'ql-formats';
              customGroup.innerHTML = `<button type="button" class="ql-btn-cta" title="Chèn Nút Bấm / CTA nổi bật" style="width:auto;padding:0 8px;font-size:11px;font-weight:700;display:inline-flex;align-items:center;gap:4px;color:#4f46e5;"><i class="fas fa-rectangle-ad"></i> Nút CTA</button><button type="button" class="ql-btn-hr" title="Chèn Đường kẻ ngang phân cách (---)" style="width:auto;padding:0 8px;font-size:11px;font-weight:700;display:inline-flex;align-items:center;gap:4px;color:#475569;"><i class="fas fa-minus"></i> Đường kẻ</button>`;
              tbEl.appendChild(customGroup);
              customGroup.querySelector('.ql-btn-cta').onclick = openCmsCtaButtonModal;
              customGroup.querySelector('.ql-btn-hr').onclick = insertCmsDivider;
            }
            quillInst.on('text-change', () => { curArtHtml = getEditorHtml(); cmsPrev(); });
            quillInst.root.addEventListener('keydown', (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                const sel = quillInst.getSelection();
                if (sel) {
                  const [line, offset] = quillInst.getLine(sel.index);
                  if (line && (line.domNode.textContent || '').trim() === '---') {
                    e.preventDefault();
                    const lineStart = sel.index - offset;
                    quillInst.deleteText(lineStart, line.length());
                    quillInst.clipboard.dangerouslyPasteHTML(lineStart, '<hr class="my-6 border-t border-slate-300 dark:border-slate-700"><p><br></p>');
                    quillInst.setSelection(lineStart + 2);
                    curArtHtml = getEditorHtml();
                    cmsPrev();
                    return;
                  }
                }
              }
              if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); saveCms(); }
            });
          }
          syncQuillContent();
          cmsPrev();
        }).catch(() => {});
      }
    }
    cmsPrev();
  }

  async function saveCms(silent = false) {
    if (!curArt) return toast('Chưa mở bài nào để lưu!', 'err');
    cmsEnsureTabs();
    ensureArts();
    commitCms();
    const guides = getGuides();
    const a = artsOf(curCms).find((x) => (x.slug || toSlug(x.name)) === curArt) || artsOf(curCms).find((x) => x.slug === curArtSlug);
    if (a) { a.updated = nowMs(); delete a.id; delete a.blocks; }
    try {
      await aj('/api/guides', { method: 'POST', body: guides });
      if (!silent) toast('Đã lưu toàn bộ bài viết, FAQ riêng và cài đặt thành công!');
      logEvent('ok', 'admin', 'Lưu bài viết hướng dẫn', `${curCms} / ${curArtName || curArtSlug}`);
      if (a) { curArt = a.slug; curArtSlug = a.slug; }
      renderGuideCategoriesTree();
      cmsPrev();
    } catch (e) {
      toast('Lỗi lưu bài viết: ' + e.message, 'err');
    }
  }

  function closeCmsEditor(fromHistory = false) {
    commitCms();
    curArt = null;
    curArtSlug = '';
    $('cmsEditorWrap')?.classList.add('hidden');
    $('cmsCategoriesView')?.classList.remove('hidden');
    renderGuideCategoriesTree();
    if (!fromHistory && typeof history !== 'undefined' && history.replaceState) {
      try { history.replaceState(buildAdminHistoryState('t-cms'), '', '#cms'); } catch {}
    }
  }

  function openCmsEditorForArt(tabId, slug, fromHistory = false) {
    curCms = tabId;
    openArt(slug);
    $('cmsCategoriesView')?.classList.add('hidden');
    $('cmsEditorWrap')?.classList.remove('hidden');
    if (!fromHistory && typeof history !== 'undefined') {
      history.pushState({ ...buildAdminHistoryState('t-cms'), inEditor: true, cmsTab: tabId, cmsArt: slug }, '', '#cms-edit');
    }
  }

  function addArticleToCategory(tabId) {
    curCms = tabId;
    artAdd();
    $('cmsCategoriesView')?.classList.add('hidden');
    $('cmsEditorWrap')?.classList.remove('hidden');
    if (typeof history !== 'undefined' && history.pushState) {
      history.pushState({ ...buildAdminHistoryState('t-cms'), inEditor: true, cmsTab: tabId, cmsArt: curArt || '' }, '', '#cms-edit');
    }
  }

  function renderGuideCategoriesTree() {
    const container = $('cmsCategoriesTree');
    if (!container) return;
    cmsEnsureTabs();
    ensureArts();
    const guides = getGuides();
    const tabs = guideTabList();

    container.innerHTML = tabs.map((tab, tIdx) => {
      const arts = artsOf(tab.id);
      const isProtectedTab = DEF_TABS.some((d) => d.id === tab.id) || /lưu ý chung|tiktok/i.test(tab.name || '') || ['tmuamybok', 'tmubcksib', 't_general', 't_tiktok'].includes(tab.id);
      return `<div data-tabid="${esc(tab.id)}" class="cms-cat-box bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div class="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/80 border-b border-slate-100">
          <div class="flex items-center gap-2 min-w-0 flex-1">
            <span class="grip-cat cursor-grab text-slate-400 hover:text-indigo-600 px-1 py-1 shrink-0" title="Kéo thả đổi thứ tự"><i class="fas fa-grip-vertical text-sm"></i></span>
            <label class="prism-stt-wrap" title="Nhập số thứ tự để đổi vị trí danh mục">#<input type="number" min="1" max="${tabs.length}" value="${tIdx + 1}" aria-label="Thứ tự danh mục ${esc(tab.name)}" class="prism-stt-input" onchange="moveGuideCatToPosition(${tIdx}, this.value)" onkeydown="if(event.key==='Enter'){this.blur()}"></label>
            ${tab.img ? `<img src="${esc(safeUrl(tab.img))}" class="w-5 h-5 rounded object-contain shrink-0">` : `<i class="${esc(tab.ic || 'fas fa-book-open')} ${esc(tab.col || 'text-indigo-500')} text-sm shrink-0"></i>`}
            <span class="font-extrabold text-sm text-slate-800 truncate cms-cat-title">${esc(tab.name)}</span>
            <span class="bg-white text-slate-600 border border-slate-200 font-bold text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">${arts.length} bài</span>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" onclick="this.closest('.cms-cat-box').querySelector('.cms-cat-edit')?.classList.toggle('hidden')" class="min-h-[34px] whitespace-nowrap bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-bold px-2.5 py-1 rounded-xl text-xs transition flex items-center gap-1.5" title="Chỉnh tên & icon danh mục"><i class="fas fa-sliders text-slate-400 text-[11px]"></i><span>Sửa mục</span></button>
            <button type="button" onclick="addArticleToCategory(${q(tab.id)})" class="min-h-[34px] whitespace-nowrap bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white font-bold px-3 py-1 rounded-xl text-xs transition flex items-center gap-1"><i class="fas fa-plus"></i><span>Bài</span></button>
          </div>
        </div>
        <div class="cms-cat-edit hidden bg-slate-50 border-b border-slate-200 px-3.5 py-2.5 space-y-2">
          <div class="flex items-center gap-2 min-w-0">
            <input type="text" value="${esc(tab.name)}" oninput="cmsUpdateTabField(${tIdx}, 'name', this.value);this.closest('.cms-cat-box').querySelector('.cms-cat-title').textContent=this.value;" placeholder="Tên danh mục..." class="flex-1 min-w-0 font-bold text-xs text-slate-800 border border-slate-200 rounded-xl px-2.5 py-2 outline-none focus:border-indigo-500 bg-white">
            ${isProtectedTab ? '' : `<button type="button" onclick="cmsDelTabById(${q(tab.id)})" class="min-h-[34px] text-rose-600 hover:text-white hover:bg-rose-600 bg-rose-50 px-3 py-1.5 rounded-xl text-xs shrink-0 whitespace-nowrap transition font-bold" title="Xóa danh mục"><i class="fas fa-trash"></i></button>`}
          </div>
          <input type="text" value="${esc(tab.img || '')}" oninput="cmsUpdateTabField(${tIdx}, 'img', this.value)" placeholder="URL icon (để trống = mặc định)" class="w-full px-2.5 py-1.5 text-[11px] border border-slate-200 rounded-xl outline-none focus:border-indigo-500 font-mono bg-white">
        </div>
        <div class="divide-y divide-slate-100 px-3.5 py-1">${arts.map((a) => {
          const sl = a.slug || toSlug(a.name);
          const timeStr = a.updated ? fmtBank(a.updated) : 'Mới';
          return `<div onclick="openCmsEditorForArt(${q(tab.id)}, ${q(sl)})" class="cursor-pointer hover:bg-slate-50/70 py-2.5 px-1.5 -mx-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition rounded-xl">
            <div class="min-w-0">
              <div class="font-bold text-xs sm:text-sm text-slate-800 break-words leading-snug">${esc(a.name || '(Chưa đặt tên)')}</div>
              <div class="text-[11px] text-slate-500 mt-0.5 truncate"><i class="fas fa-user text-[9px] mr-1 opacity-70"></i>${esc(a.author || 'Admin')} · <i class="fas fa-clock text-[9px] mr-0.5 opacity-70"></i>${timeStr}</div>
            </div>
            <div class="flex items-center justify-end gap-1.5 shrink-0" onclick="event.stopPropagation()">
              <button type="button" onclick="copyArtDeepLink(${q(tab.id)}, ${q(sl)})" class="min-h-[34px] whitespace-nowrap shrink-0 text-slate-700 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-xl text-xs font-bold transition inline-flex items-center gap-1"><i class="fas fa-link text-[11px]"></i><span>Link</span></button>
              <button type="button" onclick="openCmsEditorForArt(${q(tab.id)}, ${q(sl)})" class="min-h-[34px] whitespace-nowrap shrink-0 text-indigo-700 bg-indigo-50 hover:bg-indigo-600 hover:text-white px-3 py-1 rounded-xl text-xs font-bold transition inline-flex items-center gap-1"><i class="fas fa-pen text-[11px]"></i><span>Sửa</span></button>
              <button type="button" onclick="artDelInTab(${q(tab.id)}, ${q(sl)})" class="min-h-[34px] whitespace-nowrap shrink-0 text-rose-600 bg-rose-50 hover:bg-rose-600 hover:text-white px-2.5 py-1 rounded-xl text-xs transition inline-flex items-center justify-center" title="Xóa bài viết"><i class="fas fa-trash text-[11px]"></i></button>
            </div>
          </div>`;
        }).join('') || '<div class="text-xs text-slate-400 italic py-3 text-center">Chưa có bài viết. Bấm "+ Bài" để tạo mới.</div>'}</div>
      </div>`;
    }).join('');

    if (typeof Sortable !== 'undefined') {
      if (sortableGuideCats) sortableGuideCats.destroy();
      sortableGuideCats = new Sortable(container, {
        handle: '.grip-cat',
        animation: 150,
        delay: 80,
        delayOnTouchOnly: true,
        touchStartThreshold: 4,
        onEnd: async () => {
          const ids = [...container.querySelectorAll('.cms-cat-box')].map((el) => el.dataset.tabid);
          guides._tabs.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
          try {
            await aj('/api/guides', { method: 'POST', body: guides });
            setTimeout(() => renderGuideCategoriesTree(), 0);
            toast('Đã lưu thứ tự danh mục thành công!');
          } catch (e) {
            if (e && e.message !== '401') toast('Lỗi lưu thứ tự danh mục: ' + e.message, 'err');
          }
        }
      });
    }
  }

  async function moveGuideCatToPosition(fromIdx, rawPos) {
    cmsEnsureTabs();
    const guides = getGuides();
    const total = guides._tabs.length;
    if (fromIdx < 0 || fromIdx >= total) return;
    const parsed = parseInt(String(rawPos || '').trim(), 10);
    if (isNaN(parsed)) return renderGuideCategoriesTree();
    const targetIdx = Math.min(Math.max(parsed, 1), total) - 1;
    if (targetIdx === fromIdx) return renderGuideCategoriesTree();
    const [moved] = guides._tabs.splice(fromIdx, 1);
    guides._tabs.splice(targetIdx, 0, moved);
    renderGuideCategoriesTree();
    try {
      await aj('/api/guides', { method: 'POST', body: guides });
      toast('Đã lưu thứ tự danh mục thành công!');
    } catch (e) {
      if (e && e.message !== '401') toast('Lỗi lưu thứ tự danh mục: ' + e.message, 'err');
    }
  }

  if (typeof window !== 'undefined') {
    window.DOMPurify = DOMPurify;
    window.Sortable = Sortable;
    window.cmsUpdateTabField = cmsUpdateTabField;
    window.cmsDelTabById = cmsDelTabById;
    window.artDelInTab = artDelInTab;
    window.toggleCmsLiveToc = toggleCmsLiveToc;
    window.customCmsImageHandler = customCmsImageHandler;
    window.customCmsVideoHandler = customCmsVideoHandler;
    window.openCmsCtaButtonModal = openCmsCtaButtonModal;
    window.insertCmsDivider = insertCmsDivider;
  }

  return {
    DEF_TABS,
    toSlug,
    safeUrl,
    guideTabList,
    artsOf,
    getQuillInst: () => quillInst,
    getMeta: (key) => ({
      curArtsReady,
      curCms,
      curArt,
      curArtSlug,
      curArtName,
      curArtAuthor,
      curArtWatermark,
      curArtHtml,
      curArtShowToc,
      curArtShowFaqs,
      curArtShowRelated,
      curArtWmOpacity,
      curArtFaqs,
      curArtRelated
    }[key]),
    setMeta: (key, val) => {
      if (key === 'curArtSlug') curArtSlug = val;
      else if (key === 'curArtName') curArtName = val;
      else if (key === 'curArtAuthor') curArtAuthor = val;
      else if (key === 'curArtWatermark') curArtWatermark = val;
      else if (key === 'curArtWmOpacity') curArtWmOpacity = Number(val) || 12;
      else if (key === 'curArtShowToc') curArtShowToc = !!val;
      else if (key === 'curArtShowFaqs') curArtShowFaqs = !!val;
      else if (key === 'curArtShowRelated') curArtShowRelated = !!val;
      else if (key === 'curCms') curCms = val;
      else if (key === 'curArt') curArt = val;
    },
    cmsEnsureTabs, ensureArts, initGuides, renderGuideAll,
    sanitizeCmsHtml, copyArtDeepLink, getEditorHtml, commitCms, cmsPersistGuideTabs,
    cmsUpdateTabField, cmsDelTabById, artDelInTab, setCms, openArt, artAdd, artDel,
    cmsAddTab, cmsDelTab, guideScroll, openLightbox, cmsGoto, cmsGotoArt,
    buildRichArticleView, scrollToHeadingText, toggleCmsLiveToc, cmsPrev,
    addArtFaqRow, delArtFaqRow, cmsUpdateArtFaq, renderArtFaqsUI, toggleRelatedArtPick,
    customCmsImageHandler, customCmsVideoHandler, openCmsCtaButtonModal, insertCmsDivider,
    renderCmsEditor, saveCms, closeCmsEditor, openCmsEditorForArt, addArticleToCategory,
    renderGuideCategoriesTree, moveGuideCatToPosition
  };
}

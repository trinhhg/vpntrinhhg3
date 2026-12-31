/**
 * System Notices CMS Module (Admin Panel — mirrors Guides CMS editorial flow)
 */
import DOMPurify from 'dompurify';

export function createAdminNoticesModule(deps) {
  const {
    $, arr, esc, toast, aj, fmtBank, saveAdminSubTab, getAdminSubTab, replaceCurrentAdminNav, logEvent,
    getNoticesDb, setNoticesDb
  } = deps;

  let curCmsSection = 'guides';
  let curNoticeIdx = -1;
  let noticeQuill = null;
  let quillPromise = null;

  const NOTICE_PURIFY_CONFIG = {
    ADD_TAGS: ['h2', 'h3', 'blockquote', 'ol', 'ul', 'li', 'u', 's', 'span', 'strong', 'em', 'a', 'img', 'hr', 'br', 'p'],
    ADD_ATTR: ['class', 'style', 'href', 'target', 'rel', 'src', 'alt', 'data-list']
  };

  const toSlug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || ('thong-bao-' + Date.now().toString(36));

  const loadQuill = () => {
    if (!quillPromise) {
      quillPromise = Promise.all([import('quill'), import('quill/dist/quill.snow.css')]).then(([m]) => m.default || m);
    }
    return quillPromise;
  };

  function customNoticeImageHandler() {
    if (!noticeQuill) return;
    const url = prompt('Nhập URL ảnh (https://...)');
    if (!url || !/^https?:\/\//i.test(url.trim())) return;
    const range = noticeQuill.getSelection(true) || { index: noticeQuill.getLength() };
    noticeQuill.insertEmbed(range.index, 'image', url.trim());
    noticeQuill.setSelection(range.index + 1);
  }

  async function ensureNoticeQuill() {
    if (noticeQuill) return noticeQuill;
    const el = $('noticeQuillEditor');
    if (!el) return null;
    const Quill = await loadQuill();
    noticeQuill = new Quill(el, {
      theme: 'snow',
      placeholder: 'Nhập nội dung chi tiết thông báo...',
      modules: {
        toolbar: [
          [{ header: [2, 3, false] }],
          ['bold', 'italic', 'underline', 'strike'],
          [{ color: [] }, { background: [] }],
          [{ list: 'ordered' }, { list: 'bullet' }],
          [{ align: [] }],
          ['link', 'blockquote', 'image', 'clean']
        ]
      }
    });
    const tb = noticeQuill.getModule('toolbar');
    if (tb) tb.addHandler('image', customNoticeImageHandler);
    noticeQuill.root.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveNoticeEditor();
      }
    });
    return noticeQuill;
  }

  function switchCmsSection(sec, fromHistory = false) {
    curCmsSection = sec === 'notices' ? 'notices' : 'guides';
    if (typeof saveAdminSubTab === 'function') saveAdminSubTab('t-cms', curCmsSection);
    $('cmsGuidesSection')?.classList.toggle('hidden', curCmsSection !== 'guides');
    $('cmsNoticesSection')?.classList.toggle('hidden', curCmsSection !== 'notices');
    $('btn-cms-guides')?.classList.toggle('active', curCmsSection === 'guides');
    $('btn-cms-notices')?.classList.toggle('active', curCmsSection === 'notices');
    if (curCmsSection === 'notices') {
      closeNoticeEditor();
      renderNoticeAdminList();
    }
    if (!fromHistory && typeof replaceCurrentAdminNav === 'function') replaceCurrentAdminNav('t-cms');
  }

  function renderNoticeAdminList() {
    const box = $('noticeAdminList');
    if (!box) return;
    const list = arr(getNoticesDb());
    if (!list.length) {
      box.innerHTML = '<div class="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-400 font-semibold">Chưa có thông báo hệ thống nào. Bấm <b>Đăng thông báo mới</b> để tạo.</div>';
      return;
    }
    const tagColors = {
      'Bảo trì': 'bg-rose-100 text-rose-700',
      'Cập nhật': 'bg-indigo-100 text-indigo-700',
      'Khuyến mãi': 'bg-emerald-100 text-emerald-700',
      'Thông báo': 'bg-amber-100 text-amber-800'
    };
    box.innerHTML = list.map((n, idx) => {
      const tc = tagColors[n.tag] || 'bg-slate-100 text-slate-700';
      return `
        <div class="bg-white border ${n.hidden ? 'border-slate-200 opacity-70' : 'border-slate-200 hover:border-indigo-300'} rounded-2xl p-3.5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition">
          <div class="min-w-0 flex-1 space-y-1 cursor-pointer" onclick="openNoticeEditor(${idx})">
            <div class="flex items-center gap-1.5 flex-wrap">
              ${n.pinned ? '<span class="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-black text-[10px] whitespace-nowrap">📌 Ghim</span>' : ''}
              <span class="px-2 py-0.5 rounded-md font-black text-[10px] whitespace-nowrap ${tc}">${esc(n.tag || 'Thông báo')}</span>
              ${n.hidden ? '<span class="px-2 py-0.5 rounded-md bg-slate-200 text-slate-600 font-black text-[10px] whitespace-nowrap">Đang ẩn</span>' : ''}
              <span class="font-extrabold text-sm text-slate-800 truncate">${esc(n.title || 'Không tiêu đề')}</span>
            </div>
            ${n.summary ? `<p class="text-xs text-slate-500 line-clamp-1">${esc(n.summary)}</p>` : ''}
            <div class="text-[11px] text-slate-400 font-medium flex items-center gap-2 flex-wrap">
              <span class="font-mono text-indigo-600">/portal/notices/${esc(n.slug || n.id || '')}</span>
              <span>·</span>
              <span>${fmtBank(n.updatedTs || n.ts)}</span>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0 flex-wrap">
            <button type="button" onclick="toggleNoticeHidden(${idx})" title="${n.hidden ? 'Đang ẩn — Bấm để công khai' : 'Đang công khai — Bấm để ẩn'}" class="h-8 px-2.5 rounded-xl border font-bold text-xs transition whitespace-nowrap inline-flex items-center gap-1 ${n.hidden ? 'bg-amber-50 text-amber-700 border-amber-300 hover:bg-amber-100' : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'}"><i class="fas ${n.hidden ? 'fa-eye-slash' : 'fa-eye'}"></i><span>${n.hidden ? 'Đang ẩn' : 'Công khai'}</span></button>
            <button type="button" onclick="openNoticeEditor(${idx})" class="h-8 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white font-bold text-xs transition whitespace-nowrap"><i class="fas fa-pen mr-1"></i>Sửa</button>
            <button type="button" onclick="toggleNoticePin(${idx})" title="Ghim / Bỏ ghim" class="h-8 px-2.5 rounded-xl border ${n.pinned ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-500 border-slate-200 hover:border-indigo-300'} text-xs transition"><i class="fas fa-thumbtack"></i></button>
            <button type="button" onclick="deleteNoticeItem(${idx})" title="Xóa thông báo" class="h-8 px-2.5 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white text-xs transition"><i class="fas fa-trash"></i></button>
          </div>
        </div>
      `;
    }).join('');
  }

  async function openNoticeEditor(idx) {
    const list = arr(getNoticesDb());
    const item = idx >= 0 && list[idx] ? list[idx] : null;
    curNoticeIdx = item ? idx : -1;
    $('noticeListView')?.classList.add('hidden');
    $('noticeEditorWrap')?.classList.remove('hidden');
    if ($('noticeEditorHeading')) $('noticeEditorHeading').textContent = item ? `Sửa: ${item.title || 'Thông báo'}` : 'Đăng thông báo mới';
    if ($('noticeInpTitle')) $('noticeInpTitle').value = item?.title || '';
    if ($('noticeInpTag')) $('noticeInpTag').value = item?.tag || 'Thông báo';
    if ($('noticeInpSlug')) $('noticeInpSlug').value = item?.slug || '';
    if ($('noticeInpSummary')) $('noticeInpSummary').value = item?.summary || '';
    if ($('noticeInpPinned')) $('noticeInpPinned').checked = !!item?.pinned;
    if ($('noticeInpHidden')) $('noticeInpHidden').checked = !!item?.hidden;
    const q = await ensureNoticeQuill();
    if (q) {
      q.setContents([]);
      if (item?.html) q.clipboard.dangerouslyPasteHTML(DOMPurify.sanitize(item.html, NOTICE_PURIFY_CONFIG));
    }
  }

  function noticeAddNew() {
    openNoticeEditor(-1);
  }

  function closeNoticeEditor() {
    $('noticeEditorWrap')?.classList.add('hidden');
    $('noticeListView')?.classList.remove('hidden');
    curNoticeIdx = -1;
  }

  async function persistNotices(nextList, successMsg) {
    const sorted = [...nextList].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (Number(b.ts) || 0) - (Number(a.ts) || 0));
    setNoticesDb(sorted);
    await aj('/api/notices', { method: 'POST', body: sorted });
    renderNoticeAdminList();
    if (successMsg) toast(successMsg);
  }

  async function saveNoticeEditor() {
    const title = String($('noticeInpTitle')?.value || '').trim();
    if (!title) return toast('Vui lòng nhập tiêu đề thông báo!', 'warn');
    const tag = String($('noticeInpTag')?.value || 'Thông báo').trim();
    const rawSlug = String($('noticeInpSlug')?.value || '').trim();
    const slug = toSlug(rawSlug || title);
    const summary = String($('noticeInpSummary')?.value || '').trim();
    const pinned = !!$('noticeInpPinned')?.checked;
    const hidden = !!$('noticeInpHidden')?.checked;
    const htmlRaw = noticeQuill ? noticeQuill.root.innerHTML : '';
    const html = DOMPurify.sanitize(htmlRaw === '<p><br></p>' ? '' : htmlRaw, NOTICE_PURIFY_CONFIG);

    const list = [...arr(getNoticesDb())];
    const now = Date.now();
    if (curNoticeIdx >= 0 && list[curNoticeIdx]) {
      list[curNoticeIdx] = {
        ...list[curNoticeIdx],
        title, tag, slug, summary, pinned, hidden, html,
        updatedTs: now
      };
    } else {
      list.unshift({
        id: 'nt_' + now.toString(36) + '_' + Math.random().toString(36).slice(2, 6),
        title, tag, slug, summary, pinned, hidden, html,
        ts: now,
        updatedTs: now
      });
    }
    try {
      await persistNotices(list, 'Đã lưu thông báo hệ thống!');
      logEvent('ok', 'Thông báo', `Lưu thông báo: ${title}`);
      closeNoticeEditor();
    } catch (e) {
      toast('Lỗi lưu thông báo: ' + e.message, 'err');
    }
  }

  async function toggleNoticeHidden(idx) {
    const list = [...arr(getNoticesDb())];
    if (!list[idx]) return;
    list[idx] = { ...list[idx], hidden: !list[idx].hidden, updatedTs: Date.now() };
    try {
      await persistNotices(list, list[idx].hidden ? 'Đã ẩn thông báo (chưa công khai)' : 'Đã công khai thông báo');
    } catch (e) {
      toast('Lỗi cập nhật: ' + e.message, 'err');
    }
  }

  async function toggleNoticePin(idx) {
    const list = [...arr(getNoticesDb())];
    if (!list[idx]) return;
    list[idx] = { ...list[idx], pinned: !list[idx].pinned };
    try {
      await persistNotices(list, list[idx].pinned ? 'Đã ghim thông báo lên đầu' : 'Đã bỏ ghim thông báo');
    } catch (e) {
      toast('Lỗi cập nhật: ' + e.message, 'err');
    }
  }

  async function deleteNoticeItem(idx) {
    const list = [...arr(getNoticesDb())];
    if (!list[idx]) return;
    const title = list[idx].title || 'thông báo này';
    if (!confirm(`Xóa "${title}"?`)) return;
    list.splice(idx, 1);
    try {
      await persistNotices(list, 'Đã xóa thông báo');
      logEvent('warn', 'Thông báo', `Xóa thông báo: ${title}`);
    } catch (e) {
      toast('Lỗi xóa thông báo: ' + e.message, 'err');
    }
  }

  function restoreCmsSection() {
    const saved = typeof getAdminSubTab === 'function' ? getAdminSubTab('t-cms', 'guides') : 'guides';
    switchCmsSection(saved, true);
  }

  return {
    switchCmsSection,
    restoreCmsSection,
    renderNoticeAdminList,
    openNoticeEditor,
    noticeAddNew,
    closeNoticeEditor,
    saveNoticeEditor,
    toggleNoticeHidden,
    toggleNoticePin,
    deleteNoticeItem,
    getCurCmsSection: () => curCmsSection
  };
}

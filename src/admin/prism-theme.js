import { $, esc, toast } from '../shared.js';

// ==================== PRISM UI THEME ENGINE & SETTINGS (FlClash Hg v0.9.5-hg.6) ====================
export const PRISM_THEME_KEY = 'vpn_admin_prism_theme_v1';
export const PRISM_DEFAULT_SEED = '#4F46E5';
export const PRISM_DEFAULT_COLORS = [
  '#4F46E5',
  '#007AFF',
  '#CB30E0',
  '#FF2D55',
  '#FF383C',
  '#FF8D28',
  '#FFCC00',
  '#34C759',
  '#8E8E93'
];
export const PRISM_FONT_OPTIONS = [
  { id: '', label: 'Mặc định (Plus Jakarta Sans)', stack: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' },
  { id: 'system', label: 'Hệ thống (System UI)', stack: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' },
  { id: 'rounded', label: 'Bo tròn mềm (SF Pro Rounded / Sans)', stack: '"SF Pro Rounded", "Plus Jakarta Sans", ui-rounded, system-ui, sans-serif' },
  { id: 'mono', label: 'Kỹ thuật (Monospace)', stack: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' }
];
export const PRISM_DEFAULT_STATE = {
  themeMode: 'system',
  pureBlack: false,
  primaryColor: null,
  primaryColors: [...PRISM_DEFAULT_COLORS],
  colorStyle: 'vivid',
  liquidGlass: 'none',
  fontFamily: null,
  textScale: { enable: false, scale: 1.0 },
  floatingNavigationBar: true,
  tabAnimation: 'slide'
};

let prismPreviewTab = 0;
let prismSheetMode = 'grid';
let prismSheetDraftHex = PRISM_DEFAULT_SEED;
let prismSheetEditIndex = -1;

let navCallbacks = {
  go: null,
  switchSettingsTab: null,
  pushAdminModalState: null,
  closeAdminModal: null
};

/**
 * Connect host navigation and modal history helpers without circular imports.
 */
export function configurePrismHost(hooks = {}) {
  navCallbacks = { ...navCallbacks, ...hooks };
}

function cloneDefaultPrismTheme() {
  return {
    ...PRISM_DEFAULT_STATE,
    primaryColors: [...PRISM_DEFAULT_COLORS],
    textScale: { ...PRISM_DEFAULT_STATE.textScale }
  };
}

export function loadPrismTheme() {
  try {
    const raw = localStorage.getItem(PRISM_THEME_KEY);
    if (!raw) return cloneDefaultPrismTheme();
    const p = JSON.parse(raw);
    return {
      themeMode: ['system', 'light', 'dark'].includes(p.themeMode) ? p.themeMode : 'system',
      pureBlack: !!p.pureBlack,
      primaryColor: /^#[0-9a-f]{6}$/i.test(p.primaryColor || '') ? p.primaryColor.toUpperCase() : null,
      primaryColors: Array.isArray(p.primaryColors) && p.primaryColors.length ? p.primaryColors.filter(c => /^#[0-9a-f]{6}$/i.test(c || '')) : [...PRISM_DEFAULT_COLORS],
      colorStyle: ['vivid', 'tinted', 'soft', 'monochrome'].includes(p.colorStyle) ? p.colorStyle : 'vivid',
      liquidGlass: ['none', 'standard', 'ultra'].includes(p.liquidGlass) ? p.liquidGlass : 'none',
      fontFamily: typeof p.fontFamily === 'string' && p.fontFamily ? p.fontFamily : null,
      textScale: {
        enable: !!(p.textScale && p.textScale.enable),
        scale: p.textScale && !isNaN(Number(p.textScale.scale)) ? Math.min(1.4, Math.max(0.8, Math.round(Number(p.textScale.scale) * 20) / 20)) : 1.0
      },
      floatingNavigationBar: p.floatingNavigationBar !== false,
      tabAnimation: p.tabAnimation === 'fade' ? 'fade' : 'slide'
    };
  } catch (_) {
    return cloneDefaultPrismTheme();
  }
}

function prismColorLuminance(hex) {
  const m = String(hex || PRISM_DEFAULT_SEED).replace('#', '');
  const n = parseInt(m.length === 3 ? m.split('').map(c => c + c).join('') : m, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function getEffectivePrismBrightness(state) {
  if (state.themeMode === 'dark') return 'dark';
  if (state.themeMode === 'light') return 'light';
  return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyPrismTheme(state = loadPrismTheme()) {
  if (typeof document === 'undefined') return state;
  const root = document.documentElement;
  const eff = getEffectivePrismBrightness(state);
  const seed = state.primaryColor || PRISM_DEFAULT_SEED;
  const isMono = state.colorStyle === 'monochrome';
  const primary = isMono ? (eff === 'dark' ? '#f5f5f7' : '#18181b') : seed;
  const onPrimary = isMono ? (eff === 'dark' ? '#111113' : '#ffffff') : (prismColorLuminance(primary) > 0.64 ? '#18181b' : '#ffffff');
  const fontOpt = PRISM_FONT_OPTIONS.find(f => f.id === (state.fontFamily || '')) || PRISM_FONT_OPTIONS[0];
  const scale = state.textScale && state.textScale.enable ? state.textScale.scale : 1.0;

  root.setAttribute('data-prism-app', 'admin');
  root.setAttribute('data-prism-theme', eff);
  root.setAttribute('data-prism-pure-black', eff === 'dark' && state.pureBlack ? 'true' : 'false');
  root.setAttribute('data-prism-style', state.colorStyle);
  root.setAttribute('data-prism-glass', state.liquidGlass);
  root.setAttribute('data-prism-nav', state.floatingNavigationBar ? 'floating' : 'docked');
  root.setAttribute('data-prism-tab-anim', state.tabAnimation);
  root.style.setProperty('--prism-seed', seed);
  root.style.setProperty('--prism-primary', primary);
  root.style.setProperty('--prism-on-primary', onPrimary);
  root.style.setProperty('--prism-text-scale', String(scale));
  root.style.setProperty('--prism-font-family', fontOpt.stack);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', eff === 'dark' ? (state.pureBlack ? '#000000' : '#111113') : '#f8fafc');
  return state;
}

export function savePrismTheme(patch) {
  const cur = loadPrismTheme();
  const next = {
    ...cur,
    ...patch,
    textScale: patch && patch.textScale ? { ...cur.textScale, ...patch.textScale } : cur.textScale
  };
  try {
    localStorage.setItem(PRISM_THEME_KEY, JSON.stringify(next));
  } catch (_) {}
  applyPrismTheme(next);
  renderPrismThemeSettings();
  return next;
}

export function updatePrismSetting(key, val) {
  const next = savePrismTheme({ [key]: val });
  if (key === 'tabAnimation') {
    prismPreviewTab = (prismPreviewTab + 1) % 4;
    renderPrismThemeSettings();
  }
  return next;
}

export function setPrismTextScaleEnabled(enabled) {
  const cur = loadPrismTheme();
  savePrismTheme({ textScale: { ...cur.textScale, enable: !!enabled } });
}

export function setPrismTextScaleValue(val) {
  const cur = loadPrismTheme();
  const sc = Math.min(1.4, Math.max(0.8, Math.round(Number(val) * 20) / 20));
  savePrismTheme({ textScale: { ...cur.textScale, enable: true, scale: sc } });
}

export function resetPrismThemeColors() {
  if (!confirm('Đặt lại màu chủ đề và phong cách màu về mặc định Prism UI?')) return;
  savePrismTheme({ primaryColor: null, primaryColors: [...PRISM_DEFAULT_COLORS], colorStyle: 'vivid' });
  toast('Đã đặt lại màu chủ đề mặc định');
}

export function resetPrismTextScale() {
  savePrismTheme({ textScale: { enable: false, scale: 1.0 } });
  toast('Đã đặt lại cỡ chữ mặc định');
}

export function openPrismThemeQuick() {
  if (typeof navCallbacks.go === 'function') navCallbacks.go('t-settings');
  if (typeof navCallbacks.switchSettingsTab === 'function') navCallbacks.switchSettingsTab('theme');
}

function isPrismColorCustomized(state) {
  if (state.primaryColor !== null || state.colorStyle !== 'vivid') return true;
  if (state.primaryColors.length !== PRISM_DEFAULT_COLORS.length) return true;
  return state.primaryColors.some((c, i) => c.toUpperCase() !== PRISM_DEFAULT_COLORS[i]);
}

function prismMiniThumb(opts) {
  const { dark = false, pureBlack = false, split = false, floating = true, docked = false, glass = 'none', primary = PRISM_DEFAULT_SEED, slideMark = false, fadeMark = false } = opts || {};
  const bg = dark ? (pureBlack ? '#000000' : '#111113') : '#f8fafc';
  const card = dark ? (pureBlack ? '#161618' : '#242427') : '#ffffff';
  const barBg = glass !== 'none' ? (dark ? 'rgba(65,65,70,0.65)' : 'rgba(255,255,255,0.78)') : (dark ? '#323236' : '#ffffff');
  if (split) {
    return `<div class="prism-thumb" style="background:#f8fafc">
      <div style="position:absolute;inset:0;background:#111113;clip-path:polygon(70% 0,100% 0,100% 100%,30% 100%)"></div>
      <div style="position:absolute;top:6px;left:6px;width:16px;height:6px;border-radius:3px;background:#ffffff"></div>
      <div style="position:absolute;bottom:6px;right:6px;width:16px;height:6px;border-radius:3px;background:#242427"></div>
    </div>`;
  }
  return `<div class="prism-thumb" style="background:${bg}">
    <div style="position:absolute;top:5px;left:5px;right:5px;height:9px;border-radius:4px;background:${card};${slideMark ? 'transform:translateX(-6px);opacity:0.85;' : ''}${fadeMark ? 'opacity:0.55;' : ''}"></div>
    <div style="position:absolute;top:17px;left:5px;width:24px;height:6px;border-radius:3px;background:${primary};opacity:0.85"></div>
    ${docked ? `<div style="position:absolute;left:0;right:0;bottom:0;height:8px;background:${card};border-top:1px solid rgba(128,128,128,0.2)"></div>` : floating ? `<div style="position:absolute;left:7px;right:7px;bottom:4px;height:7px;border-radius:999px;background:${barBg};box-shadow:0 1px 4px rgba(0,0,0,0.2)"></div>` : ''}
  </div>`;
}

export function renderPrismThemeSettings() {
  const root = $('prismThemeSettingsRoot');
  if (!root) return;
  const st = loadPrismTheme();
  const eff = getEffectivePrismBrightness(st);
  const seed = st.primaryColor || PRISM_DEFAULT_SEED;
  const primary = st.colorStyle === 'monochrome' ? (eff === 'dark' ? '#f5f5f7' : '#18181b') : seed;
  const onPrimary = st.colorStyle === 'monochrome' ? (eff === 'dark' ? '#111113' : '#ffffff') : (prismColorLuminance(primary) > 0.64 ? '#18181b' : '#ffffff');
  const curFont = PRISM_FONT_OPTIONS.find(f => f.id === (st.fontFamily || '')) || PRISM_FONT_OPTIONS[0];
  const scalePct = Math.round((st.textScale.enable ? st.textScale.scale : 1) * 100);
  const checkMark = `<i class="fas fa-check text-sm" style="color:var(--prism-primary)" aria-hidden="true"></i>`;

  const previewTabs = [
    { label: 'Đơn', kpi: '273', sub: 'Thành công', rows: ['DHGYHBWOXBLO', 'DHFYI5KK0Q7V'] },
    { label: 'Link', kpi: '48', sub: 'Link Sub', rows: ['Liangxin · v1', 'Kitty · v3'] },
    { label: 'K.Tra', kpi: '21', sub: 'Bù link', rows: ['Chờ kiểm tra', 'Auto Ready'] },
    { label: 'C.Đặt', kpi: '99%', sub: 'Hệ thống', rows: ['Supabase OK', 'Telegram OK'] }
  ];
  const curTab = previewTabs[prismPreviewTab % 4];
  const pBg = eff === 'dark' ? (st.pureBlack ? '#000000' : '#111113') : '#f8fafc';
  const pCard = eff === 'dark' ? (st.pureBlack ? '#161618' : '#242427') : '#ffffff';
  const pBlock = eff === 'dark' ? (st.pureBlack ? '#242427' : '#323236') : '#f1f5f9';
  const pText = eff === 'dark' ? '#f5f5f7' : '#0f172a';
  const pMuted = eff === 'dark' ? '#a1a1aa' : '#64748b';
  const pDockGlass = st.liquidGlass !== 'none' && st.floatingNavigationBar;
  const pDockBg = pDockGlass ? (eff === 'dark' ? 'rgba(65,65,70,0.62)' : 'rgba(255,255,255,0.78)') : (eff === 'dark' ? '#242427' : '#ffffff');

  root.innerHTML = `<div class="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start"><div class="space-y-4 min-w-0">
    <!-- 1. ThemeLivePreview (168px 9:17 Interactive Phone Mockup) -->
    <div class="prism-card prism-no-scale flex flex-col items-center justify-center py-6 px-4 rounded-[28px]" style="background:var(--surface-card)">
      <div class="prism-live-phone" style="background:${pBg};color:${pText}">
        <div class="flex items-center justify-between px-1 text-[9px] font-black opacity-80">
          <span>Admin</span>
          <span style="color:${primary}">${esc(curTab.label)}</span>
        </div>
        <div class="flex-1 py-2 space-y-1.5 overflow-hidden ${st.tabAnimation === 'fade' ? 'prism-tab-enter-fade' : 'prism-tab-enter-slide'}" key="${prismPreviewTab}">
          <div class="rounded-2xl p-2" style="background:${pCard}">
            <div class="text-[8px] font-bold" style="color:${pMuted}">${esc(curTab.sub)}</div>
            <div class="text-base font-black leading-tight" style="color:${primary}">${esc(curTab.kpi)}</div>
          </div>
          ${curTab.rows.map(r => `<div class="rounded-xl px-2 py-1.5 text-[9px] font-bold flex items-center justify-between" style="background:${pCard}">
            <span class="truncate">${esc(r)}</span>
            <span class="w-2 h-2 rounded-full" style="background:${primary}"></span>
          </div>`).join('')}
          <div class="rounded-xl px-2 py-1.5 text-[8px] font-bold" style="background:${pBlock};color:${pMuted}">Surface: ${eff === 'dark' ? (st.pureBlack ? 'Pure Black' : 'Dark') : 'Light'} · ${esc(st.colorStyle)}</div>
        </div>
        <div style="${st.floatingNavigationBar ? 'border-radius:9999px;padding:3px;' : 'margin:0 -8px -8px;padding:4px 6px;border-top:1px solid rgba(128,128,128,0.16);'}background:${pDockBg};${pDockGlass ? 'backdrop-filter:blur(10px) saturate(190%);' : ''}">
          <div class="grid grid-cols-4 gap-0.5 text-[8px] font-extrabold">
            ${previewTabs.map((t, idx) => `<button type="button" onclick="setPrismPreviewTab(${idx})" class="py-1 rounded-full transition" style="${idx === prismPreviewTab ? `background:${primary};color:${onPrimary}` : `color:${pMuted}`}">${esc(t.label)}</button>`).join('')}
          </div>
        </div>
      </div>
      <div class="text-[11px] font-bold mt-3" style="color:var(--on-surface-muted)">Bấm 4 tab trên mockup để xem trực tiếp hiệu ứng chuyển tab (${st.tabAnimation === 'fade' ? 'Mờ dần' : 'Trượt'})</div>
    </div>

    <!-- 2. Chế độ giao diện (Theme Mode) -->
    <div>
      <div class="prism-section-header"><span><i class="fas fa-sun mr-1.5"></i>Chế độ giao diện</span></div>
      <div class="prism-list-group">
        ${[
          ['system', 'Tự động (Theo hệ thống)', prismMiniThumb({ split: true })],
          ['light', 'Sáng (Light Mode)', prismMiniThumb({ dark: false, primary })],
          ['dark', 'Tối (Dark Mode)', prismMiniThumb({ dark: true, primary })]
        ].map(([k, lbl, th]) => `<button type="button" class="prism-list-row" onclick="updatePrismSetting('themeMode','${k}')">
          <div class="flex items-center gap-3 min-w-0">${th}<span class="text-sm font-bold">${lbl}</span></div>
          ${st.themeMode === k ? checkMark : ''}
        </button>`).join('')}
      </div>
    </div>

    <!-- 3. Chế độ đen thuần (Pure Black) -->
    <div>
      <div class="prism-section-header"><span><i class="fas fa-moon mr-1.5"></i>Chế độ đen thuần (OLED)</span></div>
      <div class="prism-list-group">
        ${[
          [false, 'Tiêu chuẩn (Nền tối #111113)', prismMiniThumb({ dark: true, pureBlack: false, primary })],
          [true, 'Đen thuần (Pure Black #000000)', prismMiniThumb({ dark: true, pureBlack: true, primary })]
        ].map(([v, lbl, th]) => `<button type="button" class="prism-list-row" onclick="updatePrismSetting('pureBlack',${v})">
          <div class="flex items-center gap-3 min-w-0">${th}<span class="text-sm font-bold">${lbl}</span></div>
          ${st.pureBlack === v ? checkMark : ''}
        </button>`).join('')}
      </div>
    </div>

    <!-- 4. Màu chủ đề & Phong cách màu -->
    <div>
      <div class="prism-section-header">
        <span><i class="fas fa-palette mr-1.5"></i>Màu chủ đề</span>
        ${isPrismColorCustomized(st) ? `<button type="button" onclick="resetPrismThemeColors()" class="px-2.5 py-1 rounded-full text-[11px] font-extrabold" style="background:var(--prism-primary-tint);color:var(--prism-primary)">Reset</button>` : ''}
      </div>
      <div class="space-y-2.5">
        <div class="prism-swatch-grid">
          <button type="button" class="prism-swatch-btn ${st.primaryColor === null ? 'selected' : ''}" style="--swatch-color:${PRISM_DEFAULT_SEED}" onclick="updatePrismSetting('primaryColor',null)" title="Theo hệ thống (Tím mặc định)">
            <span class="prism-swatch-dot" style="background:${PRISM_DEFAULT_SEED}"><i class="fas fa-eye-dropper text-[11px]"></i></span>
          </button>
          ${st.primaryColors.map((hex, i) => `<button type="button" class="prism-swatch-btn ${st.primaryColor === hex ? 'selected' : ''}" style="--swatch-color:${hex}" onclick="updatePrismSetting('primaryColor','${hex}')" oncontextmenu="event.preventDefault();openPrismColorSheet(${i});" title="${hex} (Chuột phải để sửa)">
            <span class="prism-swatch-dot" style="background:${hex}">${st.primaryColor === hex ? `<i class="fas fa-check text-[11px]" style="color:${prismColorLuminance(hex) > 0.64 ? '#18181b' : '#fff'}"></i>` : ''}</span>
          </button>`).join('')}
          <button type="button" class="prism-swatch-btn" onclick="openPrismColorSheet(-1)" title="Thêm màu tùy chỉnh">
            <span class="prism-swatch-dot" style="background:var(--surface-inset);color:var(--on-surface)"><i class="fas fa-plus text-xs"></i></span>
          </button>
        </div>
        <div class="prism-list-group">
          ${[
            ['vivid', 'Vivid (Rực rỡ mặc định)'],
            ['tinted', 'Tinted (Ám sắc nhẹ theo màu chủ đề)'],
            ['soft', 'Soft (Dịu nhẹ)'],
            ['monochrome', 'Monochrome (Đen trắng tối giản)']
          ].map(([k, lbl]) => `<button type="button" class="prism-list-row" onclick="updatePrismSetting('colorStyle','${k}')">
            <span class="text-sm font-bold">${lbl}</span>
            ${st.colorStyle === k ? checkMark : ''}
          </button>`).join('')}
        </div>
      </div>
    </div>
    </div><div class="space-y-4 min-w-0">

    <!-- 5. Kiểu thanh điều hướng (Mobile Bottom Dock) -->
    <div>
      <div class="prism-section-header"><span><i class="fas fa-layer-group mr-1.5"></i>Kiểu thanh điều hướng (Mobile)</span></div>
      <div class="prism-list-group">
        ${[
          [true, 'Nổi (Floating Pill)', prismMiniThumb({ dark: eff === 'dark', floating: true, glass: st.liquidGlass, primary })],
          [false, 'Cố định (Docked sát đáy)', prismMiniThumb({ dark: eff === 'dark', docked: true, primary })]
        ].map(([v, lbl, th]) => `<button type="button" class="prism-list-row" onclick="updatePrismSetting('floatingNavigationBar',${v})">
          <div class="flex items-center gap-3 min-w-0">${th}<span class="text-sm font-bold">${lbl}</span></div>
          ${st.floatingNavigationBar === v ? checkMark : ''}
        </button>`).join('')}
      </div>
    </div>

    <!-- 6. Hiệu ứng chuyển tab -->
    <div>
      <div class="prism-section-header"><span><i class="fas fa-wand-magic-sparkles mr-1.5"></i>Hiệu ứng chuyển tab</span></div>
      <div class="prism-list-group">
        ${[
          ['slide', 'Trượt (Slide 300ms)', prismMiniThumb({ dark: eff === 'dark', slideMark: true, primary })],
          ['fade', 'Mờ dần (Fade 220ms)', prismMiniThumb({ dark: eff === 'dark', fadeMark: true, primary })]
        ].map(([k, lbl, th]) => `<button type="button" class="prism-list-row" onclick="updatePrismSetting('tabAnimation','${k}')">
          <div class="flex items-center gap-3 min-w-0">${th}<span class="text-sm font-bold">${lbl}</span></div>
          ${st.tabAnimation === k ? checkMark : ''}
        </button>`).join('')}
      </div>
    </div>

    <!-- 7. Liquid Glass -->
    <div>
      <div class="prism-section-header"><span><i class="fas fa-droplet mr-1.5"></i>Liquid Glass</span></div>
      <div class="prism-list-group">
        ${[
          ['none', 'Không', prismMiniThumb({ dark: eff === 'dark', floating: true, glass: 'none', primary })],
          ['standard', 'Tiêu chuẩn', prismMiniThumb({ dark: eff === 'dark', floating: true, glass: 'standard', primary })],
          ['ultra', 'Siêu mượt', prismMiniThumb({ dark: eff === 'dark', floating: true, glass: 'ultra', primary })]
        ].map(([k, lbl, th]) => `<button type="button" class="prism-list-row" onclick="updatePrismSetting('liquidGlass','${k}')">
          <div class="flex items-center gap-3 min-w-0">${th}<span class="text-sm font-bold">${lbl}</span></div>
          ${st.liquidGlass === k ? checkMark : ''}
        </button>`).join('')}
      </div>
    </div>

    <!-- 8. Phông chữ -->
    <div>
      <div class="prism-section-header"><span><i class="fas fa-font mr-1.5"></i>Phông chữ</span></div>
      <div class="prism-list-group">
        ${PRISM_FONT_OPTIONS.map(f => `<button type="button" class="prism-list-row" onclick="updatePrismSetting('fontFamily',${f.id ? `'${f.id}'` : 'null'})">
          <div class="flex items-center gap-3 min-w-0">
            <span class="w-9 h-9 rounded-xl flex items-center justify-center font-black text-sm shrink-0" style="background:var(--surface-inset);font-family:${f.stack}">Aa</span>
            <span class="text-sm font-bold truncate" style="font-family:${f.stack}">${esc(f.label)}</span>
          </div>
          ${(st.fontFamily || '') === f.id ? checkMark : ''}
        </button>`).join('')}
      </div>
    </div>

    <!-- 9. Cỡ chữ (Text Scale 80% - 140%) -->
    <div>
      <div class="prism-section-header">
        <span><i class="fas fa-text-height mr-1.5"></i>Cỡ chữ</span>
        ${st.textScale.enable && st.textScale.scale !== 1 ? `<button type="button" onclick="resetPrismTextScale()" class="px-2.5 py-1 rounded-full text-[11px] font-extrabold" style="background:var(--prism-primary-tint);color:var(--prism-primary)">Reset</button>` : ''}
      </div>
      <div class="prism-list-group p-4 space-y-3">
        <div class="grid grid-cols-2 gap-1 p-1 rounded-2xl" style="background:var(--surface-block)">
          <button type="button" onclick="setPrismTextScaleEnabled(false)" class="py-2 rounded-xl text-xs font-extrabold transition" style="${!st.textScale.enable ? 'background:var(--prism-primary);color:var(--prism-on-primary)' : 'color:var(--on-surface-muted)'}">Theo hệ thống</button>
          <button type="button" onclick="setPrismTextScaleEnabled(true)" class="py-2 rounded-xl text-xs font-extrabold transition" style="${st.textScale.enable ? 'background:var(--prism-primary);color:var(--prism-on-primary)' : 'color:var(--on-surface-muted)'}">Tùy chỉnh</button>
        </div>
        <div class="flex items-center justify-between gap-3 p-3 rounded-2xl" style="background:var(--surface-block)">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="text-xl font-black" style="font-family:${esc(curFont.stack)}">Aa</span>
            <span class="text-xs font-semibold truncate">VPN Trinh Hg Admin — ${scalePct}%</span>
          </div>
          <span class="px-2.5 py-1 rounded-full text-[11px] font-black tabular-nums shrink-0" style="background:var(--surface-inset)">${scalePct}%</span>
        </div>
        <div class="prism-no-scale flex items-center gap-3 px-1">
          <span class="text-xs font-bold">A</span>
          <input type="range" min="0.8" max="1.4" step="0.05" value="${st.textScale.enable ? st.textScale.scale : 1}" ${!st.textScale.enable ? 'disabled' : ''} oninput="setPrismTextScaleValue(this.value)" class="flex-1 accent-[var(--prism-primary)] cursor-pointer disabled:opacity-40">
          <span class="text-lg font-black">A</span>
        </div>
      </div>
    </div>
  </div></div>`;
}

export function setPrismPreviewTab(idx) {
  prismPreviewTab = idx;
  renderPrismThemeSettings();
}

function hslToHex(h, s, l) {
  s /= 100;
  l /= 100;
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [0, 8, 4].map(n => Math.round(255 * f(n)).toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function renderPrismColorSheet() {
  const body = $('prismColorSheetBody');
  if (!body) return;
  const hex = /^#[0-9a-f]{6}$/i.test(prismSheetDraftHex) ? prismSheetDraftHex.toUpperCase() : PRISM_DEFAULT_SEED;
  const gridPalette = [
    '#4F46E5', '#007AFF', '#5856D6', '#AF52DE', '#CB30E0', '#FF2D55',
    '#FF383C', '#FF8D28', '#FFCC00', '#34C759', '#00C7BE', '#8E8E93'
  ];
  body.innerHTML = `
    <div class="flex items-center justify-between">
      <h3 class="text-base font-black">${prismSheetEditIndex >= 0 ? 'Chỉnh sửa màu chủ đề' : 'Thêm màu chủ đề'}</h3>
      <button type="button" onclick="closeAdminModal('mPrismColorSheet')" class="w-8 h-8 rounded-full flex items-center justify-center" style="background:var(--surface-block)"><i class="fas fa-times text-xs"></i></button>
    </div>
    <div class="grid grid-cols-2 gap-3 p-3 rounded-2xl" style="background:var(--surface-block)">
      <div class="rounded-xl p-2.5 text-center space-y-1.5" style="background:#f8fafc;color:#0f172a">
        <div class="text-[10px] font-bold opacity-70">Light</div>
        <div class="h-6 rounded-full mx-auto w-20 flex items-center justify-center text-[10px] font-black" style="background:${hex};color:${prismColorLuminance(hex) > 0.64 ? '#18181b' : '#fff'}">Button</div>
      </div>
      <div class="rounded-xl p-2.5 text-center space-y-1.5" style="background:#111113;color:#f5f5f7">
        <div class="text-[10px] font-bold opacity-70">Dark</div>
        <div class="h-6 rounded-full mx-auto w-20 flex items-center justify-center text-[10px] font-black" style="background:${hex};color:${prismColorLuminance(hex) > 0.64 ? '#18181b' : '#fff'}">Button</div>
      </div>
    </div>
    <div class="flex items-center gap-2">
      <input type="color" value="${hex}" oninput="prismUpdateSheetHex(this.value)" class="w-11 h-10 rounded-xl cursor-pointer border-0 p-0">
      <input id="prismHexInput" type="text" maxlength="7" value="${hex}" oninput="if(/^#[0-9a-f]{6}$/i.test(this.value.trim())) prismUpdateSheetHex(this.value.trim())" class="flex-1 p-2.5 font-mono text-xs font-black uppercase rounded-xl">
    </div>
    <div class="grid grid-cols-3 gap-1 p-1 rounded-2xl" style="background:var(--surface-block)">
      ${[['grid', 'Lưới màu'], ['spectrum', 'Quang phổ'], ['sliders', 'Thanh trượt']].map(([m, lb]) => `<button type="button" onclick="prismSetColorSheetMode('${m}')" class="py-1.5 rounded-xl text-xs font-bold" style="${prismSheetMode === m ? 'background:var(--prism-primary);color:var(--prism-on-primary)' : 'color:var(--on-surface-muted)'}">${lb}</button>`).join('')}
    </div>
    ${prismSheetMode === 'grid' ? `<div class="grid grid-cols-6 gap-2 py-1">${gridPalette.map(c => `<button type="button" onclick="prismUpdateSheetHex('${c}')" class="w-10 h-10 rounded-xl mx-auto" style="background:${c};outline:${c === hex ? '2px solid var(--prism-primary)' : 'none'};outline-offset:2px"></button>`).join('')}</div>` : prismSheetMode === 'spectrum' ? `<div class="grid grid-cols-8 gap-1 py-1">${Array.from({ length: 24 }, (_, idx) => { const c = hslToHex((idx % 8) * 45, 85, 38 + Math.floor(idx / 8) * 14); return `<button type="button" onclick="prismUpdateSheetHex('${c}')" class="h-8 rounded-lg" style="background:${c}"></button>`; }).join('')}</div>` : `<div class="space-y-2 text-xs">
      <label class="block font-bold">Hue <input id="prismHueRange" type="range" min="0" max="355" value="210" oninput="prismUpdateFromHsl()" class="w-full"></label>
      <label class="block font-bold">Saturation <input id="prismSatRange" type="range" min="20" max="100" value="90" oninput="prismUpdateFromHsl()" class="w-full"></label>
      <label class="block font-bold">Lightness <input id="prismLitRange" type="range" min="30" max="70" value="50" oninput="prismUpdateFromHsl()" class="w-full"></label>
    </div>`}
    <div class="flex gap-2 pt-2">
      ${prismSheetEditIndex >= 0 ? `<button type="button" onclick="deletePrismCustomColor(${prismSheetEditIndex})" class="px-4 py-2.5 rounded-xl text-xs font-bold text-white" style="background:var(--prism-destructive)">Xóa</button>` : ''}
      <button type="button" onclick="savePrismCustomColor()" class="flex-1 py-2.5 rounded-xl text-xs font-black" style="background:var(--prism-primary);color:var(--prism-on-primary)">Áp dụng màu</button>
    </div>
  `;
}

export function openPrismColorSheet(editIdx = -1) {
  const st = loadPrismTheme();
  prismSheetEditIndex = editIdx;
  prismSheetDraftHex = editIdx >= 0 && st.primaryColors[editIdx] ? st.primaryColors[editIdx] : (st.primaryColor || PRISM_DEFAULT_SEED);
  renderPrismColorSheet();
  $('mPrismColorSheet')?.classList.remove('hidden');
  if (typeof navCallbacks.pushAdminModalState === 'function') navCallbacks.pushAdminModalState('mPrismColorSheet');
}

export function prismSetColorSheetMode(mode) {
  prismSheetMode = mode;
  renderPrismColorSheet();
}

export function prismUpdateSheetHex(hex) {
  prismSheetDraftHex = String(hex || PRISM_DEFAULT_SEED).toUpperCase();
  renderPrismColorSheet();
}

export function prismUpdateFromHsl() {
  const h = Number($('prismHueRange')?.value || 210);
  const s = Number($('prismSatRange')?.value || 90);
  const l = Number($('prismLitRange')?.value || 50);
  prismSheetDraftHex = hslToHex(h, s, l);
  if ($('prismHexInput')) $('prismHexInput').value = prismSheetDraftHex;
}

export function savePrismCustomColor() {
  const hex = /^#[0-9a-f]{6}$/i.test(prismSheetDraftHex) ? prismSheetDraftHex.toUpperCase() : PRISM_DEFAULT_SEED;
  const st = loadPrismTheme();
  const list = [...st.primaryColors];
  if (prismSheetEditIndex >= 0 && prismSheetEditIndex < list.length) {
    list[prismSheetEditIndex] = hex;
  } else if (!list.includes(hex)) {
    list.push(hex);
  }
  if (typeof navCallbacks.closeAdminModal === 'function') navCallbacks.closeAdminModal('mPrismColorSheet');
  setTimeout(() => savePrismTheme({ primaryColors: list, primaryColor: hex }), 180);
}

export function deletePrismCustomColor(idx) {
  const st = loadPrismTheme();
  if (st.primaryColors.length <= 1) return toast('Phải giữ lại ít nhất 1 màu trong bảng màu!', 'warn');
  const removed = st.primaryColors[idx];
  const nextList = st.primaryColors.filter((_, i) => i !== idx);
  if (typeof navCallbacks.closeAdminModal === 'function') navCallbacks.closeAdminModal('mPrismColorSheet');
  setTimeout(() => savePrismTheme({
    primaryColors: nextList,
    primaryColor: st.primaryColor === removed ? null : st.primaryColor
  }), 180);
}

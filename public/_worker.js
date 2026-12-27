const WORKER_API_ORIGIN = "https://vpntrinhhg3worker.lucastanora.workers.dev";
const CANONICAL_ORIGIN = "https://vpntrinhhg3.pages.dev";

const SITE_MARKDOWN = `# VPN Trinh Hg — Dịch Vụ VPN Tốc Độ Cao & Đa Nền Tảng

Website chính thức: ${CANONICAL_ORIGIN}/
Tài liệu hướng dẫn (AI-friendly): ${CANONICAL_ORIGIN}/llms.txt
Sitemap: ${CANONICAL_ORIGIN}/sitemap.xml

## Giới thiệu
VPN Trinh Hg cung cấp hạ tầng VPN tối ưu hóa cho mạng di động 4G/5G và Wi-Fi tại Việt Nam, Trung Quốc và quốc tế. Tối ưu đường truyền xem TikTok, Facebook, YouTube và lướt web tốc độ cao. Hỗ trợ đa nền tảng: iOS, Android, Windows, macOS qua Shadowrocket, Clash, v2rayN.

## Gói cước mở bán
- Gói 1 tháng (100GB / 1 thiết bị): 54,000 VND
- Gói 1 tháng (500GB / 3 thiết bị): 63,000 VND
- Gói 1 tháng (1000GB / Không giới hạn thiết bị): 72,000 VND
- Gói Cao Cấp (3000GB / Không giới hạn thiết bị): 144,000 VND
- Gói 1 Năm (1000GB/tháng): 756,000 VND
- Gói Dung Lượng Vĩnh Viễn: từ 359,000 VND

## Kênh liên hệ hỗ trợ
- Zalo: 0917678211
- Telegram: @hoaian57
- Facebook: https://www.facebook.com/trinh.hg.57
`;

function escHtml(s) {
  return String(s || "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[m]));
}

function toSlugWorker(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "bai-viet";
}

function stripTagsText(html, maxLen = 155) {
  const txt = String(html || "")
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!txt || txt.length <= maxLen) return txt;
  return txt.slice(0, maxLen - 1).trimEnd() + "…";
}

async function fetchPublicConfigEdge() {
  try {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const t = ctrl ? setTimeout(() => ctrl.abort(), 1500) : null;
    const res = await fetch(`${WORKER_API_ORIGIN}/api/public/config`, {
      headers: { Accept: "application/json" },
      ...(ctrl ? { signal: ctrl.signal } : {})
    });
    if (t) clearTimeout(t);
    if (!res || !res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

function isSearchCrawler(request) {
  const ua = String(request?.headers?.get("User-Agent") || "");
  return /Googlebot|Bingbot|Slurp|DuckDuckBot|Baiduspider|YandexBot|facebookexternalhit|Twitterbot|Zalo|TelegramBot|GPTBot|ClaudeBot|ChatGPT-User|PerplexityBot/i.test(ua);
}

function collectGuideTabs(cfg) {
  const raw = cfg && cfg.guides;
  if (!raw || typeof raw !== "object") return [];
  const tabs = Array.isArray(raw.__tabs) && raw.__tabs.length
    ? raw.__tabs
    : [
        { id: "android", name: "Android" },
        { id: "ios", name: "iOS" },
        { id: "windows", name: "Windows" },
        { id: "macos", name: "macOS" }
      ];
  return tabs.map((t) => {
    const id = String(t.id || t.name || "android");
    const artObj = raw._articles && typeof raw._articles === "object" ? raw._articles : null;
    const fromArticles = artObj && Array.isArray(artObj[id]) ? artObj[id] : null;
    const rawList = fromArticles || (Array.isArray(raw[id]) ? raw[id].filter((a) => a && (typeof a.name === "string" || typeof a.slug === "string" || typeof a.html === "string")) : []);
    const arts = rawList.filter((a) => a && a.visible !== false && a.hidden !== true && (a.name || a.slug || a.html));
    return { id, name: String(t.name || id), articles: arts };
  });
}

function buildDynamicSitemapXml(cfg) {
  const urls = [
    { loc: `${CANONICAL_ORIGIN}/`, changefreq: "daily", priority: "1.0" },
    { loc: `${CANONICAL_ORIGIN}/portal/guide`, changefreq: "weekly", priority: "0.9" }
  ];
  const tabs = collectGuideTabs(cfg);
  const seen = new Set(urls.map((u) => u.loc));
  for (const tab of tabs) {
    const catUrl = `${CANONICAL_ORIGIN}/portal/guide/${encodeURIComponent(tab.id)}`;
    if (!seen.has(catUrl)) {
      seen.add(catUrl);
      urls.push({ loc: catUrl, changefreq: "weekly", priority: "0.8" });
    }
    for (const art of tab.articles) {
      const sl = String(art.slug || toSlugWorker(art.name));
      const artUrl = `${CANONICAL_ORIGIN}/portal/guide/${encodeURIComponent(tab.id)}/${encodeURIComponent(sl)}`;
      if (!seen.has(artUrl)) {
        seen.add(artUrl);
        urls.push({ loc: artUrl, changefreq: "weekly", priority: "0.8" });
      }
    }
  }
  ["terms", "disclaimer", "refund"].forEach((p) => {
    const u = `${CANONICAL_ORIGIN}/policy/${p}`;
    if (!seen.has(u)) {
      seen.add(u);
      urls.push({ loc: u, changefreq: "monthly", priority: "0.5" });
    }
  });
  const llmsUrl = `${CANONICAL_ORIGIN}/llms.txt`;
  if (!seen.has(llmsUrl)) urls.push({ loc: llmsUrl, changefreq: "weekly", priority: "0.7" });

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url>\n    <loc>${escHtml(u.loc)}</loc>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`)
    .join("\n")}\n</urlset>\n`;
}

function replaceSeoMetaTags(html, { title, description, canonicalUrl, robots = "index, follow", ogType = "website", extraJsonLd = null }) {
  let out = html;
  if (title) {
    out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escHtml(title)}</title>`);
    out = out.replace(/(<meta[^>]+property=["']og:title["'][^>]+content=["'])[^"']*(["'])/i, `$1${escHtml(title)}$2`);
    out = out.replace(/(<meta[^>]+name=["']twitter:title["'][^>]+content=["'])[^"']*(["'])/i, `$1${escHtml(title)}$2`);
  }
  if (description) {
    out = out.replace(/(<meta[^>]+name=["']description["'][^>]+content=["'])[^"']*(["'])/i, `$1${escHtml(description)}$2`);
    out = out.replace(/(<meta[^>]+property=["']og:description["'][^>]+content=["'])[^"']*(["'])/i, `$1${escHtml(description)}$2`);
    out = out.replace(/(<meta[^>]+name=["']twitter:description["'][^>]+content=["'])[^"']*(["'])/i, `$1${escHtml(description)}$2`);
  }
  if (canonicalUrl) {
    out = out.replace(/(<link[^>]+rel=["']canonical["'][^>]+href=["'])[^"']*(["'])/i, `$1${escHtml(canonicalUrl)}$2`);
    out = out.replace(/(<meta[^>]+property=["']og:url["'][^>]+content=["'])[^"']*(["'])/i, `$1${escHtml(canonicalUrl)}$2`);
  }
  if (ogType) {
    out = out.replace(/(<meta[^>]+property=["']og:type["'][^>]+content=["'])[^"']*(["'])/i, `$1${escHtml(ogType)}$2`);
  }
  if (robots) {
    if (/<meta[^>]+name=["']robots["']/i.test(out)) {
      out = out.replace(/(<meta[^>]+name=["']robots["'][^>]+content=["'])[^"']*(["'])/i, `$1${escHtml(robots)}$2`);
    } else {
      out = out.replace(/<\/head>/i, `  <meta name="robots" content="${escHtml(robots)}">\n  </head>`);
    }
  }
  if (extraJsonLd) {
    const jsonStr = JSON.stringify(extraJsonLd).replace(/</g, "\\u003c");
    out = out.replace(/<\/head>/i, `  <script type="application/ld+json">${jsonStr}</script>\n  </head>`);
  }
  return out;
}

function stripElementById(html, id) {
  const openRe = new RegExp(`<div\\b[^>]*id=["']${id}["'][^>]*>`, "i");
  const m = openRe.exec(html);
  if (!m) return html;
  const start = m.index;
  const tagRe = /<\/?div\b[^>]*>/gi;
  tagRe.lastIndex = start;
  let depth = 0;
  let end = -1;
  let tok;
  while ((tok = tagRe.exec(html)) !== null) {
    if (tok[0].startsWith("</")) depth--;
    else depth++;
    if (depth === 0) {
      end = tok.index + tok[0].length;
      break;
    }
  }
  if (end === -1) return html;
  return html.slice(0, start) + html.slice(end);
}

function demoteStoreHeroH1(html) {
  return html
    .replace(/<h1([^>]*id=["']storeHeroTitle["'][^>]*)>([\s\S]*?)<\/h1>/i, `<h2$1>$2</h2>`)
    .replace(/<h2([^>]*id=["']storeHeroSubtitle["'][^>]*)>([\s\S]*?)<\/h2>/i, `<p$1>$2</p>`);
}

function activateOnlyView(html, activeViewId) {
  let out = html;
  ["view-portal", "view-store", "view-policy", "view-notfound"].forEach((vid) => {
    const re = new RegExp(`(<div[^>]+id=["']${vid}["'][^>]+class=["'])([^"']*)(["'])`, "i");
    out = out.replace(re, (_, p1, cls, p3) => {
      const cleaned = cls.replace(/\bactive\b/g, "").replace(/\s+/g, " ").trim();
      return p1 + (vid === activeViewId ? `${cleaned} active` : cleaned) + p3;
    });
  });
  return out;
}

function injectRouteHtml(html, pathname, cfg, stripHiddenViews = false) {
  if (pathname.startsWith("/portal/order/")) {
    return replaceSeoMetaTags(html, {
      title: "Cổng Đơn Hàng – VPNTrinhHg",
      description: "Tra cứu thông tin gói VPN và Link Subscription trên VPNTrinhHg.",
      canonicalUrl: `${CANONICAL_ORIGIN}${pathname}`,
      robots: "noindex, nofollow"
    });
  }

  const cleanPath = pathname.replace(/\/+$/, "") || "/";

  // Trang chính sách (/policy, /policy/:type)
  const policyMatch = cleanPath.match(/^\/policy(?:\/(terms|disclaimer|refund))?$/i);
  if (policyMatch) {
    const sec = (policyMatch[1] || "terms").toLowerCase();
    const titles = {
      terms: "Điều khoản sử dụng – Chính sách VPNTrinhHg",
      disclaimer: "Miễn trừ trách nhiệm – Chính sách VPNTrinhHg",
      refund: "Quy định hoàn tiền – Chính sách VPNTrinhHg"
    };
    const ft = (cfg && cfg.footer) || {};
    let out = activateOnlyView(demoteStoreHeroH1(html), "view-policy");
    if (stripHiddenViews) {
      out = stripElementById(stripElementById(out, "view-store"), "view-portal");
    }
    out = out.replace(/<h2([^>]*id=["']policyPageTitle["'][^>]*)>([\s\S]*?)<\/h2>/i, `<h1$1>$2</h1>`);
    if (ft.terms) out = out.replace(/(<div[^>]+id=["']policyBodyTerms["'][^>]*>)[\s\S]*?<\/div>/i, `$1<p class="whitespace-pre-line leading-relaxed">${escHtml(ft.terms)}</p></div>`);
    if (ft.disclaimer) out = out.replace(/(<div[^>]+id=["']policyBodyDisclaimer["'][^>]*>)[\s\S]*?<\/div>/i, `$1<p class="whitespace-pre-line leading-relaxed">${escHtml(ft.disclaimer)}</p></div>`);
    if (ft.refund) out = out.replace(/(<div[^>]+id=["']policyBodyRefund["'][^>]*>)[\s\S]*?<\/div>/i, `$1<p class="whitespace-pre-line leading-relaxed">${escHtml(ft.refund)}</p></div>`);
    return replaceSeoMetaTags(out, {
      title: titles[sec] || "Chính Sách & Pháp Lý – VPNTrinhHg",
      description: "Điều khoản sử dụng, miễn trừ trách nhiệm và quy định hoàn tiền chính thức của dịch vụ VPNTrinhHg.",
      canonicalUrl: `${CANONICAL_ORIGIN}/policy/${sec}`
    });
  }

  // Trang hướng dẫn (/portal/guide, /portal/guide/:cat, /portal/guide/:cat/:slug, /guide...)
  const guideMatch = cleanPath.match(/^\/(?:portal\/)?guide(?:\/([^/]+))?(?:\/([^/]+))?$/i);
  if (guideMatch) {
    const cat = guideMatch[1] ? decodeURIComponent(guideMatch[1]) : "";
    const slug = guideMatch[2] ? decodeURIComponent(guideMatch[2]) : "";
    const tabs = collectGuideTabs(cfg);
    let out = activateOnlyView(demoteStoreHeroH1(html), "view-portal");
    if (stripHiddenViews) {
      out = stripElementById(stripElementById(out, "view-store"), "view-policy");
    }
    out = out.replace(/(<div[^>]+id=["']p-home["'][^>]+class=["'])([^"']*)(["'])/i, (_, p1, cls, p3) => p1 + cls.replace(/\bactive\b/g, "").trim() + p3);
    out = out.replace(/(<div[^>]+id=["']p-guide["'][^>]+class=["'])([^"']*)(["'])/i, (_, p1, cls, p3) => p1 + cls.replace(/\bactive\b/g, "").trim() + " active" + p3);

    if (slug) {
      let art = null;
      let foundTab = cat;
      const targetTab = tabs.find((t) => t.id.toLowerCase() === cat.toLowerCase());
      if (targetTab) {
        art = targetTab.articles.find((a) => String(a.slug || toSlugWorker(a.name)).toLowerCase() === slug.toLowerCase());
      }
      if (!art) {
        for (const t of tabs) {
          const hit = t.articles.find((a) => String(a.slug || toSlugWorker(a.name)).toLowerCase() === slug.toLowerCase());
          if (hit) {
            art = hit;
            foundTab = t.id;
            break;
          }
        }
      }
      const artTitle = art ? `${art.name} – Hướng dẫn VPNTrinhHg` : "Hướng dẫn cài đặt VPN – VPNTrinhHg";
      const safeBody = art && typeof art.html === "string" ? art.html.replace(/<script[\s\S]*?<\/script>/gi, "") : "";
      const artDesc = stripTagsText(safeBody) || `Hướng dẫn chi tiết cài đặt và sử dụng VPNTrinhHg trên ${foundTab || "thiết bị"}.`;
      const canonicalUrl = `${CANONICAL_ORIGIN}/portal/guide/${encodeURIComponent(foundTab || "android")}/${encodeURIComponent(slug)}`;

      out = out.replace(/(<div[^>]+id=["']guideCategoryList["'][^>]+class=["'])([^"']*)(["'])/i, (_, p1, cls, p3) => p1 + cls + " hidden" + p3);
      out = out.replace(/(<div[^>]+id=["']guideDetailView["'][^>]+class=["'])([^"']*)(["'])/i, (_, p1, cls, p3) => p1 + cls.replace(/\bhidden\b/g, "").trim() + p3);
      out = out.replace(/<h2([^>]*id=["']guideDetailTitle["'][^>]*)>([\s\S]*?)<\/h2>/i, `<h1$1>${escHtml(art ? art.name : "Hướng dẫn cài đặt VPN")}</h1>`);
      if (safeBody) {
        out = out.replace(/(<div[^>]+id=["']guideText["'][^>]*>)<\/div>/i, `$1${safeBody}</div>`);
      }

      const breadcrumbLd = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
          { "@type": "ListItem", "position": 1, "name": "Trang chủ", "item": `${CANONICAL_ORIGIN}/` },
          { "@type": "ListItem", "position": 2, "name": "Hướng dẫn", "item": `${CANONICAL_ORIGIN}/portal/guide` },
          { "@type": "ListItem", "position": 3, "name": art ? art.name : slug, "item": canonicalUrl }
        ]
      };
      return replaceSeoMetaTags(out, {
        title: artTitle,
        description: artDesc,
        canonicalUrl,
        ogType: "article",
        extraJsonLd: breadcrumbLd
      });
    }

    // Trang danh sách hướng dẫn (/portal/guide hoặc /portal/guide/:cat)
    out = out.replace(/<h2([^>]*id=["']guideListHeading["'][^>]*)>([\s\S]*?)<\/h2>/i, `<h1$1>$2</h1>`);
    if (tabs.length) {
      const listHtml = tabs
        .filter((t) => t.articles.length && (!cat || t.id.toLowerCase() === cat.toLowerCase()))
        .map((t) => `<div class="mb-6"><h3>${escHtml(t.name)}</h3><ul>${t.articles.map((a) => {
          const sl = String(a.slug || toSlugWorker(a.name));
          return `<li><a href="/portal/guide/${encodeURIComponent(t.id)}/${encodeURIComponent(sl)}">${escHtml(a.name || "Bài viết")}</a></li>`;
        }).join("")}</ul></div>`)
        .join("");
      if (listHtml) {
        out = out.replace(/(<div[^>]+id=["']guideCategoriesContainer["'][^>]*>)<\/div>/i, `$1${listHtml}</div>`);
      }
    }
    const catCanonical = cat ? `${CANONICAL_ORIGIN}/portal/guide/${encodeURIComponent(cat)}` : `${CANONICAL_ORIGIN}/portal/guide`;
    return replaceSeoMetaTags(out, {
      title: cat ? `Hướng dẫn cài đặt VPN cho ${cat.toUpperCase()} – VPNTrinhHg` : "Hướng dẫn cài đặt VPN iOS, Android, Windows, macOS – VPNTrinhHg",
      description: `Hướng dẫn cài đặt và nhập Link Sub VPNTrinhHg cho ${cat ? cat.toUpperCase() : "đa thiết bị"} qua Shadowrocket, Hiddify, FlClash, Karing, v2rayN.`,
      canonicalUrl: catCanonical
    });
  }

  return html;
}

const NOT_FOUND_HTML = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>404 – Không tìm thấy trang | VPNTrinhHg</title>
  <meta name="description" content="Đường dẫn không tồn tại trên hệ thống VPNTrinhHg.">
  <meta name="robots" content="noindex, nofollow">
  <link rel="icon" href="/favicon.ico" sizes="any">
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;margin:0">
  <main style="max-width:480px;width:100%;background:#fff;border:1px solid #e2e8f0;border-radius:24px;padding:32px;text-align:center;box-shadow:0 10px 30px rgba(15,23,42,.06)">
    <div style="font-size:48px;font-weight:900;color:#4f46e5;line-height:1">404</div>
    <h1 style="font-size:22px;margin:12px 0 8px">Không tìm thấy trang</h1>
    <p style="font-size:14px;color:#475569;line-height:1.6;margin:0 0 20px">Đường dẫn bạn truy cập không tồn tại hoặc đã được di chuyển.</p>
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
      <a href="/" style="background:#4f46e5;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:10px 18px;border-radius:12px">Về trang chủ</a>
      <a href="/portal/guide" style="background:#f1f5f9;color:#1e293b;text-decoration:none;font-weight:700;font-size:14px;padding:10px 18px;border-radius:12px">Xem hướng dẫn</a>
    </div>
  </main>
</body>
</html>`;

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);

      // 1. Chuyển hướng URL rút gọn /DH... sang URL Portal chuẩn /portal/order/DH... (bảo toàn query string)
      const shortOrderMatch = url.pathname.match(/^\/(DH[A-Za-z0-9_-]{6,25})(\/.*)?$/i);
      if (shortOrderMatch) {
        const newPath = `/portal/order/${shortOrderMatch[1]}${shortOrderMatch[2] || ""}`;
        const dest = new URL(newPath, request.url);
        dest.search = url.search;
        return Response.redirect(dest.toString(), 302);
      }
      // 2. Dynamic PWA Manifest theo đúng đường dẫn đơn hàng khi cài từ Portal
      if (url.pathname === "/manifest.json") {
        const orderId = url.searchParams.get("order");
        const cleanOid = orderId ? orderId.trim().toUpperCase().replace(/[-_.\s]/g, "") : "";
        const testParam = url.searchParams.get("test");
        const testQuery = testParam === "1" ? "?test=1" : (testParam === "0" ? "?test=0" : "");
        if (cleanOid && /^DH[A-Z0-9]{6,20}$/i.test(cleanOid)) {
          const manifest = {
            name: `VPNTrinhHg - Đơn ${cleanOid}`,
            short_name: cleanOid,
            start_url: `/portal/order/${cleanOid}${testQuery}`,
            scope: "/",
            display: "standalone",
            background_color: "#ffffff",
            theme_color: "#ffffff",
            icons: [{
              src: "/icon-192.png",
              sizes: "192x192",
              type: "image/png",
              purpose: "any maskable"
            }, {
              src: "/icon-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any maskable"
            }]
          };
          return new Response(JSON.stringify(manifest), {
            status: 200,
            headers: {
              "Content-Type": "application/manifest+json; charset=utf-8",
              "Cache-Control": "public, max-age=0, must-revalidate"
            }
          });
        }
      }

      // 2.1. Dedicated VietQR Gateway cùng Origin (BIDV VA qua TinoPay, fallback img.vietqr.io)
      if (url.pathname === "/api/vietqr-image") {
        const amount = parseInt(url.searchParams.get("amount") || "0", 10);
        const addInfo = (url.searchParams.get("addInfo") || url.searchParams.get("memo") || "").trim().slice(0, 50);
        const bank = String((env && env.VIETQR_BANK) || "BIDV").trim();
        const bankSlug = bank.toLowerCase();
        const accNum = String((env && env.VIETQR_ACC_NUM) || "963988TOCLYR").trim();
        const accName = String((env && env.VIETQR_ACC_NAME) || "TRINH THI XUAN HUONG").trim();

        // Hỗ trợ mã đơn (DH...) lẫn chuỗi chữ số/khoảng trắng hợp lệ
        const isAllowedMemo = /^(?:DH[A-Za-z0-9_-]{4,25}|[A-Za-z0-9][A-Za-z0-9 ]{0,38}[A-Za-z0-9])$/i.test(addInfo);
        if (!amount || amount < 1000 || !addInfo || !isAllowedMemo) {
          return new Response("Invalid transaction parameters", { status: 400 });
        }

        const candidateUrls = [
          `https://img.vietqr.io/image/${encodeURIComponent(bankSlug)}-${encodeURIComponent(accNum)}-compact.png?amount=${amount}&addInfo=${encodeURIComponent(addInfo)}&accountName=${encodeURIComponent(accName)}`,
          `https://api.tino.vn/vietqr/img?bank=${encodeURIComponent(bank)}&acc=${encodeURIComponent(accNum)}&template=compact&amount=${amount}&des=${encodeURIComponent(addInfo)}&fullacc=true&holder=${encodeURIComponent(accName)}`
        ];
        const allowedHosts = ["api.tino.vn", "img.vietqr.io", "vietqr.io", "api.vietqr.io"];
        let lastErr = "Failed to fetch VietQR image";
        let lastStatus = 502;

        for (const targetUrl of candidateUrls) {
          try {
            let fetchUrl = targetUrl;
            let imgRes = await fetch(fetchUrl, {
              redirect: "manual",
              headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) VPNTrinhHg/1.0"
              }
            });

            // Xử lý an toàn khi upstream trả 301/302 Redirect: kiểm tra chặt chẽ hostname đích
            if ([301, 302, 307, 308].includes(imgRes.status)) {
              const loc = imgRes.headers.get("Location");
              if (!loc) {
                lastErr = "Redirect without Location";
                lastStatus = 502;
                continue;
              }
              const nextUrl = new URL(loc, fetchUrl);
              if (!allowedHosts.includes(nextUrl.hostname.toLowerCase())) {
                lastErr = "Redirect host not allowed";
                lastStatus = 403;
                continue;
              }
              fetchUrl = nextUrl.toString();
              imgRes = await fetch(fetchUrl, {
                headers: {
                  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) VPNTrinhHg/1.0"
                }
              });
            }

            if (!imgRes.ok) {
              lastErr = `Failed to fetch VietQR image (${imgRes.status})`;
              lastStatus = 502;
              continue;
            }

            const contentType = imgRes.headers.get("content-type") || "image/png";
            if (!contentType.startsWith("image/")) {
              lastErr = "Invalid image content type";
              lastStatus = 502;
              continue;
            }

            return new Response(imgRes.body, {
              status: 200,
              headers: {
                "Content-Type": contentType,
                "Access-Control-Allow-Origin": "*",
                "Cache-Control": "public, max-age=3600"
              }
            });
          } catch (err) {
            lastErr = "QR Gateway error: " + (err && err.message ? err.message : err);
            lastStatus = 502;
          }
        }

        return new Response(lastErr, { status: lastStatus });
      }

      // 2.2. QR tĩnh Alipay & Weixin (ưu tiên asset tĩnh nội bộ, fallback an toàn sang ảnh gốc)
      if (url.pathname === "/assets/qr/alipay.jpg" || url.pathname === "/assets/qr/weixin.jpg") {
        const assetRes = await env.ASSETS.fetch(request).catch(() => null);
        const assetCt = (assetRes && assetRes.headers && assetRes.headers.get("content-type")) || "";
        if (assetRes && assetRes.ok && assetCt.startsWith("image/")) {
          const newHeaders = new Headers(assetRes.headers);
          newHeaders.set("Access-Control-Allow-Origin", "*");
          newHeaders.set("Cache-Control", "public, max-age=86400");
          return new Response(assetRes.body, {
            status: assetRes.status,
            statusText: assetRes.statusText,
            headers: newHeaders
          });
        }

        const isAli = url.pathname.includes("alipay");
        const fallbackUrl = isAli ? "https://i.pinimg.com/736x/44/57/9d/44579dfb5241614ddc897a21ce34e233.jpg" : "https://i.pinimg.com/736x/28/b2/95/28b29577c6229ec943e8e13afe241db3.jpg";

        try {
          const imgRes = await fetch(fallbackUrl, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) VPNTrinhHg/1.0"
            }
          });
          if (!imgRes.ok) return new Response("Failed to fetch static QR", { status: 502 });
          const contentType = imgRes.headers.get("content-type") || "image/jpeg";
          if (!contentType.startsWith("image/")) {
            return new Response("Invalid image content type from fallback", { status: 502 });
          }
          return new Response(imgRes.body, {
            status: 200,
            headers: {
              "Content-Type": contentType,
              "Access-Control-Allow-Origin": "*",
              "Cache-Control": "public, max-age=86400"
            }
          });
        } catch (e) {
          return new Response("Static QR fetch error", { status: 502 });
        }
      }

      // Markdown Content Negotiation cho AI Agents trên trang chủ
      if ((url.pathname === "/" || url.pathname === "/index.html") && request.headers.get("Accept")?.includes("text/markdown")) {
        return new Response(SITE_MARKDOWN, {
          status: 200,
          headers: {
            "Content-Type": "text/markdown; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
            "Vary": "Accept"
          }
        });
      }

      // Sitemap XML động từ danh sách bài viết hướng dẫn trong KV (fallback về file tĩnh nếu lỗi)
      if (url.pathname === "/sitemap.xml") {
        const cfg = await fetchPublicConfigEdge();
        if (cfg && cfg.guides) {
          return new Response(buildDynamicSitemapXml(cfg), {
            status: 200,
            headers: {
              "Content-Type": "application/xml; charset=utf-8",
              "Cache-Control": "public, max-age=600"
            }
          });
        }
        return env.ASSETS.fetch(request);
      }

      // Xử lý 404 thật (HTML + Markdown) cho các đường dẫn không tồn tại để tránh Soft 404
      const cleanPathNoTrail = url.pathname.replace(/\/+$/, "") || "/";
      const isSpaHtmlRoute = cleanPathNoTrail === "/portal" || url.pathname.startsWith("/portal/") || cleanPathNoTrail === "/guide" || url.pathname.startsWith("/guide/") || cleanPathNoTrail === "/policy" || url.pathname.startsWith("/policy/") || cleanPathNoTrail === "/packages" || url.pathname.startsWith("/packages/");
      const isKnownRoute = url.pathname === "/" || url.pathname === "/index.html" || url.pathname === "/admin" || url.pathname === "/admin.html" || url.pathname.match(/^\/DH[A-Za-z0-9_-]+/i) || isSpaHtmlRoute || url.pathname.startsWith("/api") || url.pathname.match(/^\/v[1-8]/) || url.pathname.startsWith("/qr") || url.pathname.startsWith("/assets/") || url.pathname.startsWith("/src/") || url.pathname === "/robots.txt" || url.pathname === "/sitemap.xml" || url.pathname === "/llms.txt" || url.pathname === "/manifest.json" || url.pathname === "/manifestadmin.json" || url.pathname === "/icon-192.png" || url.pathname === "/icon-512.png" || url.pathname === "/favicon.ico" || url.pathname === "/og-cover.png" || url.pathname.includes(".");

      if (!isKnownRoute) {
        if (request.headers.get("Accept")?.includes("text/markdown")) {
          const notFoundMd = `# 404 - Tài nguyên không tồn tại / Resource Not Found\n\nĐường dẫn \`${url.pathname}\` không tồn tại trên hệ thống VPNTrinhHg.\n\n- Trang chủ: ${CANONICAL_ORIGIN}/\n- Tài liệu AI: ${CANONICAL_ORIGIN}/llms.txt\n- Sơ đồ website: ${CANONICAL_ORIGIN}/sitemap.xml\n`;
          return new Response(notFoundMd, {
            status: 404,
            headers: { "Content-Type": "text/markdown; charset=utf-8", "Vary": "Accept" }
          });
        }
        const nfAsset = await env.ASSETS.fetch(new Request(new URL("/404.html", url.origin))).catch(() => null);
        if (nfAsset && nfAsset.ok && (nfAsset.headers.get("content-type") || "").includes("text/html")) {
          const nfText = await nfAsset.text();
          if (!nfText.includes('id="view-store"')) {
            return new Response(nfText, {
              status: 404,
              headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" }
            });
          }
        }
        return new Response(NOT_FOUND_HTML, {
          status: 404,
          headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" }
        });
      }

      // Nếu là Link Sub hoặc API -> Chuyển hướng ngầm sang Worker API
      if (url.pathname.match(/^\/v[1-8]/) || url.pathname.startsWith("/api") || url.pathname.startsWith("/qr")) {
        const workerOriginUrl = new URL(WORKER_API_ORIGIN);
        const workerUrl = new URL(request.url);
        workerUrl.protocol = workerOriginUrl.protocol;
        workerUrl.hostname = workerOriginUrl.hostname;
        workerUrl.port = workerOriginUrl.port;
        const init = { method: request.method, headers: request.headers };
        if (request.method !== "GET" && request.method !== "HEAD") {
          init.body = request.body;
        }

        // Tăng cường cho /api/public/config để tự động đồng bộ Flash Sale & Coupon từ Kho Packages
        if (url.pathname === "/api/public/config" && request.method === "GET") {
          const [cfgRes, pkgRes] = await Promise.all([fetch(new Request(workerUrl.toString(), init)), fetch(new Request(`${WORKER_API_ORIGIN}/api/packages`, { headers: request.headers, cache: "no-store" })).catch(() => null)]);
          if (cfgRes && cfgRes.ok) {
            try {
              const cfgData = await cfgRes.json();
              if (pkgRes && pkgRes.ok) {
                const pkgData = await pkgRes.json();
                if (pkgData.flashSale && !cfgData.flashSale) cfgData.flashSale = pkgData.flashSale;
                if (Array.isArray(pkgData.coupons) && !cfgData.coupons) cfgData.coupons = pkgData.coupons;
                if (pkgData.couponEnabled !== undefined && cfgData.couponEnabled === undefined) cfgData.couponEnabled = pkgData.couponEnabled;
                if (Array.isArray(pkgData.giftRules) && (!cfgData.giftRules || !cfgData.giftRules.length)) cfgData.giftRules = pkgData.giftRules;
              }
              return new Response(JSON.stringify(cfgData), {
                status: 200,
                headers: {
                  "Content-Type": "application/json; charset=utf-8",
                  "Access-Control-Allow-Origin": "*",
                  "Cache-Control": "no-store, no-cache, must-revalidate"
                }
              });
            } catch (e) {
              return fetch(new Request(workerUrl.toString(), init));
            }
          }
        }

        return fetch(new Request(workerUrl.toString(), init));
      }

      // Edge HTML Injection + ép SPA fallback về /index.html trên mọi SPA route (tránh Cloudflare Pages tự trả 404.html)
      const isGuideOrPolicy = /^\/(?:portal\/)?guide(?:\/|$)/i.test(url.pathname) || /^\/policy(?:\/|$)/i.test(url.pathname);
      const assetReq = isSpaHtmlRoute ? new Request(new URL("/index.html", url.origin), { headers: request.headers }) : request;
      const assetRes = await env.ASSETS.fetch(assetReq);
      const assetCt = (assetRes && assetRes.headers && assetRes.headers.get("content-type")) || "";
      const needsSeoInject = isGuideOrPolicy || url.pathname.startsWith("/portal/order/");
      if (needsSeoInject && assetRes && assetRes.ok && assetCt.includes("text/html")) {
        const rawHtml = await assetRes.text();
        if (rawHtml.includes("</head>")) {
          const cfg = isGuideOrPolicy ? await fetchPublicConfigEdge() : null;
          const injected = injectRouteHtml(rawHtml, url.pathname, cfg, isSearchCrawler(request));
          const nextHeaders = new Headers(assetRes.headers);
          nextHeaders.set("Content-Type", "text/html; charset=utf-8");
          if (url.pathname.startsWith("/portal/order/")) {
            nextHeaders.set("X-Robots-Tag", "noindex, nofollow");
          }
          return new Response(injected, { status: assetRes.status, headers: nextHeaders });
        }
        return new Response(rawHtml, { status: assetRes.status, headers: assetRes.headers });
      }

      return assetRes;
    } catch (err) {
      return env.ASSETS.fetch(request);
    }
  }
};

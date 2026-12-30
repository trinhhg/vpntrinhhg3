# v2.4 - Full Singbox/Hiddify Config khớp sát config gốc + Batch Push,kitty
"""
update_sub.py — VPN Trinh Hg
GitHub Actions: Chạy 1 lần/ngày lúc 00:00 UTC
So sánh với config gốc Hiddify: selector, urltest, direct, block, dns-out,
inbounds (mixed+tun), route rules đầy đủ, experimental cache+clash_api
"""

import os, requests, base64, urllib.parse, re, datetime, yaml, json, sys, time, asyncio, hashlib, socket, ssl

WORKER_DOMAIN  = "https://vpntrinhhg3worker.lucastanora.workers.dev"
API_LINKS      = f"{WORKER_DOMAIN}/api/links"
API_BATCH_PUSH = f"{WORKER_DOMAIN}/api/push_data_batch"

INFO_NODES = [
    "🌐 Website: vpntrinhhg.pages.dev",
    "📞 Zalo hỗ trợ: 0917678211",
]
INFO_SKIP_KW = ["剩余流量", "距离下次重置", "套餐到期", "官网", "kitty.fo"]
INFO_VLESS_PREFIX = "vless://00000000-0000-0000-0000-000000000000@127.0.0.1:1?type=tcp&security=tls&sni=vpntrinhhg.pages.dev#"
ISP_DROP_KEYWORDS = ["CUCM", "CMCU", "CTCUCM", "CTCU"]

KITTY_COUNTRY_MAP = [
    ("United States", "美国", "🇺🇸"),
    ("Malaysia", "马来西亚", "🇲🇾"),
    ("Singapore", "新加坡", "🇸🇬"),
    ("Japan", "日本", "🇯🇵"),
    ("Korea", "韩国", "🇰🇷"),
    ("Netherlands", "荷兰", "🇳🇱"),
    ("United Kingdom", "英国", "🇬🇧"),
    ("Hong Kong", "香港", "🇭🇰"),
    ("Hongkong", "香港", "🇭🇰"),
    ("Taiwan", "台湾", "🇹🇼"),
    ("Germany", "德国", "🇩🇪")
]

# ── 3 BỘ DNS CLASH ĐỘC LẬP TƯỜNG MINH 100% (CHUẨN GỐC TỪ FILE CẤU HÌNH) ───────
LIANGXIN_DNS_CLASH = """\
dns:
    enable: true
    prefer-h3: false
    ipv6: true
    ipv6-timeout: 100
    use-hosts: true
    use-system-hosts: true
    respect-rules: true
    nameserver: [223.5.5.5, 119.29.29.29, 114.114.114.114]
    fallback: [1.1.1.1, 8.8.8.8]
    fallback-filter: { geoip: true, geoip-code: CN, ipcidr: [240.0.0.0/4], domain: [+.google.com, +.facebook.com, +.youtube.com], geosite: [gfw] }
    fallback-lazy-query: false
    enhanced-mode: fake-ip
    fake-ip-range: 198.18.0.1/16
    fake-ip-filter: [dns.msftnsci.com, www.msftnsci.com, www.msftconnecttest.com]
    fake-ip-filter-mode: blacklist
    fake-ip-ttl: 1
    default-nameserver: [223.5.5.5, 119.29.29.29, 114.114.114.114]
    proxy-server-nameserver: [223.5.5.5, 119.29.29.29, 114.114.114.114]"""

DJJC_DNS_CLASH = """\
dns:
    enable: true
    prefer-h3: false
    ipv6: true
    ipv6-timeout: 100
    use-hosts: true
    use-system-hosts: true
    respect-rules: true
    nameserver: [223.5.5.5, 119.29.29.29, 114.114.114.114]
    fallback: [1.1.1.1, 8.8.8.8]
    fallback-filter: { geoip: true, geoip-code: CN, ipcidr: [240.0.0.0/4], domain: [+.google.com, +.facebook.com, +.youtube.com], geosite: [gfw] }
    fallback-lazy-query: false
    enhanced-mode: fake-ip
    fake-ip-range: 198.18.0.1/16
    fake-ip-filter: [dns.msftnsci.com, www.msftnsci.com, www.msftconnecttest.com]
    fake-ip-filter-mode: blacklist
    fake-ip-ttl: 1
    default-nameserver: [223.5.5.5, 119.29.29.29, 114.114.114.114]
    proxy-server-nameserver: [223.5.5.5, 119.29.29.29, 114.114.114.114]"""

COMBO_DNS_CLASH = """\
dns:
    enable: true
    prefer-h3: false
    ipv6: true
    ipv6-timeout: 100
    use-hosts: true
    use-system-hosts: true
    respect-rules: true
    nameserver: [223.5.5.5, 119.29.29.29, 114.114.114.114]
    fallback: [1.1.1.1, 8.8.8.8]
    fallback-filter: { geoip: true, geoip-code: CN, ipcidr: [240.0.0.0/4], domain: [+.google.com, +.facebook.com, +.youtube.com], geosite: [gfw] }
    fallback-lazy-query: false
    enhanced-mode: fake-ip
    fake-ip-range: 198.18.0.1/16
    fake-ip-filter: [dns.msftnsci.com, www.msftnsci.com, www.msftconnecttest.com]
    fake-ip-filter-mode: blacklist
    fake-ip-ttl: 1
    default-nameserver: [223.5.5.5, 119.29.29.29, 114.114.114.114]
    proxy-server-nameserver: [223.5.5.5, 119.29.29.29, 114.114.114.114]"""

KITTY_DNS_CLASH = """\
dns:
  enable: true
  prefer-h3: false
  ipv6: false
  ipv6-timeout: 100
  use-hosts: true
  use-system-hosts: false
  respect-rules: true
  default-nameserver:
    - 223.5.5.5
    - 119.29.29.29
  proxy-server-nameserver:
    - https://dns.alidns.com/dns-query
    - https://doh.pub/dns-query
    - 223.5.5.5
    - 119.29.29.29
  direct-nameserver:
    - https://doh.pub/dns-query
    - https://dns.alidns.com/dns-query
    - 223.5.5.5
    - 119.29.29.29
  nameserver:
    - https://dns.alidns.com/dns-query
    - https://doh.pub/dns-query
    - 223.5.5.5
    - 119.29.29.29
  fallback:
    - https://dns.cloudflare.com/dns-query
    - https://dns.google/dns-query
    - 1.1.1.1
    - 8.8.8.8
  fallback-filter:
    geoip: true
    geoip-code: "CN"
    ipcidr:
      - 240.0.0.0/4
    domain:
      - "+.google.com"
      - "+.facebook.com"
      - "+.youtube.com"
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  fake-ip-filter:
    - "*.lan"
    - "*.local"
    - "*.direct"
    - "*.localhost"
    - "time.*.com"
    - "ntp.*.com"
    - "time.*.gov"
    - "time.*.apple.com"
    - "time.windows.com"
    - "time.nist.gov"
    - "+.pool.ntp.org"
    - "*.msftconnecttest.com"
    - "*.msftncsi.com"
    - "localhost.ptlogin2.qq.com"
    - "*.cmpassport.com"
    - "*.mcdn.bilivideo.cn"
    - "*.battlenet.com.cn"
    - "+.wotgame.cn"
    - "+.wggames.cn"
    - "+.wowsgame.cn"
    - "id6.me"
    - "lens.l.google.com"
    - "captive.apple.com"
    - "connectivitycheck.gstatic.com"
  fake-ip-filter-mode: blacklist
  fake-ip-ttl: 1
  cache-algorithm: arc
  cache-max-size: 0"""

KITTY_RULES = [
    # 1. DNS Proxy & Domain nguồn/node của Kitty
    "IP-CIDR,1.1.1.1/32,VPN Trinh Hg,no-resolve",
    "IP-CIDR,8.8.8.8/32,VPN Trinh Hg,no-resolve",
    "DOMAIN,dns.google,VPN Trinh Hg",
    "DOMAIN,dns.cloudflare.com,VPN Trinh Hg",
    "DOMAIN,m1.tohno-1.top,DIRECT",
    "DOMAIN-SUFFIX,tohno-1.top,DIRECT",
    "DOMAIN,m1.tohno-2.top,DIRECT",
    "DOMAIN-SUFFIX,tohno-2.top,DIRECT",
    "DOMAIN-SUFFIX,oh-node.com,DIRECT",
    "DST-PORT,123,DIRECT",
    # 2. Mạng nội bộ Private
    "IP-CIDR,127.0.0.0/8,DIRECT,no-resolve",
    "IP-CIDR,10.0.0.0/8,DIRECT,no-resolve",
    "IP-CIDR,172.16.0.0/12,DIRECT,no-resolve",
    "IP-CIDR,192.168.0.0/16,DIRECT,no-resolve",
    "IP-CIDR,100.64.0.0/10,DIRECT,no-resolve",
    "IP-CIDR,169.254.0.0/16,DIRECT,no-resolve",
    "IP-CIDR6,::1/128,DIRECT,no-resolve",
    "IP-CIDR6,fc00::/7,DIRECT,no-resolve",
    "IP-CIDR6,fe80::/10,DIRECT,no-resolve",
    # 3. Chặn quảng cáo & Telemetry (từ awavenue-ads & category-ads-all)
    "DOMAIN-SUFFIX,trace.qq.com,REJECT",
    "DOMAIN-SUFFIX,beacon.qq.com,REJECT",
    "DOMAIN-SUFFIX,report.qq.com,REJECT",
    "DOMAIN-SUFFIX,pingtas.qq.com,REJECT",
    "DOMAIN-SUFFIX,pingtcss.qq.com,REJECT",
    "DOMAIN-SUFFIX,stats.g.qq.com,REJECT",
    "DOMAIN-SUFFIX,isdspeed.qq.com,REJECT",
    "DOMAIN-SUFFIX,tp.linksgo.qq.com,REJECT",
    "DOMAIN-SUFFIX,webpush.wx.qq.com,REJECT",
    "DOMAIN-SUFFIX,mi.gdt.qq.com,REJECT",
    "DOMAIN-SUFFIX,t.gdt.qq.com,REJECT",
    "DOMAIN-SUFFIX,e.qq.com,REJECT",
    "DOMAIN-SUFFIX,l.qq.com,REJECT",
    "DOMAIN-SUFFIX,btrace.qq.com,REJECT",
    "DOMAIN-SUFFIX,gdt.qq.com,REJECT",
    "DOMAIN-SUFFIX,pgdt.gtimg.cn,REJECT",
    "DOMAIN-SUFFIX,adsmind.gdtimg.com,REJECT",
    "DOMAIN-KEYWORD,admarvel,REJECT",
    "DOMAIN-KEYWORD,admaster,REJECT",
    "DOMAIN-KEYWORD,adsage,REJECT",
    "DOMAIN-KEYWORD,adwords,REJECT",
    "DOMAIN-SUFFIX,doubleclick.net,REJECT",
    "DOMAIN-SUFFIX,appsflyer.com,REJECT",
    # v2.6 — 2026-11-06 21:10 (UTC+7) — Bổ sung đủ domain OverseasAI/MXH quốc tế và GEOIP,CN,DIRECT,no-resolve
    # 4. Trọn bộ AI nước ngoài (giải nén từ overseas-ai.list) -> Đi VPN
    "DOMAIN-SUFFIX,openai.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,chatgpt.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,oaistatic.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,oaiusercontent.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,anthropic.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,claude.ai,VPN Trinh Hg",
    "DOMAIN-SUFFIX,gemini.google.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,bard.google.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,aistudio.google.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,notebooklm.google.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,makersuite.google.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,ai.google.dev,VPN Trinh Hg",
    "DOMAIN-SUFFIX,generativelanguage.googleapis.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,grok.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,x.ai,VPN Trinh Hg",
    "DOMAIN-SUFFIX,midjourney.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,poe.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,cursor.sh,VPN Trinh Hg",
    "DOMAIN-SUFFIX,cursor.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,perplexity.ai,VPN Trinh Hg",
    "DOMAIN-SUFFIX,sora.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,v0.dev,VPN Trinh Hg",
    "DOMAIN-SUFFIX,cohere.ai,VPN Trinh Hg",
    "DOMAIN-SUFFIX,cohere.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,huggingface.co,VPN Trinh Hg",
    "DOMAIN-SUFFIX,openrouter.ai,VPN Trinh Hg",
    "DOMAIN-SUFFIX,groq.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,mistral.ai,VPN Trinh Hg",
    "DOMAIN-SUFFIX,character.ai,VPN Trinh Hg",
    "DOMAIN-SUFFIX,civitai.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,elevenlabs.io,VPN Trinh Hg",
    "DOMAIN-SUFFIX,suno.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,deepseek.com,VPN Trinh Hg",
    "DOMAIN,api.githubcopilot.com,VPN Trinh Hg",
    "DOMAIN,api.jetbrains.ai,VPN Trinh Hg",
    # 5. TikTok & Google (từ tiktok.mrs & google.mrs) -> Đi VPN
    "DOMAIN-SUFFIX,tiktok.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,tiktokcdn.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,tiktokv.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,byteoversea.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,ibytedtos.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,musical.ly,VPN Trinh Hg",
    "DOMAIN-SUFFIX,snssdk.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,google.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,youtube.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,youtu.be,VPN Trinh Hg",
    "DOMAIN-SUFFIX,googlevideo.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,googleapis.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,gstatic.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,googleusercontent.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,g.co,VPN Trinh Hg",
    "DOMAIN-SUFFIX,gmail.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,ggpht.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,ytimg.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,googleapis.cn,VPN Trinh Hg",
    "DOMAIN-SUFFIX,google.cn,VPN Trinh Hg",
    "DOMAIN-SUFFIX,xn--ngstr-lra8j.com,VPN Trinh Hg",
    # 6. Mạng xã hội & nền tảng quốc tế phổ biến -> Đi VPN
    "DOMAIN-KEYWORD,facebook,VPN Trinh Hg",
    "DOMAIN-SUFFIX,fb.me,VPN Trinh Hg",
    "DOMAIN-SUFFIX,fbcdn.net,VPN Trinh Hg",
    "DOMAIN-KEYWORD,twitter,VPN Trinh Hg",
    "DOMAIN-SUFFIX,x.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,t.co,VPN Trinh Hg",
    "DOMAIN-KEYWORD,instagram,VPN Trinh Hg",
    "DOMAIN-SUFFIX,twimg.com,VPN Trinh Hg",
    "DOMAIN-KEYWORD,whatsapp,VPN Trinh Hg",
    "DOMAIN-SUFFIX,whatsapp.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,whatsapp.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,discord.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,discordapp.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,discord.gg,VPN Trinh Hg",
    "DOMAIN-SUFFIX,reddit.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,redd.it,VPN Trinh Hg",
    "DOMAIN-KEYWORD,github,VPN Trinh Hg",
    "DOMAIN-SUFFIX,github.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,githubusercontent.com,VPN Trinh Hg",
    "DOMAIN-KEYWORD,telegram,VPN Trinh Hg",
    "DOMAIN-SUFFIX,t.me,VPN Trinh Hg",
    "DOMAIN-SUFFIX,telegra.ph,VPN Trinh Hg",
    "DOMAIN-SUFFIX,telegram.org,VPN Trinh Hg",
    "IP-CIDR,91.108.4.0/22,VPN Trinh Hg,no-resolve",
    "IP-CIDR,91.108.8.0/21,VPN Trinh Hg,no-resolve",
    "IP-CIDR,91.108.16.0/22,VPN Trinh Hg,no-resolve",
    "IP-CIDR,91.108.56.0/22,VPN Trinh Hg,no-resolve",
    "IP-CIDR,149.154.160.0/20,VPN Trinh Hg,no-resolve",
    "IP-CIDR6,2001:67c:4e8::/48,VPN Trinh Hg,no-resolve",
    "IP-CIDR6,2001:b28:f23d::/48,VPN Trinh Hg,no-resolve",
    "IP-CIDR6,2001:b28:f23f::/48,VPN Trinh Hg,no-resolve",
    "DOMAIN-SUFFIX,netflix.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,netflix.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,nflximg.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,nflxvideo.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,spotify.com,VPN Trinh Hg",
    # 7. Steam CN, Apple CN, Microsoft CN (từ steam@cn, apple-cn, microsoft@cn) -> Đi DIRECT tải max speed
    "DOMAIN-SUFFIX,cm.steampowered.com,DIRECT",
    "DOMAIN-SUFFIX,steamcontent.com,DIRECT",
    "DOMAIN-SUFFIX,steamstatic.com,DIRECT",
    "DOMAIN-SUFFIX,steamchina.com,DIRECT",
    "DOMAIN-SUFFIX,steamserver.net,DIRECT",
    "DOMAIN-SUFFIX,apple.com,DIRECT",
    "DOMAIN-SUFFIX,icloud.com,DIRECT",
    "DOMAIN-SUFFIX,icloud-content.com,DIRECT",
    "DOMAIN-SUFFIX,aaplimg.com,DIRECT",
    "DOMAIN-SUFFIX,cdn-apple.com,DIRECT",
    "DOMAIN-SUFFIX,mzstatic.com,DIRECT",
    "DOMAIN-SUFFIX,apple-dns.net,DIRECT",
    "DOMAIN-SUFFIX,microsoft.com,DIRECT",
    "DOMAIN-SUFFIX,windows.com,DIRECT",
    "DOMAIN-SUFFIX,windowsupdate.com,DIRECT",
    "DOMAIN-SUFFIX,msedge.net,DIRECT",
    "DOMAIN-SUFFIX,office.com,DIRECT",
    "DOMAIN-SUFFIX,office365.com,DIRECT",
    "DOMAIN-KEYWORD,officecdn,DIRECT",
    # 8. Nội địa Trung Quốc & Việt Nam -> Đi DIRECT
    "DOMAIN-SUFFIX,cn,DIRECT",
    "DOMAIN-KEYWORD,-cn,DIRECT",
    "DOMAIN-SUFFIX,126.com,DIRECT",
    "DOMAIN-SUFFIX,163.com,DIRECT",
    "DOMAIN-SUFFIX,baidu.com,DIRECT",
    "DOMAIN-SUFFIX,bilibili.com,DIRECT",
    "DOMAIN-SUFFIX,qq.com,DIRECT",
    "DOMAIN-SUFFIX,taobao.com,DIRECT",
    "DOMAIN-SUFFIX,weibo.com,DIRECT",
    "DOMAIN-SUFFIX,zhihu.com,DIRECT",
    "GEOIP,CN,DIRECT,no-resolve",
    # 9. Chốt chặn tất cả các trang quốc tế còn lại -> Đi VPN
    "MATCH,VPN Trinh Hg"
]

# ── 3 BỘ RULES CLASH ĐỘC LẬP TƯỜNG MINH 100% (KHÔNG KẾ THỪA RÚT GỌN) ───────────
LIANGXIN_RULES = [
    "IP-CIDR,1.1.1.1/32,VPN Trinh Hg,no-resolve", "IP-CIDR,8.8.8.8/32,VPN Trinh Hg,no-resolve",
    "DOMAIN-SUFFIX,services.googleapis.cn,VPN Trinh Hg", "DOMAIN-SUFFIX,xn--ngstr-lra8j.com,VPN Trinh Hg",
    "DOMAIN,safebrowsing.urlsec.qq.com,DIRECT", "DOMAIN,safebrowsing.googleapis.com,DIRECT",
    "DOMAIN,developer.apple.com,VPN Trinh Hg", "DOMAIN-SUFFIX,digicert.com,VPN Trinh Hg",
    "DOMAIN,ocsp.apple.com,VPN Trinh Hg", "DOMAIN,ocsp.comodoca.com,VPN Trinh Hg",
    "DOMAIN,ocsp.usertrust.com,VPN Trinh Hg", "DOMAIN,ocsp.sectigo.com,VPN Trinh Hg",
    "DOMAIN,ocsp.verisign.net,VPN Trinh Hg", "DOMAIN-SUFFIX,apple-dns.net,VPN Trinh Hg",
    "DOMAIN,testflight.apple.com,VPN Trinh Hg", "DOMAIN,sandbox.itunes.apple.com,VPN Trinh Hg",
    "DOMAIN,itunes.apple.com,VPN Trinh Hg", "DOMAIN-SUFFIX,apps.apple.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,blobstore.apple.com,VPN Trinh Hg", "DOMAIN,cvws.icloud-content.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,mzstatic.com,DIRECT", "DOMAIN-SUFFIX,itunes.apple.com,DIRECT",
    "DOMAIN-SUFFIX,icloud.com,DIRECT", "DOMAIN-SUFFIX,icloud-content.com,DIRECT",
    "DOMAIN-SUFFIX,me.com,DIRECT", "DOMAIN-SUFFIX,aaplimg.com,DIRECT",
    "DOMAIN-SUFFIX,cdn20.com,DIRECT", "DOMAIN-SUFFIX,cdn-apple.com,DIRECT",
    "DOMAIN-SUFFIX,akadns.net,DIRECT", "DOMAIN-SUFFIX,akamaiedge.net,DIRECT",
    "DOMAIN-SUFFIX,edgekey.net,DIRECT", "DOMAIN-SUFFIX,mwcloudcdn.com,DIRECT",
    "DOMAIN-SUFFIX,mwcname.com,DIRECT", "DOMAIN-SUFFIX,apple.com,DIRECT",
    "DOMAIN-SUFFIX,apple-cloudkit.com,DIRECT", "DOMAIN-SUFFIX,apple-mapkit.com,DIRECT",
    "DOMAIN,cn.bing.com,DIRECT",
    "DOMAIN-SUFFIX,126.com,DIRECT", "DOMAIN-SUFFIX,126.net,DIRECT", "DOMAIN-SUFFIX,127.net,DIRECT",
    "DOMAIN-SUFFIX,163.com,DIRECT", "DOMAIN-SUFFIX,360buyimg.com,DIRECT", "DOMAIN-SUFFIX,36kr.com,DIRECT",
    "DOMAIN-SUFFIX,acfun.tv,DIRECT", "DOMAIN-SUFFIX,air-matters.com,DIRECT", "DOMAIN-SUFFIX,aixifan.com,DIRECT",
    "DOMAIN-KEYWORD,alicdn,DIRECT", "DOMAIN-KEYWORD,alipay,DIRECT", "DOMAIN-KEYWORD,taobao,DIRECT",
    "DOMAIN-SUFFIX,amap.com,DIRECT", "DOMAIN-SUFFIX,autonavi.com,DIRECT", "DOMAIN-KEYWORD,baidu,DIRECT",
    "DOMAIN-SUFFIX,bdimg.com,DIRECT", "DOMAIN-SUFFIX,bdstatic.com,DIRECT",
    "DOMAIN-SUFFIX,bilibili.com,DIRECT", "DOMAIN-SUFFIX,bilivideo.com,DIRECT",
    "DOMAIN-SUFFIX,caiyunapp.com,DIRECT", "DOMAIN-SUFFIX,clouddn.com,DIRECT",
    "DOMAIN-SUFFIX,cnbeta.com,DIRECT", "DOMAIN-SUFFIX,cnbetacdn.com,DIRECT",
    "DOMAIN-SUFFIX,cootekservice.com,DIRECT", "DOMAIN-SUFFIX,csdn.net,DIRECT",
    "DOMAIN-SUFFIX,ctrip.com,DIRECT", "DOMAIN-SUFFIX,dgtle.com,DIRECT",
    "DOMAIN-SUFFIX,dianping.com,DIRECT", "DOMAIN-SUFFIX,douban.com,DIRECT",
    "DOMAIN-SUFFIX,doubanio.com,DIRECT", "DOMAIN-SUFFIX,duokan.com,DIRECT",
    "DOMAIN-SUFFIX,easou.com,DIRECT", "DOMAIN-SUFFIX,ele.me,DIRECT",
    "DOMAIN-SUFFIX,feng.com,DIRECT", "DOMAIN-SUFFIX,fir.im,DIRECT",
    "DOMAIN-SUFFIX,frdic.com,DIRECT", "DOMAIN-SUFFIX,g-cores.com,DIRECT",
    "DOMAIN-SUFFIX,godic.net,DIRECT", "DOMAIN-SUFFIX,gtimg.com,DIRECT",
    "DOMAIN,cdn.hockeyapp.net,DIRECT", "DOMAIN-SUFFIX,hongxiu.com,DIRECT",
    "DOMAIN-SUFFIX,hxcdn.net,DIRECT", "DOMAIN-SUFFIX,iciba.com,DIRECT",
    "DOMAIN-SUFFIX,ifeng.com,DIRECT", "DOMAIN-SUFFIX,ifengimg.com,DIRECT",
    "DOMAIN-SUFFIX,ipip.net,DIRECT", "DOMAIN-SUFFIX,iqiyi.com,DIRECT",
    "DOMAIN-SUFFIX,jd.com,DIRECT", "DOMAIN-SUFFIX,jianshu.com,DIRECT",
    "DOMAIN-SUFFIX,knewone.com,DIRECT", "DOMAIN-SUFFIX,le.com,DIRECT",
    "DOMAIN-SUFFIX,lecloud.com,DIRECT", "DOMAIN-SUFFIX,lemicp.com,DIRECT",
    "DOMAIN-SUFFIX,licdn.com,DIRECT", "DOMAIN-SUFFIX,luoo.net,DIRECT",
    "DOMAIN-SUFFIX,meituan.com,DIRECT", "DOMAIN-SUFFIX,meituan.net,DIRECT",
    "DOMAIN-SUFFIX,mi.com,DIRECT", "DOMAIN-SUFFIX,miaopai.com,DIRECT",
    "DOMAIN-SUFFIX,microsoft.com,DIRECT", "DOMAIN-SUFFIX,microsoftonline.com,DIRECT",
    "DOMAIN-SUFFIX,miui.com,DIRECT", "DOMAIN-SUFFIX,miwifi.com,DIRECT",
    "DOMAIN-SUFFIX,mob.com,DIRECT", "DOMAIN-SUFFIX,netease.com,DIRECT",
    "DOMAIN-SUFFIX,office.com,DIRECT", "DOMAIN-SUFFIX,office365.com,DIRECT",
    "DOMAIN-KEYWORD,officecdn,DIRECT", "DOMAIN-SUFFIX,oschina.net,DIRECT",
    "DOMAIN-SUFFIX,ppsimg.com,DIRECT", "DOMAIN-SUFFIX,pstatp.com,DIRECT",
    "DOMAIN-SUFFIX,qcloud.com,DIRECT", "DOMAIN-SUFFIX,qdaily.com,DIRECT",
    "DOMAIN-SUFFIX,qdmm.com,DIRECT", "DOMAIN-SUFFIX,qhimg.com,DIRECT",
    "DOMAIN-SUFFIX,qhres.com,DIRECT", "DOMAIN-SUFFIX,qidian.com,DIRECT",
    "DOMAIN-SUFFIX,qihucdn.com,DIRECT", "DOMAIN-SUFFIX,qiniu.com,DIRECT",
    "DOMAIN-SUFFIX,qiniucdn.com,DIRECT", "DOMAIN-SUFFIX,qiyipic.com,DIRECT",
    "DOMAIN-SUFFIX,qq.com,DIRECT", "DOMAIN-SUFFIX,qqurl.com,DIRECT",
    "DOMAIN-SUFFIX,rarbg.to,DIRECT", "DOMAIN-SUFFIX,ruguoapp.com,DIRECT",
    "DOMAIN-SUFFIX,segmentfault.com,DIRECT", "DOMAIN-SUFFIX,sinaapp.com,DIRECT",
    "DOMAIN-SUFFIX,smzdm.com,DIRECT", "DOMAIN-SUFFIX,snapdrop.net,DIRECT",
    "DOMAIN-SUFFIX,sogou.com,DIRECT", "DOMAIN-SUFFIX,sogoucdn.com,DIRECT",
    "DOMAIN-SUFFIX,sohu.com,DIRECT", "DOMAIN-SUFFIX,soku.com,DIRECT",
    "DOMAIN-SUFFIX,speedtest.net,DIRECT", "DOMAIN-SUFFIX,sspai.com,DIRECT",
    "DOMAIN-SUFFIX,suning.com,DIRECT", "DOMAIN-SUFFIX,taobao.com,DIRECT",
    "DOMAIN-SUFFIX,tencent.com,DIRECT", "DOMAIN-SUFFIX,tenpay.com,DIRECT",
    "DOMAIN-SUFFIX,tianyancha.com,DIRECT", "DOMAIN-SUFFIX,tmall.com,DIRECT",
    "DOMAIN-SUFFIX,tudou.com,DIRECT", "DOMAIN-SUFFIX,umetrip.com,DIRECT",
    "DOMAIN-SUFFIX,upaiyun.com,DIRECT", "DOMAIN-SUFFIX,upyun.com,DIRECT",
    "DOMAIN-SUFFIX,veryzhun.com,DIRECT", "DOMAIN-SUFFIX,weather.com,DIRECT",
    "DOMAIN-SUFFIX,weibo.com,DIRECT", "DOMAIN-SUFFIX,xiami.com,DIRECT",
    "DOMAIN-SUFFIX,xiami.net,DIRECT", "DOMAIN-SUFFIX,xiaomicp.com,DIRECT",
    "DOMAIN-SUFFIX,ximalaya.com,DIRECT", "DOMAIN-SUFFIX,xmcdn.com,DIRECT",
    "DOMAIN-SUFFIX,xunlei.com,DIRECT", "DOMAIN-SUFFIX,yhd.com,DIRECT",
    "DOMAIN-SUFFIX,yihaodianimg.com,DIRECT", "DOMAIN-SUFFIX,yinxiang.com,DIRECT",
    "DOMAIN-SUFFIX,ykimg.com,DIRECT", "DOMAIN-SUFFIX,youdao.com,DIRECT",
    "DOMAIN-SUFFIX,youku.com,DIRECT", "DOMAIN-SUFFIX,zealer.com,DIRECT",
    "DOMAIN-SUFFIX,zhihu.com,DIRECT", "DOMAIN-SUFFIX,zhimg.com,DIRECT",
    "DOMAIN-SUFFIX,zimuzu.tv,DIRECT", "DOMAIN-SUFFIX,zoho.com,DIRECT",
    "DOMAIN-KEYWORD,amazon,VPN Trinh Hg", "DOMAIN-KEYWORD,google,VPN Trinh Hg",
    "DOMAIN-KEYWORD,gmail,VPN Trinh Hg", "DOMAIN-KEYWORD,youtube,VPN Trinh Hg",
    "DOMAIN-KEYWORD,facebook,VPN Trinh Hg", "DOMAIN-SUFFIX,fb.me,VPN Trinh Hg",
    "DOMAIN-SUFFIX,fbcdn.net,VPN Trinh Hg", "DOMAIN-KEYWORD,twitter,VPN Trinh Hg",
    "DOMAIN-KEYWORD,instagram,VPN Trinh Hg", "DOMAIN-KEYWORD,dropbox,VPN Trinh Hg",
    "DOMAIN-SUFFIX,twimg.com,VPN Trinh Hg", "DOMAIN-KEYWORD,blogspot,VPN Trinh Hg",
    "DOMAIN-SUFFIX,youtu.be,VPN Trinh Hg", "DOMAIN-KEYWORD,whatsapp,VPN Trinh Hg",
    "DOMAIN-SUFFIX,telegra.ph,VPN Trinh Hg", "DOMAIN-SUFFIX,telegram.org,VPN Trinh Hg",
    "DOMAIN-KEYWORD,admarvel,REJECT", "DOMAIN-KEYWORD,admaster,REJECT",
    "DOMAIN-KEYWORD,adsage,REJECT", "DOMAIN-KEYWORD,adsmogo,REJECT",
    "DOMAIN-KEYWORD,adsrvmedia,REJECT", "DOMAIN-KEYWORD,adwords,REJECT",
    "DOMAIN-KEYWORD,adservice,REJECT", "DOMAIN-SUFFIX,appsflyer.com,REJECT",
    "DOMAIN-KEYWORD,domob,REJECT", "DOMAIN-SUFFIX,doubleclick.net,REJECT",
    "DOMAIN-KEYWORD,duomeng,REJECT", "DOMAIN-KEYWORD,dwtrack,REJECT",
    "DOMAIN-KEYWORD,guanggao,REJECT", "DOMAIN-KEYWORD,lianmeng,REJECT",
    "DOMAIN-SUFFIX,mmstat.com,REJECT", "DOMAIN-KEYWORD,mopub,REJECT",
    "DOMAIN-KEYWORD,omgmta,REJECT", "DOMAIN-KEYWORD,openx,REJECT",
    "DOMAIN-KEYWORD,partnerad,REJECT", "DOMAIN-KEYWORD,pingfore,REJECT",
    "DOMAIN-KEYWORD,supersonicads,REJECT", "DOMAIN-KEYWORD,uedas,REJECT",
    "DOMAIN-KEYWORD,umeng,REJECT", "DOMAIN-KEYWORD,usage,REJECT",
    "DOMAIN-SUFFIX,vungle.com,REJECT", "DOMAIN-KEYWORD,wlmonitor,REJECT",
    "DOMAIN-KEYWORD,zjtoolbar,REJECT",
    "DOMAIN-SUFFIX,9to5mac.com,VPN Trinh Hg", "DOMAIN-SUFFIX,abpchina.org,VPN Trinh Hg",
    "DOMAIN-SUFFIX,adblockplus.org,VPN Trinh Hg", "DOMAIN-SUFFIX,adobe.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,akamaized.net,VPN Trinh Hg", "DOMAIN-SUFFIX,android.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,appspot.com,VPN Trinh Hg", "DOMAIN-SUFFIX,archive.org,VPN Trinh Hg",
    "DOMAIN-SUFFIX,awsstatic.com,VPN Trinh Hg", "DOMAIN-SUFFIX,azureedge.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,azurewebsites.net,VPN Trinh Hg", "DOMAIN-SUFFIX,bing.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,bit.ly,VPN Trinh Hg", "DOMAIN-SUFFIX,bitbucket.org,VPN Trinh Hg",
    "DOMAIN-SUFFIX,blogger.com,VPN Trinh Hg", "DOMAIN-SUFFIX,blogspot.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,bloomberg.com,VPN Trinh Hg", "DOMAIN-SUFFIX,box.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,cachefly.net,VPN Trinh Hg", "DOMAIN-SUFFIX,chromium.org,VPN Trinh Hg",
    "DOMAIN-SUFFIX,cloudflare.com,VPN Trinh Hg", "DOMAIN-SUFFIX,cloudfront.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,docker.com,VPN Trinh Hg", "DOMAIN-SUFFIX,dribbble.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,duckduckgo.com,VPN Trinh Hg", "DOMAIN-SUFFIX,evernote.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,fast.com,VPN Trinh Hg", "DOMAIN-SUFFIX,fastly.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,feedly.com,VPN Trinh Hg", "DOMAIN-SUFFIX,firebaseio.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,flickr.com,VPN Trinh Hg", "DOMAIN-SUFFIX,g.co,VPN Trinh Hg",
    "DOMAIN-SUFFIX,ggpht.com,VPN Trinh Hg", "DOMAIN-SUFFIX,git.io,VPN Trinh Hg",
    "DOMAIN-KEYWORD,github,VPN Trinh Hg", "DOMAIN-SUFFIX,golang.org,VPN Trinh Hg",
    "DOMAIN-SUFFIX,goo.gl,VPN Trinh Hg", "DOMAIN-SUFFIX,goodreads.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,gravatar.com,VPN Trinh Hg", "DOMAIN-SUFFIX,gstatic.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,hotmail.com,VPN Trinh Hg", "DOMAIN-SUFFIX,imgur.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,instapaper.com,VPN Trinh Hg", "DOMAIN-SUFFIX,linkedin.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,live.com,VPN Trinh Hg", "DOMAIN-SUFFIX,live.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,medium.com,VPN Trinh Hg", "DOMAIN-SUFFIX,mega.nz,VPN Trinh Hg",
    "DOMAIN-SUFFIX,microsofttranslator.com,VPN Trinh Hg", "DOMAIN-SUFFIX,msedge.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,onedrive.com,VPN Trinh Hg", "DOMAIN-SUFFIX,onenote.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,openvpn.net,VPN Trinh Hg", "DOMAIN-SUFFIX,outlook.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,pinterest.com,VPN Trinh Hg", "DOMAIN-SUFFIX,pixiv.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,playstation.com,VPN Trinh Hg", "DOMAIN-SUFFIX,playstation.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,shadowsocks.org,VPN Trinh Hg", "DOMAIN-SUFFIX,skype.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,soundcloud.com,VPN Trinh Hg", "DOMAIN-SUFFIX,sourceforge.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,spotify.com,VPN Trinh Hg", "DOMAIN-SUFFIX,stackoverflow.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,steamcommunity.com,VPN Trinh Hg", "DOMAIN-SUFFIX,techcrunch.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,theverge.com,VPN Trinh Hg", "DOMAIN-SUFFIX,todoist.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,trello.com,VPN Trinh Hg", "DOMAIN-SUFFIX,tumblr.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,twitch.tv,VPN Trinh Hg", "DOMAIN-SUFFIX,v2ex.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,vimeo.com,VPN Trinh Hg", "DOMAIN-SUFFIX,vultr.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,w.org,VPN Trinh Hg", "DOMAIN-SUFFIX,wikipedia.org,VPN Trinh Hg",
    "DOMAIN-SUFFIX,windows.com,VPN Trinh Hg", "DOMAIN-SUFFIX,windows.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,wordpress.com,VPN Trinh Hg", "DOMAIN-SUFFIX,wsj.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,yahoo.com,VPN Trinh Hg", "DOMAIN-SUFFIX,ytimg.com,VPN Trinh Hg",
    "IP-CIDR,91.108.4.0/22,VPN Trinh Hg,no-resolve", "IP-CIDR,91.108.8.0/21,VPN Trinh Hg,no-resolve",
    "IP-CIDR,91.108.16.0/22,VPN Trinh Hg,no-resolve", "IP-CIDR,91.108.56.0/22,VPN Trinh Hg,no-resolve",
    "IP-CIDR,149.154.160.0/20,VPN Trinh Hg,no-resolve",
    "IP-CIDR6,2001:67c:4e8::/48,VPN Trinh Hg,no-resolve",
    "IP-CIDR6,2001:b28:f23d::/48,VPN Trinh Hg,no-resolve",
    "IP-CIDR6,2001:b28:f23f::/48,VPN Trinh Hg,no-resolve",
    "DOMAIN,injections.adguard.org,DIRECT", "DOMAIN,local.adguard.org,DIRECT",
    # v2.6 — 2026-11-06 21:10 (UTC+7) — Đồng bộ IP-CIDR 17.0.0.0/8 và 3 rule đầu của DJJC_RULES khớp YAML gốc
    "DOMAIN-SUFFIX,local,DIRECT", "IP-CIDR,127.0.0.0/8,DIRECT",
    "IP-CIDR,172.16.0.0/12,DIRECT", "IP-CIDR,192.168.0.0/16,DIRECT",
    "IP-CIDR,10.0.0.0/8,DIRECT", "IP-CIDR,17.0.0.0/8,DIRECT",
    "IP-CIDR,100.64.0.0/10,DIRECT", "IP-CIDR,224.0.0.0/4,DIRECT",
    "IP-CIDR6,fe80::/10,DIRECT", "DOMAIN-SUFFIX,cn,DIRECT",
    "DOMAIN-KEYWORD,-cn,DIRECT", "GEOIP,CN,DIRECT", "MATCH,VPN Trinh Hg"
]

DJJC_RULES = [
    "IP-CIDR,1.1.1.1/32,VPN Trinh Hg,no-resolve", "IP-CIDR,8.8.8.8/32,VPN Trinh Hg,no-resolve",
    "DOMAIN,dns.google,VPN Trinh Hg", "DOMAIN,dns.cloudflare.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,services.googleapis.cn,VPN Trinh Hg", "DOMAIN-SUFFIX,xn--ngstr-lra8j.com,VPN Trinh Hg",
    "DOMAIN,safebrowsing.urlsec.qq.com,DIRECT", "DOMAIN,safebrowsing.googleapis.com,DIRECT",
    "DOMAIN,developer.apple.com,VPN Trinh Hg", "DOMAIN-SUFFIX,digicert.com,VPN Trinh Hg",
    "DOMAIN,ocsp.apple.com,VPN Trinh Hg", "DOMAIN,ocsp.comodoca.com,VPN Trinh Hg",
    "DOMAIN,ocsp.usertrust.com,VPN Trinh Hg", "DOMAIN,ocsp.sectigo.com,VPN Trinh Hg",
    "DOMAIN,ocsp.verisign.net,VPN Trinh Hg", "DOMAIN-SUFFIX,apple-dns.net,VPN Trinh Hg",
    "DOMAIN,testflight.apple.com,VPN Trinh Hg", "DOMAIN,sandbox.itunes.apple.com,VPN Trinh Hg",
    "DOMAIN,itunes.apple.com,VPN Trinh Hg", "DOMAIN-SUFFIX,apps.apple.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,blobstore.apple.com,VPN Trinh Hg", "DOMAIN,cvws.icloud-content.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,mzstatic.com,DIRECT", "DOMAIN-SUFFIX,itunes.apple.com,DIRECT",
    "DOMAIN-SUFFIX,icloud.com,DIRECT", "DOMAIN-SUFFIX,icloud-content.com,DIRECT",
    "DOMAIN-SUFFIX,me.com,DIRECT", "DOMAIN-SUFFIX,aaplimg.com,DIRECT",
    "DOMAIN-SUFFIX,cdn20.com,DIRECT", "DOMAIN-SUFFIX,cdn-apple.com,DIRECT",
    "DOMAIN-SUFFIX,akadns.net,DIRECT", "DOMAIN-SUFFIX,akamaiedge.net,DIRECT",
    "DOMAIN-SUFFIX,edgekey.net,DIRECT", "DOMAIN-SUFFIX,mwcloudcdn.com,DIRECT",
    "DOMAIN-SUFFIX,mwcname.com,DIRECT", "DOMAIN-SUFFIX,apple.com,DIRECT",
    "DOMAIN-SUFFIX,apple-cloudkit.com,DIRECT", "DOMAIN-SUFFIX,apple-mapkit.com,DIRECT",
    "DOMAIN,cn.bing.com,DIRECT",
    "DOMAIN-SUFFIX,126.com,DIRECT", "DOMAIN-SUFFIX,126.net,DIRECT", "DOMAIN-SUFFIX,127.net,DIRECT",
    "DOMAIN-SUFFIX,163.com,DIRECT", "DOMAIN-SUFFIX,360buyimg.com,DIRECT", "DOMAIN-SUFFIX,36kr.com,DIRECT",
    "DOMAIN-SUFFIX,acfun.tv,DIRECT", "DOMAIN-SUFFIX,air-matters.com,DIRECT", "DOMAIN-SUFFIX,aixifan.com,DIRECT",
    "DOMAIN-KEYWORD,alicdn,DIRECT", "DOMAIN-KEYWORD,alipay,DIRECT", "DOMAIN-KEYWORD,taobao,DIRECT",
    "DOMAIN-SUFFIX,amap.com,DIRECT", "DOMAIN-SUFFIX,autonavi.com,DIRECT", "DOMAIN-KEYWORD,baidu,DIRECT",
    "DOMAIN-SUFFIX,bdimg.com,DIRECT", "DOMAIN-SUFFIX,bdstatic.com,DIRECT",
    "DOMAIN-SUFFIX,bilibili.com,DIRECT", "DOMAIN-SUFFIX,bilivideo.com,DIRECT",
    "DOMAIN-SUFFIX,caiyunapp.com,DIRECT", "DOMAIN-SUFFIX,clouddn.com,DIRECT",
    "DOMAIN-SUFFIX,cnbeta.com,DIRECT", "DOMAIN-SUFFIX,cnbetacdn.com,DIRECT",
    "DOMAIN-SUFFIX,cootekservice.com,DIRECT", "DOMAIN-SUFFIX,csdn.net,DIRECT",
    "DOMAIN-SUFFIX,ctrip.com,DIRECT", "DOMAIN-SUFFIX,dgtle.com,DIRECT",
    "DOMAIN-SUFFIX,dianping.com,DIRECT", "DOMAIN-SUFFIX,douban.com,DIRECT",
    "DOMAIN-SUFFIX,doubanio.com,DIRECT", "DOMAIN-SUFFIX,duokan.com,DIRECT",
    "DOMAIN-SUFFIX,easou.com,DIRECT", "DOMAIN-SUFFIX,ele.me,DIRECT",
    "DOMAIN-SUFFIX,feng.com,DIRECT", "DOMAIN-SUFFIX,fir.im,DIRECT",
    "DOMAIN-SUFFIX,frdic.com,DIRECT", "DOMAIN-SUFFIX,g-cores.com,DIRECT",
    "DOMAIN-SUFFIX,godic.net,DIRECT", "DOMAIN-SUFFIX,gtimg.com,DIRECT",
    "DOMAIN,cdn.hockeyapp.net,DIRECT", "DOMAIN-SUFFIX,hongxiu.com,DIRECT",
    "DOMAIN-SUFFIX,hxcdn.net,DIRECT", "DOMAIN-SUFFIX,iciba.com,DIRECT",
    "DOMAIN-SUFFIX,ifeng.com,DIRECT", "DOMAIN-SUFFIX,ifengimg.com,DIRECT",
    "DOMAIN-SUFFIX,ipip.net,DIRECT", "DOMAIN-SUFFIX,iqiyi.com,DIRECT",
    "DOMAIN-SUFFIX,jd.com,DIRECT", "DOMAIN-SUFFIX,jianshu.com,DIRECT",
    "DOMAIN-SUFFIX,knewone.com,DIRECT", "DOMAIN-SUFFIX,le.com,DIRECT",
    "DOMAIN-SUFFIX,lecloud.com,DIRECT", "DOMAIN-SUFFIX,lemicp.com,DIRECT",
    "DOMAIN-SUFFIX,licdn.com,DIRECT", "DOMAIN-SUFFIX,luoo.net,DIRECT",
    "DOMAIN-SUFFIX,meituan.com,DIRECT", "DOMAIN-SUFFIX,meituan.net,DIRECT",
    "DOMAIN-SUFFIX,mi.com,DIRECT", "DOMAIN-SUFFIX,miaopai.com,DIRECT",
    "DOMAIN-SUFFIX,microsoft.com,DIRECT", "DOMAIN-SUFFIX,microsoftonline.com,DIRECT",
    "DOMAIN-SUFFIX,miui.com,DIRECT", "DOMAIN-SUFFIX,miwifi.com,DIRECT",
    "DOMAIN-SUFFIX,mob.com,DIRECT", "DOMAIN-SUFFIX,netease.com,DIRECT",
    "DOMAIN-SUFFIX,office.com,DIRECT", "DOMAIN-SUFFIX,office365.com,DIRECT",
    "DOMAIN-KEYWORD,officecdn,DIRECT", "DOMAIN-SUFFIX,oschina.net,DIRECT",
    "DOMAIN-SUFFIX,ppsimg.com,DIRECT", "DOMAIN-SUFFIX,pstatp.com,DIRECT",
    "DOMAIN-SUFFIX,qcloud.com,DIRECT", "DOMAIN-SUFFIX,qdaily.com,DIRECT",
    "DOMAIN-SUFFIX,qdmm.com,DIRECT", "DOMAIN-SUFFIX,qhimg.com,DIRECT",
    "DOMAIN-SUFFIX,qhres.com,DIRECT", "DOMAIN-SUFFIX,qidian.com,DIRECT",
    "DOMAIN-SUFFIX,qihucdn.com,DIRECT", "DOMAIN-SUFFIX,qiniu.com,DIRECT",
    "DOMAIN-SUFFIX,qiniucdn.com,DIRECT", "DOMAIN-SUFFIX,qiyipic.com,DIRECT",
    "DOMAIN-SUFFIX,qq.com,DIRECT", "DOMAIN-SUFFIX,qqurl.com,DIRECT",
    "DOMAIN-SUFFIX,rarbg.to,DIRECT", "DOMAIN-SUFFIX,ruguoapp.com,DIRECT",
    "DOMAIN-SUFFIX,segmentfault.com,DIRECT", "DOMAIN-SUFFIX,sinaapp.com,DIRECT",
    "DOMAIN-SUFFIX,smzdm.com,DIRECT", "DOMAIN-SUFFIX,snapdrop.net,DIRECT",
    "DOMAIN-SUFFIX,sogou.com,DIRECT", "DOMAIN-SUFFIX,sogoucdn.com,DIRECT",
    "DOMAIN-SUFFIX,sohu.com,DIRECT", "DOMAIN-SUFFIX,soku.com,DIRECT",
    "DOMAIN-SUFFIX,speedtest.net,DIRECT", "DOMAIN-SUFFIX,sspai.com,DIRECT",
    "DOMAIN-SUFFIX,suning.com,DIRECT", "DOMAIN-SUFFIX,taobao.com,DIRECT",
    "DOMAIN-SUFFIX,tencent.com,DIRECT", "DOMAIN-SUFFIX,tenpay.com,DIRECT",
    "DOMAIN-SUFFIX,tianyancha.com,DIRECT", "DOMAIN-SUFFIX,tmall.com,DIRECT",
    "DOMAIN-SUFFIX,tudou.com,DIRECT", "DOMAIN-SUFFIX,umetrip.com,DIRECT",
    "DOMAIN-SUFFIX,upaiyun.com,DIRECT", "DOMAIN-SUFFIX,upyun.com,DIRECT",
    "DOMAIN-SUFFIX,veryzhun.com,DIRECT", "DOMAIN-SUFFIX,weather.com,DIRECT",
    "DOMAIN-SUFFIX,weibo.com,DIRECT", "DOMAIN-SUFFIX,xiami.com,DIRECT",
    "DOMAIN-SUFFIX,xiami.net,DIRECT", "DOMAIN-SUFFIX,xiaomicp.com,DIRECT",
    "DOMAIN-SUFFIX,ximalaya.com,DIRECT", "DOMAIN-SUFFIX,xmcdn.com,DIRECT",
    "DOMAIN-SUFFIX,xunlei.com,DIRECT", "DOMAIN-SUFFIX,yhd.com,DIRECT",
    "DOMAIN-SUFFIX,yihaodianimg.com,DIRECT", "DOMAIN-SUFFIX,yinxiang.com,DIRECT",
    "DOMAIN-SUFFIX,ykimg.com,DIRECT", "DOMAIN-SUFFIX,youdao.com,DIRECT",
    "DOMAIN-SUFFIX,youku.com,DIRECT", "DOMAIN-SUFFIX,zealer.com,DIRECT",
    "DOMAIN-SUFFIX,zhihu.com,DIRECT", "DOMAIN-SUFFIX,zhimg.com,DIRECT",
    "DOMAIN-SUFFIX,zimuzu.tv,DIRECT", "DOMAIN-SUFFIX,zoho.com,DIRECT",
    "DOMAIN-KEYWORD,amazon,VPN Trinh Hg", "DOMAIN-KEYWORD,google,VPN Trinh Hg",
    "DOMAIN-KEYWORD,gmail,VPN Trinh Hg", "DOMAIN-KEYWORD,youtube,VPN Trinh Hg",
    "DOMAIN-KEYWORD,facebook,VPN Trinh Hg", "DOMAIN-SUFFIX,fb.me,VPN Trinh Hg",
    "DOMAIN-SUFFIX,fbcdn.net,VPN Trinh Hg", "DOMAIN-KEYWORD,twitter,VPN Trinh Hg",
    "DOMAIN-KEYWORD,instagram,VPN Trinh Hg", "DOMAIN-KEYWORD,dropbox,VPN Trinh Hg",
    "DOMAIN-SUFFIX,twimg.com,VPN Trinh Hg", "DOMAIN-KEYWORD,blogspot,VPN Trinh Hg",
    "DOMAIN-SUFFIX,youtu.be,VPN Trinh Hg", "DOMAIN-KEYWORD,whatsapp,VPN Trinh Hg",
    "DOMAIN-SUFFIX,telegra.ph,VPN Trinh Hg", "DOMAIN-SUFFIX,telegram.org,VPN Trinh Hg",
    "DOMAIN-KEYWORD,admarvel,REJECT", "DOMAIN-KEYWORD,admaster,REJECT",
    "DOMAIN-KEYWORD,adsage,REJECT", "DOMAIN-KEYWORD,adsmogo,REJECT",
    "DOMAIN-KEYWORD,adsrvmedia,REJECT", "DOMAIN-KEYWORD,adwords,REJECT",
    "DOMAIN-KEYWORD,adservice,REJECT", "DOMAIN-SUFFIX,appsflyer.com,REJECT",
    "DOMAIN-KEYWORD,domob,REJECT", "DOMAIN-SUFFIX,doubleclick.net,REJECT",
    "DOMAIN-KEYWORD,duomeng,REJECT", "DOMAIN-KEYWORD,dwtrack,REJECT",
    "DOMAIN-KEYWORD,guanggao,REJECT", "DOMAIN-KEYWORD,lianmeng,REJECT",
    "DOMAIN-SUFFIX,mmstat.com,REJECT", "DOMAIN-KEYWORD,mopub,REJECT",
    "DOMAIN-KEYWORD,omgmta,REJECT", "DOMAIN-KEYWORD,openx,REJECT",
    "DOMAIN-KEYWORD,partnerad,REJECT", "DOMAIN-KEYWORD,pingfore,REJECT",
    "DOMAIN-KEYWORD,supersonicads,REJECT", "DOMAIN-KEYWORD,uedas,REJECT",
    "DOMAIN-KEYWORD,umeng,REJECT", "DOMAIN-KEYWORD,usage,REJECT",
    "DOMAIN-SUFFIX,vungle.com,REJECT", "DOMAIN-KEYWORD,wlmonitor,REJECT",
    "DOMAIN-KEYWORD,zjtoolbar,REJECT",
    "DOMAIN-SUFFIX,9to5mac.com,VPN Trinh Hg", "DOMAIN-SUFFIX,abpchina.org,VPN Trinh Hg",
    "DOMAIN-SUFFIX,adblockplus.org,VPN Trinh Hg", "DOMAIN-SUFFIX,adobe.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,akamaized.net,VPN Trinh Hg", "DOMAIN-SUFFIX,android.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,appspot.com,VPN Trinh Hg", "DOMAIN-SUFFIX,archive.org,VPN Trinh Hg",
    "DOMAIN-SUFFIX,awsstatic.com,VPN Trinh Hg", "DOMAIN-SUFFIX,azureedge.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,azurewebsites.net,VPN Trinh Hg", "DOMAIN-SUFFIX,bing.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,bit.ly,VPN Trinh Hg", "DOMAIN-SUFFIX,bitbucket.org,VPN Trinh Hg",
    "DOMAIN-SUFFIX,blogger.com,VPN Trinh Hg", "DOMAIN-SUFFIX,blogspot.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,bloomberg.com,VPN Trinh Hg", "DOMAIN-SUFFIX,box.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,cachefly.net,VPN Trinh Hg", "DOMAIN-SUFFIX,chromium.org,VPN Trinh Hg",
    "DOMAIN-SUFFIX,cloudflare.com,VPN Trinh Hg", "DOMAIN-SUFFIX,cloudfront.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,docker.com,VPN Trinh Hg", "DOMAIN-SUFFIX,dribbble.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,duckduckgo.com,VPN Trinh Hg", "DOMAIN-SUFFIX,evernote.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,fast.com,VPN Trinh Hg", "DOMAIN-SUFFIX,fastly.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,feedly.com,VPN Trinh Hg", "DOMAIN-SUFFIX,firebaseio.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,flickr.com,VPN Trinh Hg", "DOMAIN-SUFFIX,g.co,VPN Trinh Hg",
    "DOMAIN-SUFFIX,ggpht.com,VPN Trinh Hg", "DOMAIN-SUFFIX,git.io,VPN Trinh Hg",
    "DOMAIN-KEYWORD,github,VPN Trinh Hg", "DOMAIN-SUFFIX,golang.org,VPN Trinh Hg",
    "DOMAIN-SUFFIX,goo.gl,VPN Trinh Hg", "DOMAIN-SUFFIX,goodreads.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,gravatar.com,VPN Trinh Hg", "DOMAIN-SUFFIX,gstatic.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,hotmail.com,VPN Trinh Hg", "DOMAIN-SUFFIX,imgur.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,instapaper.com,VPN Trinh Hg", "DOMAIN-SUFFIX,linkedin.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,live.com,VPN Trinh Hg", "DOMAIN-SUFFIX,live.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,medium.com,VPN Trinh Hg", "DOMAIN-SUFFIX,mega.nz,VPN Trinh Hg",
    "DOMAIN-SUFFIX,microsofttranslator.com,VPN Trinh Hg", "DOMAIN-SUFFIX,msedge.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,onedrive.com,VPN Trinh Hg", "DOMAIN-SUFFIX,onenote.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,openvpn.net,VPN Trinh Hg", "DOMAIN-SUFFIX,outlook.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,pinterest.com,VPN Trinh Hg", "DOMAIN-SUFFIX,pixiv.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,playstation.com,VPN Trinh Hg", "DOMAIN-SUFFIX,playstation.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,shadowsocks.org,VPN Trinh Hg", "DOMAIN-SUFFIX,skype.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,soundcloud.com,VPN Trinh Hg", "DOMAIN-SUFFIX,sourceforge.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,spotify.com,VPN Trinh Hg", "DOMAIN-SUFFIX,stackoverflow.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,steamcommunity.com,VPN Trinh Hg", "DOMAIN-SUFFIX,techcrunch.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,theverge.com,VPN Trinh Hg", "DOMAIN-SUFFIX,todoist.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,trello.com,VPN Trinh Hg", "DOMAIN-SUFFIX,tumblr.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,twitch.tv,VPN Trinh Hg", "DOMAIN-SUFFIX,v2ex.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,vimeo.com,VPN Trinh Hg", "DOMAIN-SUFFIX,vultr.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,w.org,VPN Trinh Hg", "DOMAIN-SUFFIX,wikipedia.org,VPN Trinh Hg",
    "DOMAIN-SUFFIX,windows.com,VPN Trinh Hg", "DOMAIN-SUFFIX,windows.net,VPN Trinh Hg",
    "DOMAIN-SUFFIX,wordpress.com,VPN Trinh Hg", "DOMAIN-SUFFIX,wsj.com,VPN Trinh Hg",
    "DOMAIN-SUFFIX,yahoo.com,VPN Trinh Hg", "DOMAIN-SUFFIX,ytimg.com,VPN Trinh Hg",
    "IP-CIDR,91.108.4.0/22,VPN Trinh Hg,no-resolve", "IP-CIDR,91.108.8.0/21,VPN Trinh Hg,no-resolve",
    "IP-CIDR,91.108.16.0/22,VPN Trinh Hg,no-resolve", "IP-CIDR,91.108.56.0/22,VPN Trinh Hg,no-resolve",
    "IP-CIDR,149.154.160.0/20,VPN Trinh Hg,no-resolve",
    "IP-CIDR6,2001:67c:4e8::/48,VPN Trinh Hg,no-resolve",
    "IP-CIDR6,2001:b28:f23d::/48,VPN Trinh Hg,no-resolve",
    "IP-CIDR6,2001:b28:f23f::/48,VPN Trinh Hg,no-resolve",
    "DOMAIN,injections.adguard.org,DIRECT", "DOMAIN,local.adguard.org,DIRECT",
    "DOMAIN-SUFFIX,local,DIRECT", "IP-CIDR,127.0.0.0/8,DIRECT",
    "IP-CIDR,172.16.0.0/12,DIRECT", "IP-CIDR,192.168.0.0/16,DIRECT",
    "IP-CIDR,10.0.0.0/8,DIRECT", "IP-CIDR,17.0.0.0/8,DIRECT", "IP-CIDR,100.64.0.0/10,DIRECT",
    "IP-CIDR,224.0.0.0/4,DIRECT", "IP-CIDR6,fe80::/10,DIRECT",
    "DOMAIN-SUFFIX,cn,DIRECT", "DOMAIN-KEYWORD,-cn,DIRECT",
    "GEOIP,CN,DIRECT", "MATCH,VPN Trinh Hg"
]

def merge_subscription_rules(*rule_lists) -> list:
    seen = {}
    specific, directs, geoips = [], [], []
    for rlist in rule_lists:
        for rule in (rlist or []):
            r = str(rule or "").strip()
            if not r:
                continue
            parts = r.split(",")
            rtype = parts[0]
            if rtype == "MATCH":
                continue
            key = f"{rtype},{parts[1] if len(parts) > 1 else ''}"
            if key in seen:
                continue
            seen[key] = r
            target = parts[2].strip() if len(parts) > 2 else ""
            if rtype == "GEOIP":
                geoips.append(r)
            elif target == "DIRECT":
                directs.append(r)
            else:
                specific.append(r)
    return specific + directs + geoips + ["MATCH,VPN Trinh Hg"]

P2P_DIRECT_RULES = [
    "PROCESS-NAME,qbittorrent.exe,DIRECT", "PROCESS-NAME,qbittorrent,DIRECT", "PROCESS-NAME,qbittorrent-nox,DIRECT",
    "PROCESS-NAME,BitComet.exe,DIRECT", "PROCESS-NAME,uTorrent.exe,DIRECT", "PROCESS-NAME,BitTorrent.exe,DIRECT",
    "PROCESS-NAME,Transmission,DIRECT", "PROCESS-NAME,transmission-qt.exe,DIRECT", "PROCESS-NAME,transmission-daemon,DIRECT",
    "PROCESS-NAME,Thunder.exe,DIRECT", "PROCESS-NAME,tailscaled.exe,DIRECT", "PROCESS-NAME,tailscaled,DIRECT",
    "PROCESS-NAME,zerotier-one_x64.exe,DIRECT", "PROCESS-NAME,zerotier-one,DIRECT",
]
KITTY_RULES = merge_subscription_rules(KITTY_RULES, P2P_DIRECT_RULES)
LIANGXIN_RULES = merge_subscription_rules(LIANGXIN_RULES, P2P_DIRECT_RULES)
DJJC_RULES = merge_subscription_rules(DJJC_RULES, P2P_DIRECT_RULES)
COMBO_RULES = merge_subscription_rules(LIANGXIN_RULES, DJJC_RULES)
COMBO_ALL_RULES = merge_subscription_rules(LIANGXIN_RULES, DJJC_RULES, KITTY_RULES)

def _resolve_sub_mode(mode: str):
    m_low = str(mode).lower()
    if m_low in ("kitty", "single_kt"):
        return KITTY_DNS_CLASH, KITTY_RULES, "kitty"
    if m_low == "combo_liki":
        return KITTY_DNS_CLASH, merge_subscription_rules(LIANGXIN_RULES, KITTY_RULES), "combo_kitty"
    if m_low == "combo_kidj":
        return KITTY_DNS_CLASH, merge_subscription_rules(DJJC_RULES, KITTY_RULES), "combo_kitty"
    if m_low == "combo_all":
        return COMBO_DNS_CLASH, COMBO_ALL_RULES, "combo"
    if m_low in ("combo", "combo_lidj"):
        return COMBO_DNS_CLASH, COMBO_RULES, "combo"
    if m_low in ("djjc", "single_dj"):
        return DJJC_DNS_CLASH, DJJC_RULES, "default"
    return LIANGXIN_DNS_CLASH, LIANGXIN_RULES, "default"


# ── Parse proxy URI ───────────────────────────────────────────────────────────
# v2.6 — 2026-11-06 21:10 (UTC+7) — Gán song song ports + mport cho Hysteria2 và network: tcp cho VLESS
def parse_hysteria2(uri: str) -> dict | None:
    base = uri.split("#")[0]
    try:
        u = urllib.parse.urlparse(base)
        p = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        insecure_raw = p.get("insecure") if "insecure" in p else p.get("allowInsecure")
        skip_cert = (str(insecure_raw).lower() in ("1", "true")) if insecure_raw is not None else False
        proxy = {
            "type": "hysteria2",
            "server": u.hostname,
            "port": u.port or 443,
            "password": urllib.parse.unquote(u.username or ""),
            "udp": True,
            "skip-cert-verify": skip_cert,
        }
        if p.get("sni") or p.get("peer"): proxy["sni"] = p.get("sni") or p.get("peer")
        fp_val = p.get("pinSHA256") or p.get("fingerprint") or p.get("fp")
        if fp_val:                 proxy["fingerprint"] = fp_val
        if p.get("alpn"):          proxy["alpn"] = [x.strip() for x in p["alpn"].split(",") if x.strip()]
        port_hop = p.get("ports") or p.get("mport")
        if port_hop:
            proxy["ports"] = port_hop
            proxy["mport"] = port_hop
        if p.get("obfs"):          proxy["obfs"]          = p["obfs"]
        if p.get("obfs-password"): proxy["obfs-password"] = urllib.parse.unquote(p["obfs-password"])
        return proxy
    except Exception:
        return None
def parse_vless(uri: str) -> dict | None:
    base = uri.split("#")[0]
    try:
        u = urllib.parse.urlparse(base)
        p = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        sec = p.get("security", "none")
        net = p.get("type", "tcp")
        proxy = {
            "type": "vless",
            "server": u.hostname,
            "port": u.port or 443,
            "uuid": u.username or "",
            "udp": True,
            "tls": sec in ("tls", "reality"),
            "skip-cert-verify": p.get("insecure", "0") == "1",
            "network": net or "tcp",
        }
        if p.get("flow"): proxy["flow"] = p["flow"]
        if p.get("fp"):   proxy["client-fingerprint"] = p["fp"]
        if p.get("sni"):  proxy["servername"] = p["sni"]
        if sec == "reality":
            ro = {}
            if p.get("pbk"): ro["public-key"] = p["pbk"]
            if p.get("sid"): ro["short-id"]   = p["sid"]
            if str(p.get("pq") or p.get("support-x25519mlkem768") or "").lower() in ("1", "true"):
                ro["support-x25519mlkem768"] = True
            if ro: proxy["reality-opts"] = ro
        if net == "ws":
            proxy["network"] = "ws"
            proxy["ws-opts"] = {
                "path": urllib.parse.unquote(p.get("path", "/")),
                "headers": {"Host": p.get("host", u.hostname)},
            }
        elif net == "grpc":
            proxy["network"] = "grpc"
            proxy["grpc-opts"] = {"grpc-service-name": p.get("serviceName", "")}
        return proxy
    except Exception:
        return None
def parse_trojan(uri: str) -> dict | None:
    base = uri.split("#")[0]
    try:
        u = urllib.parse.urlparse(base)
        p = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        proxy = {
            "type": "trojan",
            "server": u.hostname,
            "port": u.port or 443,
            "password": urllib.parse.unquote(u.username or ""),
            "udp": True,
            "skip-cert-verify": p.get("allowInsecure", "0") == "1",
        }
        if p.get("sni"): proxy["sni"] = p["sni"]
        return proxy
    except Exception:
        return None
def parse_anytls(uri: str) -> dict | None:
    base = uri.split("#")[0]
    try:
        u = urllib.parse.urlparse(base)
        p = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        proxy = {
            "type": "anytls",
            "server": u.hostname,
            "port": u.port or 443,
            "password": urllib.parse.unquote(u.username or ""),
            "udp": True,
            "skip-cert-verify": True,
        }
        if p.get("sni"):  proxy["sni"] = p["sni"]
        if p.get("fp"):   proxy["client-fingerprint"] = p["fp"]
        if p.get("alpn"): proxy["alpn"] = [x.strip() for x in p["alpn"].split(",")]
        return proxy
    except Exception:
        return None
def uri_to_proxy(line: str) -> dict | None:
    line = line.strip()
    if "://" not in line: return None
    proto = line.split("://")[0].lower()
    name = urllib.parse.unquote(line.split("#", 1)[-1]) if "#" in line else None
    proxy = None
    if proto in ("hysteria2", "hy2"):   proxy = parse_hysteria2(line)
    elif proto == "vless":              proxy = parse_vless(line)
    elif proto == "trojan":             proxy = parse_trojan(line)
    elif proto == "anytls":             proxy = parse_anytls(line)
    if proxy and name: proxy["name"] = name
    return proxy if (proxy and proxy.get("name") and proxy.get("server")) else None


# ── Singbox outbound converter ────────────────────────────────────────────────
def proxy_to_singbox_outbound(p: dict) -> dict | None:
    """Chuyển proxy dict → singbox outbound, khớp sát format config gốc Hiddify"""
    out = {
        "type": p["type"],
        "tag":  p["name"],
        "server": p["server"],
        "server_port": int(p["port"])
    }
    if p["type"] == "vless":
        out["uuid"] = p.get("uuid", "")
        out["packet_encoding"] = "xudp"
        if p.get("flow"):
            out["flow"] = p["flow"]
        if p.get("tls"):
            tls = {"enabled": True}
            if p.get("servername"):
                tls["server_name"] = p["servername"]
            if p.get("client-fingerprint"):
                tls["utls"] = {"enabled": True, "fingerprint": p["client-fingerprint"]}
            if p.get("skip-cert-verify"):
                tls["insecure"] = True
            if p.get("reality-opts"):
                tls["reality"] = {
                    "enabled":    True,
                    "public_key": str(p["reality-opts"].get("public-key", "")),
                    "short_id":   str(p["reality-opts"].get("short-id", ""))
                }
            out["tls"] = tls
        if p.get("network") == "ws":
            out["transport"] = {
                "type":    "ws",
                "path":    p["ws-opts"].get("path", "/"),
                "headers": p["ws-opts"].get("headers", {}),
                "max_early_data": 2048,
                "early_data_header_name": "Sec-WebSocket-Protocol"
            }
        elif p.get("network") == "grpc":
            out["transport"] = {
                "type":         "grpc",
                "service_name": p["grpc-opts"].get("grpc-service-name", "")
            }

    elif p["type"] in ("hysteria2", "hy2"):
        out["type"]     = "hysteria2"
        out["password"] = p.get("password", "")
        hop = p.get("mport") or p.get("ports")
        if hop:
            out["server_ports"] = [x.strip().replace("-", ":") for x in str(hop).split(",") if x.strip()]
        tls = {"enabled": True, "insecure": bool(p.get("skip-cert-verify") or normalize_hex_fp(p.get("fingerprint")))}
        if p.get("sni"):  tls["server_name"] = p["sni"]
        if p.get("alpn"): tls["alpn"] = p["alpn"] if isinstance(p["alpn"], list) else [x.strip() for x in str(p["alpn"]).split(",") if x.strip()]
        out["tls"] = tls
        if p.get("obfs"):
            out["obfs"] = {
                "type": p["obfs"],
                "password": p.get("obfs-password", "")
            }

    elif p["type"] == "trojan":
        out["password"] = p.get("password", "")
        tls = {"enabled": True}
        if p.get("sni"):              tls["server_name"] = p["sni"]
        if p.get("skip-cert-verify"): tls["insecure"]    = True
        out["tls"] = tls
    else:
        return None
    return out


# ── Build Singbox FULL CONFIG (khớp sát Hiddify) ─────────────────────────────
def build_singbox_full(proxy_list: list, mode: str) -> str:
    """
    Output JSON khớp sát với config gốc xuất từ Hiddify:
    selector → urltest → direct → block → dns-out → info nodes → real nodes
    + inbounds (mixed + tun) + dns block + route rules + experimental
    Hỗ trợ các mode single & combo
    """
    real_names   = [p["name"] for p in proxy_list]
    _, active_rules, _ = _resolve_sub_mode(mode)
    proxy_group  = "节点选择"

    # ── Outbounds — thứ tự giống hệt file gốc ─────────────────────────────
    outbounds = []

    # 1. selector (giống gốc: default = 自动选择)
    outbounds.append({
        "type":     "selector",
        "tag":      proxy_group,
        "outbounds": ["自动选择"] + real_names,
        "default":  "自动选择"
    })

    # 2. urltest (interval "1m0s", idle_timeout "30m0s" — khớp gốc)
    outbounds.append({
        "type":         "urltest",
        "tag":          "自动选择",
        "outbounds":    real_names,
        "url":          "https://www.gstatic.com/generate_204",
        "interval":     "1m0s",
        "tolerance":    50,
        "idle_timeout": "30m0s"
    })

    # 3. direct, block, dns-out
    outbounds.append({"type": "direct", "tag": "direct"})
    outbounds.append({"type": "block",  "tag": "block"})
    outbounds.append({"type": "dns",    "tag": "dns-out"})

    # 4. Info nodes (fake vless 127.0.0.1:1)
    for i, name in enumerate(INFO_NODES):
        outbounds.append({
            "type":            "vless",
            "tag":             f"{name} § {i}",
            "server":          "127.0.0.1",
            "server_port":     1,
            "uuid":            "00000000-0000-0000-0000-000000000000",
            "packet_encoding": "xudp",
            "tls":             {"enabled": True, "server_name": "vpntrinhhg.pages.dev"},
        })

    # 5. Real proxies
    for p in proxy_list:
        ob = proxy_to_singbox_outbound(p)
        if ob: outbounds.append(ob)

    # ── DNS block ──────────────────────────────────────────────────────────
    dns_block = {
        "servers": [
            {
                "tag":     "proxy-dns",
                "address": "https://8.8.8.8/dns-query",
                "detour":  proxy_group
            },
            {
                "tag":     "direct-dns",
                "address": "https://223.5.5.5/dns-query",
                "detour":  "direct"
            },
            {
                "tag":     "block-dns",
                "address": "rcode://success"
            }
        ],
        "rules": [
            {"outbound": "any",    "server": "direct-dns"},
            {"clash_mode": "Direct", "server": "direct-dns"},
            {"clash_mode": "Global", "server": "proxy-dns"}
        ],
        "final":            "proxy-dns",
        "independent_cache": True
    }

    # ── Inbounds ───────────────────────────────────────────────────────────
    inbounds = [
        {
            "type":                       "mixed",
            "tag":                        "mixed-in",
            "listen":                     "127.0.0.1",
            "listen_port":                2080,
            "sniff":                      True,
            "sniff_override_destination": True
        },
        {
            "type":                       "tun",
            "tag":                        "tun-in",
            "inet4_address":              "172.19.0.1/30",
            "inet6_address":              "fdfe:dcba:9876::1/126",
            "mtu":                        9000,
            "auto_route":                 True,
            "strict_route":               True,
            "sniff":                      True,
            "sniff_override_destination": True,
            "domain_strategy":            "prefer_ipv4"
        }
    ]

    # ── Route rules — gom nhóm theo outbound ──────────────────────────────
    dir_d, dir_s, dir_k, dir_ip, dir_geo, dir_proc, dir_port = [], [], [], [], [], [], []
    prx_d, prx_s, prx_k, prx_ip         = [], [], [], []
    blk_d, blk_s, blk_k                 = [], [], []

    for rule_str in active_rules:
        parts = rule_str.strip().split(",")
        if len(parts) < 3: continue
        rtype, value, target = parts[0], parts[1], parts[2]
        is_dir = target == "DIRECT"
        is_blk = target in ("REJECT", "REJECT-DROP")
        is_prx = not is_dir and not is_blk

        if   rtype == "DOMAIN":         (dir_d  if is_dir else blk_d  if is_blk else prx_d).append(value)
        elif rtype == "DOMAIN-SUFFIX":  (dir_s  if is_dir else blk_s  if is_blk else prx_s).append(value)
        elif rtype == "DOMAIN-KEYWORD": (dir_k  if is_dir else blk_k  if is_blk else prx_k).append(value)
        elif rtype in ("IP-CIDR","IP-CIDR6"):
            (dir_ip if is_dir else prx_ip).append(value)
        elif rtype == "GEOIP":
            if is_dir: dir_geo.append(value.lower())
        elif rtype == "PROCESS-NAME" and is_dir:
            dir_proc.append(value)
        elif rtype == "DST-PORT" and is_dir and value.isdigit():
            dir_port.append(int(value))

    route_rules = [
        {"protocol": "dns", "outbound": "dns-out"}
    ]
    if blk_d or blk_s or blk_k:
        r = {"outbound": "block"}
        if blk_d: r["domain"]         = blk_d
        if blk_s: r["domain_suffix"]  = blk_s
        if blk_k: r["domain_keyword"] = blk_k
        route_rules.append(r)
    if prx_d or prx_s or prx_k:
        r = {"outbound": proxy_group}
        if prx_d: r["domain"]         = prx_d
        if prx_s: r["domain_suffix"]  = prx_s
        if prx_k: r["domain_keyword"] = prx_k
        route_rules.append(r)
    if prx_ip: route_rules.append({"ip_cidr": prx_ip, "outbound": proxy_group})
    if dir_d or dir_s or dir_k:
        r = {"outbound": "direct"}
        if dir_d: r["domain"]         = dir_d
        if dir_s: r["domain_suffix"]  = dir_s
        if dir_k: r["domain_keyword"] = dir_k
        route_rules.append(r)
    if dir_proc: route_rules.append({"process_name": dir_proc, "outbound": "direct"})
    if dir_port: route_rules.append({"port": dir_port, "outbound": "direct"})
    if dir_ip:  route_rules.append({"ip_cidr": dir_ip, "outbound": "direct"})
    if dir_geo: route_rules.append({"geoip":   dir_geo, "outbound": "direct"})
    else:       route_rules.append({"geoip": ["cn"], "outbound": "direct"})

    route_block = {
        "rules":                 route_rules,
        "final":                 proxy_group,
        "auto_detect_interface": True,
        "override_android_vpn":  True
    }

    full_config = {
        "log":      {"level": "info", "timestamp": True},
        "dns":      dns_block,
        "inbounds": inbounds,
        "outbounds": outbounds,
        "route":    route_block,
        "experimental": {
            "cache_file": {
                "enabled":       True,
                "path":          "cache.db",
                "store_fakeip":  True
            },
            "clash_api": {
                "external_controller": "127.0.0.1:9090",
                "external_ui":         "ui",
                "secret":              ""
            }
        }
    }
    return json.dumps(full_config, ensure_ascii=False, indent=2)


# ── YAML helpers ──────────────────────────────────────────────────────────────
def _q(v) -> str:
    if isinstance(v, bool): return str(v).lower()
    if not isinstance(v, str): return str(v)
    need = any(c in v for c in ':{}[]|>&*!,#\'"%-?@`') or v[0:1] in "!&*?|-" or " " in v
    if not need: need = bool(re.search(r"[\u4e00-\u9fff\u3400-\u4dbf\U0001f300-\U0001faff]", v))
    if not need: need = v.lower() in ("true","false","null","yes","no","on","off")
    return ("'" + v.replace("'","''") + "'") if need else v

def proxy_to_inline(p: dict) -> str:
    parts = []
    for k, v in p.items():
        if isinstance(v, bool):   parts.append(f"{k}: {str(v).lower()}")
        elif isinstance(v, list):
            arr = ", ".join(_q(x) for x in v)
            parts.append(f"{k}: [{arr}]")
        elif isinstance(v, dict):
            inner = ", ".join(f"{ik}: {_q(iv) if isinstance(iv,str) else (str(iv).lower() if isinstance(iv,bool) else iv)}" for ik, iv in v.items())
            parts.append(f"{k}: {{{inner}}}")
        else: parts.append(f"{k}: {_q(v)}")
    return "    - { " + ", ".join(parts) + " }"

def normalize_hex_fp(fp) -> str:
    clean = re.sub(r"[\s:]+", "", str(fp or "")).lower()
    return clean if re.fullmatch(r"[0-9a-f]{64}", clean) else ""


def _salamander_xor(payload: bytes, password: str, salt: bytes) -> bytes:
    key = hashlib.blake2b(password.encode("utf-8") + salt, digest_size=32).digest()
    return bytes(b ^ key[i & 31] for i, b in enumerate(payload))


def _salamander_obfs(payload: bytes, password: str, salt: bytes | None = None) -> bytes:
    s = salt if salt is not None else os.urandom(8)
    return s + _salamander_xor(payload, password, s)


def _salamander_deobfs(packet: bytes, password: str) -> bytes:
    if len(packet) <= 8:
        return packet
    return _salamander_xor(packet[8:], password, packet[:8])


class _SalamanderRelay:
    def __init__(self, remote_host: str, remote_port: int, password: str):
        self.remote_host = remote_host
        self.remote_port = remote_port
        self.password = password
        self.local_transport = None
        self.remote_transport = None
        self.client_addr = None
        self.local_port = 0

    async def __aenter__(self):
        loop = asyncio.get_running_loop()
        infos = await loop.getaddrinfo(self.remote_host, self.remote_port, type=socket.SOCK_DGRAM)
        family, _, _, _, sockaddr = infos[0]
        relay = self

        class LocalProto(asyncio.DatagramProtocol):
            def datagram_received(self, data, addr):
                relay.client_addr = addr
                if relay.remote_transport is not None:
                    relay.remote_transport.sendto(_salamander_obfs(data, relay.password))

        class RemoteProto(asyncio.DatagramProtocol):
            def datagram_received(self, data, addr):
                if relay.local_transport is not None and relay.client_addr is not None:
                    relay.local_transport.sendto(_salamander_deobfs(data, relay.password), relay.client_addr)

        self.remote_transport, _ = await loop.create_datagram_endpoint(
            RemoteProto, remote_addr=sockaddr, family=family
        )
        self.local_transport, _ = await loop.create_datagram_endpoint(
            LocalProto, local_addr=("127.0.0.1", 0)
        )
        self.local_port = self.local_transport.get_extra_info("sockname")[1]
        return self

    async def __aexit__(self, exc_type, exc, tb):
        if self.local_transport is not None:
            self.local_transport.close()
        if self.remote_transport is not None:
            self.remote_transport.close()


_AIOQUIC_WARNED = False


def _candidate_hy2_ports(port: int, mport: str = "") -> list[int]:
    ports = [int(port or 443)]
    if mport:
        m = re.search(r"\d+", str(mport))
        if m:
            first_hop = int(m.group(0))
            if 1 <= first_hop <= 65535 and first_hop not in ports:
                ports.append(first_hop)
    return ports


async def _probe_quic_once(host: str, port: int, sni: str, obfs: str, obfs_password: str, timeout: float) -> str:
    global _AIOQUIC_WARNED
    try:
        from aioquic.asyncio import connect as quic_connect
        from aioquic.quic.configuration import QuicConfiguration
        from cryptography.hazmat.primitives.serialization import Encoding
    except ImportError:
        if not _AIOQUIC_WARNED:
            print("  [Hy2] aioquic/cryptography not installed; skipping QUIC probe")
            _AIOQUIC_WARNED = True
        return ""

    cfg = QuicConfiguration(
        is_client=True,
        alpn_protocols=["h3"],
        server_name=sni or host,
        verify_mode=ssl.CERT_NONE,
    )

    async def _run(target_host: str, target_port: int) -> str:
        async with quic_connect(target_host, target_port, configuration=cfg) as proto:
            chain = getattr(getattr(proto._quic, "tls", None), "peer_certificate_chain", None) or []
            if not chain:
                return ""
            der = chain[0].public_bytes(Encoding.DER)
            return hashlib.sha256(der).hexdigest()

    if obfs == "salamander" and obfs_password:
        async with _SalamanderRelay(host, port, obfs_password) as relay:
            return await asyncio.wait_for(_run("127.0.0.1", relay.local_port), timeout=timeout)
    return await asyncio.wait_for(_run(host, port), timeout=timeout)


async def _probe_tcp_tls_once(host: str, port: int, sni: str, timeout: float) -> str:
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    _, writer = await asyncio.wait_for(
        asyncio.open_connection(host, port, ssl=ctx, server_hostname=sni or host),
        timeout=timeout,
    )
    try:
        ssl_obj = writer.get_extra_info("ssl_object")
        der = ssl_obj.getpeercert(binary_form=True) if ssl_obj else None
        return hashlib.sha256(der).hexdigest() if der else ""
    finally:
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:
            pass


async def probe_hy2_cert_sha256_async(
    host: str,
    port: int,
    sni: str = "",
    obfs: str = "",
    obfs_password: str = "",
    mport: str = "",
    timeout: float = 5.0,
) -> str:
    if not host:
        return ""
    obfs_low = str(obfs or "").strip().lower()
    sni_val = str(sni or "").strip()
    for p in _candidate_hy2_ports(port, mport):
        for _ in range(2):
            try:
                fp = await _probe_quic_once(host, p, sni_val, obfs_low, obfs_password or "", timeout)
                if normalize_hex_fp(fp):
                    return normalize_hex_fp(fp)
            except Exception:
                pass
        if obfs_low != "salamander":
            try:
                fp = await _probe_tcp_tls_once(host, p, sni_val, timeout)
                if normalize_hex_fp(fp):
                    return normalize_hex_fp(fp)
            except Exception:
                pass
    return ""


def enrich_missing_hy2_fingerprints(
    proxy_list: list,
    cache: dict | None = None,
    concurrency: int = 12,
    timeout: float = 5.0,
) -> int:
    if not proxy_list:
        return 0
    if cache is None:
        cache = {}
    missing = {}
    targets = []
    for p in proxy_list:
        if not isinstance(p, dict) or str(p.get("type") or "").lower() not in ("hysteria2", "hy2"):
            continue
        host = str(p.get("server") or "").strip()
        port = int(p.get("port") or 443)
        sni = str(p.get("sni") or "").strip()
        obfs = str(p.get("obfs") or "").strip().lower()
        obfs_pw = str(p.get("obfs-password") or "")
        key = (host.lower(), port, sni.lower(), obfs, obfs_pw)
        norm_fp = normalize_hex_fp(p.get("fingerprint"))
        if norm_fp:
            p["fingerprint"] = norm_fp
            p["skip-cert-verify"] = False
            cache[key] = norm_fp
            continue
        if key in cache:
            if cache[key]:
                p["fingerprint"] = cache[key]
                p["skip-cert-verify"] = False
            continue
        if key not in missing:
            missing[key] = (host, port, sni, obfs, obfs_pw, str(p.get("mport") or p.get("ports") or ""))
        targets.append((key, p))

    if not missing:
        return 0

    async def _run_batch():
        sem = asyncio.Semaphore(max(1, int(concurrency)))

        async def _one(k, args):
            async with sem:
                return k, await probe_hy2_cert_sha256_async(*args, timeout=timeout)

        return await asyncio.gather(*(_one(k, v) for k, v in missing.items()))

    try:
        results = asyncio.run(_run_batch())
    except RuntimeError:
        loop = asyncio.new_event_loop()
        try:
            results = loop.run_until_complete(_run_batch())
        finally:
            loop.close()

    for k, fp in results:
        cache[k] = normalize_hex_fp(fp)

    enriched = 0
    for k, p in targets:
        fp = cache.get(k, "")
        if fp:
            p["fingerprint"] = fp
            p["skip-cert-verify"] = False
            enriched += 1
    return enriched


def proxy_to_uri(p: dict) -> str:
    if not isinstance(p, dict) or not p.get("type") or not p.get("server"):
        return ""
    ptype = str(p["type"]).lower()
    port = int(p.get("port") or 443)
    frag = urllib.parse.quote(str(p.get("name") or "VPN Node"), safe="")
    if ptype in ("hysteria2", "hy2"):
        qp = []
        fp_hex = normalize_hex_fp(p.get("fingerprint"))
        if p.get("sni"): qp.append(f"sni={urllib.parse.quote(str(p['sni']), safe='')}")
        if fp_hex:
            qp.append("insecure=0")
            qp.append(f"pinSHA256={urllib.parse.quote(fp_hex, safe='')}")
        else:
            if p.get("skip-cert-verify") is True: qp.append("insecure=1")
            elif p.get("skip-cert-verify") is False: qp.append("insecure=0")
            if p.get("fingerprint"): qp.append(f"pinSHA256={urllib.parse.quote(str(p['fingerprint']), safe='')}")
        if p.get("alpn"):
            alpn_s = ",".join(str(x) for x in p["alpn"]) if isinstance(p["alpn"], list) else str(p["alpn"])
            if alpn_s: qp.append(f"alpn={urllib.parse.quote(alpn_s, safe='')}")
        if p.get("obfs"): qp.append(f"obfs={urllib.parse.quote(str(p['obfs']), safe='')}")
        if p.get("obfs-password"): qp.append(f"obfs-password={urllib.parse.quote(str(p['obfs-password']), safe='')}")
        hop = p.get("mport") or p.get("ports")
        if hop:
            qp.append(f"mport={urllib.parse.quote(str(hop), safe='')}")
            qp.append(f"ports={urllib.parse.quote(str(hop), safe='')}")
        qs = ("?" + "&".join(qp)) if qp else ""
        return f"hysteria2://{urllib.parse.quote(str(p.get('password') or ''), safe='')}@{p['server']}:{port}{qs}#{frag}"
    if ptype == "vless" and p.get("uuid"):
        qp = [f"type={urllib.parse.quote(str(p.get('network') or 'tcp'), safe='')}"]
        ro = p.get("reality-opts") if isinstance(p.get("reality-opts"), dict) else None
        if ro and ro.get("public-key"):
            qp.append("security=reality")
            qp.append(f"pbk={urllib.parse.quote(str(ro['public-key']), safe='')}")
            if ro.get("short-id"): qp.append(f"sid={urllib.parse.quote(str(ro['short-id']), safe='')}")
            if ro.get("support-x25519mlkem768"): qp.append("pq=1")
        elif p.get("tls"):
            qp.append("security=tls")
            if p.get("skip-cert-verify"): qp.append("insecure=1")
        else:
            qp.append("security=none")
        if p.get("servername"): qp.append(f"sni={urllib.parse.quote(str(p['servername']), safe='')}")
        if p.get("client-fingerprint"): qp.append(f"fp={urllib.parse.quote(str(p['client-fingerprint']), safe='')}")
        if p.get("flow"): qp.append(f"flow={urllib.parse.quote(str(p['flow']), safe='')}")
        ws = p.get("ws-opts") if isinstance(p.get("ws-opts"), dict) else None
        gr = p.get("grpc-opts") if isinstance(p.get("grpc-opts"), dict) else None
        if p.get("network") == "ws" and ws:
            qp.append(f"path={urllib.parse.quote(str(ws.get('path') or '/'), safe='')}")
            h = (ws.get("headers") or {}).get("Host")
            if h: qp.append(f"host={urllib.parse.quote(str(h), safe='')}")
        elif p.get("network") == "grpc" and gr and gr.get("grpc-service-name"):
            qp.append(f"serviceName={urllib.parse.quote(str(gr['grpc-service-name']), safe='')}")
        return f"vless://{urllib.parse.quote(str(p['uuid']), safe='')}@{p['server']}:{port}?{'&'.join(qp)}#{frag}"
    if ptype == "trojan" and p.get("password") is not None:
        qp = []
        if p.get("sni"): qp.append(f"sni={urllib.parse.quote(str(p['sni']), safe='')}")
        if p.get("skip-cert-verify"): qp.append("allowInsecure=1")
        qs = ("?" + "&".join(qp)) if qp else ""
        return f"trojan://{urllib.parse.quote(str(p['password']), safe='')}@{p['server']}:{port}{qs}#{frag}"
    return ""

def group_to_inline(g: dict) -> str:
    name  = _q(g["name"])
    plist = ", ".join(_q(x) for x in g.get("proxies", []))
    line  = f"    - {{ name: {name}, type: {g['type']}, proxies: [{plist}]"
    if "url"      in g: line += f", url: {_q(g['url'])}"
    if "interval" in g: line += f", interval: {g['interval']}"
    if "tolerance" in g: line += f", tolerance: {g['tolerance']}"
    if "lazy" in g:      line += f", lazy: {str(g['lazy']).lower()}"
    return line + " }"

def build_yaml(proxy_list: list, mode: str) -> str:
    dns_clash, rules_list, kind = _resolve_sub_mode(mode)

    info_proxies = []
    for name in INFO_NODES:
        info_proxies.append({
            "name": name, "type": "vless",
            "server": "127.0.0.1", "port": 1,
            "uuid": "00000000-0000-0000-0000-000000000000",
            "udp": False, "tls": True, "servername": "vpntrinhhg.pages.dev", "skip-cert-verify": False,
        })

    all_proxies = info_proxies + proxy_list
    all_names   = [p["name"] for p in all_proxies]
    real_names  = [p["name"] for p in proxy_list]

    if kind == "kitty":
        groups = [
            {"name": "VPN Trinh Hg", "type": "select",
             "proxies": ["Auto Select", "DIRECT"] + all_names},
            {"name": "Auto Select", "type": "url-test",
             "proxies": real_names,
             "url": "http://cp.cloudflare.com/generate_204",
             "interval": 300, "tolerance": 50, "lazy": True},
        ]
    elif kind == "combo_kitty":
        groups = [
            {"name": "VPN Trinh Hg", "type": "select",
             "proxies": ["Auto Select", "Fallback", "DIRECT"] + all_names},
            {"name": "Auto Select", "type": "url-test",
             "proxies": real_names,
             "url": "http://cp.cloudflare.com/generate_204",
             "interval": 300, "tolerance": 50, "lazy": True},
            {"name": "Fallback", "type": "fallback",
             "proxies": real_names,
             "url": "http://cp.cloudflare.com/generate_204",
             "interval": 7200},
        ]
    else:
        groups = [
            {"name": "VPN Trinh Hg", "type": "select",
             "proxies": ["Auto Select", "Fallback"] + all_names},
            {"name": "Auto Select", "type": "url-test",
             "proxies": real_names,
             "url": "http://www.gstatic.com/generate_204",
             "interval": 86400, "tolerance": 50, "lazy": True},
            {"name": "Fallback", "type": "fallback",
             "proxies": real_names,
             "url": "http://www.gstatic.com/generate_204",
             "interval": 7200},
        ]

    sniffer_str = "\n".join([
        "sniffer:",
        "  enable: true",
        "  force-dns-mapping: true",
        "  override-destination: true",
        "  parse-pure-ip: true",
        '  skip-domain: ["Mijia Cloud", "+.apple.com"]',
        "  sniff:",
        '    HTTP: { ports: [80, "8080-8880"] }',
        "    TLS: { ports: [443, 8443] }",
        "    QUIC: { ports: [443, 8443] }",
    ])
    lines = [
        "mixed-port: 7890", "allow-lan: false", "bind-address: '*'",
        "mode: rule", "log-level: info",
        "external-controller: '127.0.0.1:9090'",
        "unified-delay: true", "tcp-concurrent: true",
        f"ipv6: {'false' if kind == 'kitty' else 'true'}",
        "keep-alive-idle: 15", "keep-alive-interval: 30",
        sniffer_str,
    ]
    lines.append(dns_clash)
    lines.append("proxies:")
    for p in all_proxies:  lines.append(proxy_to_inline(p))
    lines.append("proxy-groups:")
    for g in groups:       lines.append(group_to_inline(g))
    lines.append("rules:")
    for r in rules_list:   lines.append(f"    - {_q(r)}")

    result = "\n".join(lines)
    try:
        parsed = yaml.safe_load(result)
        pnames = {p["name"] for p in parsed.get("proxies", [])}
        gnames = {g["name"] for g in parsed.get("proxy-groups", [])}
        all_n  = pnames | gnames | {"DIRECT", "REJECT", "GLOBAL"}
        errs   = [ref for g in parsed.get("proxy-groups",[]) for ref in g.get("proxies",[]) if ref not in all_n]
        if errs:  print(f"  [WARN] YAML verify errors: {errs[:3]}")
        else:     print(f"  [OK] YAML ✅ ({len(pnames)} proxies, {len(gnames)} groups)")
    except Exception as e:
        print(f"  [WARN] YAML parse fail: {e}")
    return result


REGION_FLAG_RULES = [
    (re.compile(r"香港|hong\s*kong|(?<![a-zA-Z])hk(?![a-zA-Z])", re.IGNORECASE), "🇭🇰", "HK"),
    (re.compile(r"[台臺][湾灣]|台北|臺北|新北|高雄|台中|臺中|台南|臺南|桃园|桃園|彰化|新竹|基隆|嘉义|嘉義|taiwan|(?<![a-zA-Z])tw(?![a-zA-Z])", re.IGNORECASE), "🇹🇼", "TW"),
    (re.compile(r"日本|东京|東京|大阪|名古屋|福冈|福岡|札幌|埼玉|冲绳|沖繩|japan|tokyo|osaka|(?<![a-zA-Z])jp(?![a-zA-Z])", re.IGNORECASE), "🇯🇵", "JP"),
    (re.compile(r"新加坡|狮城|獅城|singapore|(?<![a-zA-Z])sg(?![a-zA-Z])", re.IGNORECASE), "🇸🇬", "SG"),
    (re.compile(r"韩国|韓國|首尔|首爾|春川|korea|seoul|(?<![a-zA-Z])kr(?![a-zA-Z])", re.IGNORECASE), "🇰🇷", "KR"),
    (re.compile(r"美国|美國|洛杉矶|洛杉磯|圣何塞|聖何塞|西雅图|西雅圖|硅谷|纽约|紐約|达拉斯|芝加哥|united\s*states|america|(?<![a-zA-Z])us(?![a-zA-Z])", re.IGNORECASE), "🇺🇸", "US"),
    (re.compile(r"英国|英國|伦敦|倫敦|united\s*kingdom|(?<![a-zA-Z])uk(?![a-zA-Z])", re.IGNORECASE), "🇬🇧", "UK"),
    (re.compile(r"德国|德國|法兰克福|法蘭克福|germany|frankfurt|(?<![a-zA-Z])de(?![a-zA-Z])", re.IGNORECASE), "🇩🇪", "DE"),
    (re.compile(r"荷兰|荷蘭|阿姆斯特丹|netherlands|(?<![a-zA-Z])nl(?![a-zA-Z])", re.IGNORECASE), "🇳🇱", "NL"),
    (re.compile(r"马来西亚|馬來西亞|吉隆坡|malaysia|(?<![a-zA-Z])my(?![a-zA-Z])", re.IGNORECASE), "🇲🇾", "MY"),
]
FLAG_EMOJI_RE = re.compile(r"[\U0001F1E6-\U0001F1FF]{2}")
LX_STRIP_MULT_RE = re.compile(r"新加坡|狮城|獅城|singapore|(?<![a-zA-Z])sg(?![a-zA-Z])|🇸🇬|日本|东京|東京|大阪|名古屋|福冈|福岡|札幌|埼玉|冲绳|沖繩|japan|tokyo|osaka|(?<![a-zA-Z])jp(?![a-zA-Z])|🇯🇵", re.IGNORECASE)
LX_DROP_TAGS = {"BGP", "CUCM", "CMCU", "CTCUCM", "CTCU"}
LX_STREAM_RE = re.compile(r"流媒体|流媒體|解锁|解鎖|🎬", re.IGNORECASE)
LX_MULT_SEG_RE = re.compile(r"^[(\[【]?\s*(?:(\d+(?:\.\d+)?)\s*(?:[xX×]|倍率?)|[xX×]\s*(\d+(?:\.\d+)?))\s*[)\]】]?$")
LX_MULT_BRACKET_RE = re.compile(r"[\s\-_]*[(\[【]\s*(?:(\d+(?:\.\d+)?)\s*(?:[xX×]|倍率?)|[xX×]\s*(\d+(?:\.\d+)?))\s*[)\]】]")
LX_MULT_INLINE_RE = re.compile(r"(?:^|[\s\-_])(?:(\d+(?:\.\d+)?)\s*(?:[xX×]|倍率?)|[xX×]\s*(\d+(?:\.\d+)?))(?=$|[\s\-_])")
LX_NUM_RE = re.compile(r"(?<![\d.xX×vV(])(\d{1,3})(?:\s*号)?(?![\d.xX×倍GMKk)])")
LX_COUNTRY_CANONICAL = [
    (re.compile(r"香港|hong\s*kong|(?<![a-zA-Z])hk(?![a-zA-Z])", re.IGNORECASE), "🇭🇰", "香港", None),
    (re.compile(r"[台臺][湾灣]|台北|臺北|新北|高雄|台中|臺中|台南|臺南|桃园|桃園|彰化|新竹|基隆|嘉义|嘉義|taiwan|(?<![a-zA-Z])tw(?![a-zA-Z])", re.IGNORECASE), "🇹🇼", "台湾", re.compile(r"台北|臺北|新北|高雄|台中|臺中|台南|臺南|桃园|桃園|彰化|新竹|基隆|嘉义|嘉義")),
    (re.compile(r"日本|东京|東京|大阪|名古屋|福冈|福岡|札幌|埼玉|冲绳|沖繩|japan|tokyo|osaka|(?<![a-zA-Z])jp(?![a-zA-Z])", re.IGNORECASE), "🇯🇵", "日本", re.compile(r"东京|東京|大阪|名古屋|福冈|福岡|札幌|埼玉|冲绳|沖繩")),
    (re.compile(r"新加坡|狮城|獅城|singapore|(?<![a-zA-Z])sg(?![a-zA-Z])", re.IGNORECASE), "🇸🇬", "新加坡", re.compile(r"狮城|獅城")),
    (re.compile(r"美国|美國|洛杉矶|洛杉磯|圣何塞|聖何塞|西雅图|西雅圖|硅谷|纽约|紐約|达拉斯|芝加哥|凤凰城|亚特兰大|迈阿密|华盛顿|united\s*states|america|(?<![a-zA-Z])us(?![a-zA-Z])", re.IGNORECASE), "🇺🇸", "美国", re.compile(r"洛杉矶|洛杉磯|圣何塞|聖何塞|西雅图|西雅圖|硅谷|纽约|紐約|达拉斯|芝加哥|凤凰城|亚特兰大|迈阿密|华盛顿")),
    (re.compile(r"英国|英國|伦敦|倫敦|曼彻斯特|united\s*kingdom|(?<![a-zA-Z])uk(?![a-zA-Z])", re.IGNORECASE), "🇬🇧", "英国", re.compile(r"伦敦|倫敦|曼彻斯特")),
    (re.compile(r"韩国|韓國|首尔|首爾|春川|釜山|korea|seoul|(?<![a-zA-Z])kr(?![a-zA-Z])", re.IGNORECASE), "🇰🇷", "韩国", re.compile(r"首尔|首爾|春川|釜山")),
    (re.compile(r"德国|德國|法兰克福|法蘭克福|柏林|germany|frankfurt|(?<![a-zA-Z])de(?![a-zA-Z])", re.IGNORECASE), "🇩🇪", "德国", re.compile(r"法兰克福|法蘭克福|柏林")),
    (re.compile(r"荷兰|荷蘭|阿姆斯特丹|netherlands|(?<![a-zA-Z])nl(?![a-zA-Z])", re.IGNORECASE), "🇳🇱", "荷兰", re.compile(r"阿姆斯特丹")),
    (re.compile(r"马来西亚|馬來西亞|吉隆坡|malaysia|(?<![a-zA-Z])my(?![a-zA-Z])", re.IGNORECASE), "🇲🇾", "马来西亚", re.compile(r"吉隆坡")),
    (re.compile(r"法国|法國|巴黎|马赛|france|paris|(?<![a-zA-Z])fr(?![a-zA-Z])", re.IGNORECASE), "🇫🇷", "法国", re.compile(r"巴黎|马赛")),
    (re.compile(r"加拿大|多伦多|温哥华|蒙特利尔|canada|(?<![a-zA-Z])ca(?![a-zA-Z])", re.IGNORECASE), "🇨🇦", "加拿大", re.compile(r"多伦多|温哥华|蒙特利尔")),
    (re.compile(r"澳大利亚|澳洲|悉尼|墨尔本|australia|(?<![a-zA-Z])au(?![a-zA-Z])", re.IGNORECASE), "🇦🇺", "澳大利亚", re.compile(r"悉尼|墨尔本")),
    (re.compile(r"越南|胡志明|河内|vietnam|(?<![a-zA-Z])vn(?![a-zA-Z])", re.IGNORECASE), "🇻🇳", "越南", re.compile(r"胡志明|河内")),
    (re.compile(r"泰国|泰國|曼谷|thailand|(?<![a-zA-Z])th(?![a-zA-Z])", re.IGNORECASE), "🇹🇭", "泰国", re.compile(r"曼谷")),
    (re.compile(r"印度|孟买|新德里|india|(?<![a-zA-Z])in(?![a-zA-Z])", re.IGNORECASE), "🇮🇳", "印度", re.compile(r"孟买|新德里")),
    (re.compile(r"俄罗斯|俄羅斯|莫斯科|圣彼得堡|russia|(?<![a-zA-Z])ru(?![a-zA-Z])", re.IGNORECASE), "🇷🇺", "俄罗斯", re.compile(r"莫斯科|圣彼得堡")),
    (re.compile(r"土耳其|伊斯坦布尔|turkey|(?<![a-zA-Z])tr(?![a-zA-Z])", re.IGNORECASE), "🇹🇷", "土耳其", re.compile(r"伊斯坦布尔")),
]


def normalize_region_flags(name: str) -> str:
    s = str(name or "")
    if not s:
        return s
    s = re.sub(r"(?:中国|中國)[\s\-·|]*(?=香港|[台臺][湾灣]|台北|臺北|高雄|新北|台中|臺中|台南|臺南|桃园|桃園|彰化|新竹|基隆|嘉义|嘉義|hong\s*kong|taiwan|(?<![a-zA-Z])(?:hk|tw)(?![a-zA-Z]))", "", s, flags=re.IGNORECASE)
    matched = [(flag, code) for rx, flag, code in REGION_FLAG_RULES if rx.search(s)]
    if not matched:
        return re.sub(r"\s{2,}", " ", s).strip()
    has_hk = any(c == "HK" for _, c in matched)
    has_tw = any(c == "TW" for _, c in matched)
    if len(matched) == 1:
        target_flag = matched[0][0]
        if has_hk or has_tw:
            s = re.sub(r"^(?:中国|中國)[\s\-·|]*", "", s)
        if FLAG_EMOJI_RE.search(s):
            s = FLAG_EMOJI_RE.sub(target_flag, s)
            s = re.sub(rf"(?:{re.escape(target_flag)}\s*){{2,}}", f"{target_flag} ", s)
        else:
            s = f"{target_flag} " + s.lstrip()
    else:
        if has_hk and not has_tw:
            s = re.sub(r"🇨🇳\s*", "🇭🇰", s)
        elif has_tw and not has_hk:
            s = re.sub(r"🇨🇳\s*", "🇹🇼", s)
    return re.sub(r"\s{2,}", " ", s).strip()


# ── HAI BỘ QUY TẮC CHUẨN HÓA TÊN NODE RIÊNG BIỆT (LIANGXIN & DJJC) ───────────
# v2.8 — Đồng bộ clean_liangxin_node với worker.js: gọn 1 dòng giữ tuyến, 流媒体 → 🎬, bỏ |BGP/ISP/thành phố thừa, đánh số nối liền 3 chữ số
def clean_liangxin_node(raw_name: str, group_counters: dict | None = None) -> str:
    """
    Quy tắc độc lập Liangxin (khớp 100% cleanLiangxinNode trên worker.js):
    <Cờ> <Quốc gia> [Tuyến] <STT 3 chữ số> [🎬] [Hệ số] - VPNTrinhHg
    - Bỏ BGP + ISP (CUCM, CTCU, CMCU, CTCUCM)
    - Đổi 流媒体/流媒體/解锁/解鎖 → 🎬
    - Xóa hệ số nhân riêng trên SG/JP; các nước khác giữ chuẩn <số>x
    - Bỏ thành phố thừa khi khớp từ điển nước; nước/tuyến mới vẫn giữ nguyên
    - Đánh số nối liền 3 chữ số theo cụm khi truyền group_counters (idempotent)
    """
    if not raw_name: return "Liangxin - VPNTrinhHg"
    try:
        s = re.sub(r"\s*-\s*VPNTrinhHg(?:\s*\(\d+\))?$", "", raw_name.strip()).strip()
        s = normalize_region_flags(s)
        is_sg_or_jp = bool(LX_STRIP_MULT_RE.search(s))
        has_stream = False
        mult = ""
        kept_parts = []

        for raw_part in s.split("|"):
            p = raw_part.strip()
            if not p or p.upper() in LX_DROP_TAGS:
                continue
            if LX_STREAM_RE.search(p):
                has_stream = True
                p = re.sub(r"\s{2,}", " ", LX_STREAM_RE.sub(" ", p)).strip()
            if not p or p.upper() in LX_DROP_TAGS:
                continue

            m_seg = LX_MULT_SEG_RE.match(p)
            if m_seg:
                val = m_seg.group(1) or m_seg.group(2)
                if not is_sg_or_jp and not mult and val:
                    mult = f"{val}x"
                continue

            def _pick_bracket_mult(m):
                nonlocal mult
                val = m.group(1) or m.group(2)
                if not is_sg_or_jp and not mult and val:
                    mult = f"{val}x"
                return ""

            def _pick_inline_mult(m):
                nonlocal mult
                val = m.group(1) or m.group(2)
                if not is_sg_or_jp and not mult and val:
                    mult = f"{val}x"
                return " "

            p = LX_MULT_BRACKET_RE.sub(_pick_bracket_mult, p)
            p = LX_MULT_INLINE_RE.sub(_pick_inline_mult, p)
            p = re.sub(r"^[\s\-_]+|[\s\-_]+$", "", p)
            p = re.sub(r"\s{2,}", " ", p).strip()
            if p:
                kept_parts.append(p)

        core = re.sub(r"\s{2,}", " ", " ".join(kept_parts)).strip()
        if not core:
            fb = normalize_region_flags(re.sub(r"\s*-\s*VPNTrinhHg(?:\s*\(\d+\))?$", "", raw_name.strip()).strip())
            return f"{fb} - VPNTrinhHg" if fb else "Liangxin - VPNTrinhHg"

        num_match = LX_NUM_RE.search(core)
        orig_num = num_match.group(1) if num_match else ""
        if num_match:
            core = LX_NUM_RE.sub(" ", core, count=1)
            core = re.sub(r"^[\s\-_]+|[\s\-_]+$", "", core)
            core = re.sub(r"\s{2,}", " ", core).strip()

        matched_countries = [entry for entry in LX_COUNTRY_CANONICAL if entry[0].search(core)]
        flag_head_match = re.match(r"^([\U0001F1E6-\U0001F1FF]{2})\s*(.*)$", core)
        base_label = core
        has_flag = bool(flag_head_match)

        if len(matched_countries) == 1:
            country_re, target_flag, canon_name, city_re = matched_countries[0]
            has_flag = True
            rest = FLAG_EMOJI_RE.sub(" ", core)
            rest = country_re.sub(" ", rest)
            if city_re is not None:
                rest = city_re.sub(" ", rest)
            rest = re.sub(r"^[\s\-_·]+|[\s\-_·]+$", "", rest)
            rest = re.sub(r"\s{2,}", " ", rest).strip()
            base_label = f"{target_flag} {canon_name}{rest}" if rest else f"{target_flag} {canon_name}"
        elif flag_head_match:
            f = flag_head_match.group(1)
            r = re.sub(r"^[\s\-_·]+|[\s\-_·]+$", "", flag_head_match.group(2))
            r = re.sub(r"\s{2,}", " ", r).strip()
            base_label = f"{f} {r}" if r else f

        badges = " ".join(x for x in ("🎬" if has_stream else "", mult) if x)
        num_str = ""
        if isinstance(group_counters, dict):
            if orig_num or has_flag:
                group_key = f"{base_label}|{badges}"
                group_counters[group_key] = group_counters.get(group_key, 0) + 1
                num_str = str(group_counters[group_key]).zfill(3)
        elif orig_num:
            num_str = orig_num.zfill(3)

        final_body = re.sub(r"\s{2,}", " ", " ".join(x for x in (base_label, num_str, badges) if x)).strip()
        return f"{final_body} - VPNTrinhHg"
    except Exception:
        fallback = normalize_region_flags(raw_name.strip())
        return fallback if "VPNTrinhHg" in fallback else f"{fallback} - VPNTrinhHg"

def clean_djjc_node(raw_name: str) -> str:
    if not raw_name: return "DJJC - VPNTrinhHg"
    try:
        s = re.sub(r"\s*-\s*VPNTrinhHg$", "", raw_name.strip()).strip()
        s = re.sub(r"(\d+(?:\.\d+)?)\s*倍率?", r"\1x", s)
        def _pad_dj_num(m):
            num = m.group(1)
            return "0" + num
        s = re.sub(r"(?<![\d.])(\d{1,2})(?:\s*号)?(?![\d.xX])", _pad_dj_num, s)
        return f"{normalize_region_flags(s)} - VPNTrinhHg"
    except Exception:
        fallback = normalize_region_flags(raw_name.strip())
        return fallback if "VPNTrinhHg" in fallback else f"{fallback} - VPNTrinhHg"

def is_kitty_source(s: str) -> bool:
    s = str(s or "").lower()
    return "kitty" in s or s == "kt" or "oosaka" in s or bool(re.search(r"tohno-\d+\.top", s))

def clean_kitty_node(raw_name: str) -> str:
    if not raw_name: return "Kitty - VPNTrinhHg"
    try:
        s = re.sub(r"\s*-\s*VPNTrinhHg$", "", raw_name.strip()).strip()
        for eng, cn, default_flag in KITTY_COUNTRY_MAP:
            pattern = rf"({eng})\s*(\d+)"
            m = re.search(pattern, s, re.IGNORECASE)
            if m:
                num = m.group(2)
                return f"{default_flag} VIP {cn} {num} - VPNTrinhHg"
        fallback = normalize_region_flags(raw_name.strip())
        return fallback if "VPNTrinhHg" in fallback else f"{fallback} - VPNTrinhHg"
    except Exception:
        fallback = normalize_region_flags(raw_name.strip())
        return fallback if "VPNTrinhHg" in fallback else f"{fallback} - VPNTrinhHg"
def clean_universal_node(raw_name: str) -> str:
    """Quy tắc chuẩn hóa tự động: Lọc sạch tên rác, giữ nguyên tên node gốc và tự động nối đuôi - VPNTrinhHg"""
    if not raw_name: return "VPN - VPNTrinhHg"
    s = re.sub(r"\s*-\s*VPNTrinhHg$", "", raw_name.strip()).strip()
    return f"{normalize_region_flags(s)} - VPNTrinhHg"
# Danh sách từ khóa node rác/quảng cáo cần loại bỏ sạch (tránh từ đơn âm "群", "频道" làm rơi node "集群", "群马")
ADS_AND_INFO_KEYWORDS = [
    "剩余流量", "已用流量", "套餐总量", "距离下次重置", "套餐到期", "认准官网", "官网地址", "官网", "kitty.fo",
    "SKYLUMO", "如果现在只能看到", "立即更新教程", "交流群", "官方群", "电报群", "TG群", "售后群", "官方频道", "通知频道", "公告"
]
def is_spam_node(name: str) -> bool:
    if not name: return True
    return any(kw in name for kw in ADS_AND_INFO_KEYWORDS)
# ── Process b64 (Tự động nhận diện nguồn: Liangxin / DJJC / Kitty / Custom V7-V8) ──
def process_b64(raw_b64: str, provider_name: str, hy2_pin_cache: dict | None = None):
    raw_trim = (raw_b64 or "").strip()
    if not raw_trim:
        print("  [!] Dữ liệu nguồn rỗng"); return "", "", ""
    is_plain_json = raw_trim.startswith("{") and '"outbounds"' in raw_trim
    is_plain_yaml = bool(re.search(r"(?:^|\n)\s*proxies\s*:", raw_trim))
    is_plain_uri = bool(re.search(r"^(?:vmess|vless|trojan|ss|hysteria2|hy2|tuic|anytls)://", raw_trim, re.IGNORECASE | re.MULTILINE))
    if is_plain_json or is_plain_yaml or is_plain_uri:
        decoded = raw_trim
    else:
        b64_clean = re.sub(r"\s+", "", raw_trim)
        pad = b64_clean + "=" * ((-len(b64_clean)) % 4)
        try:
            decoded = base64.b64decode(pad).decode("utf-8", errors="ignore")
        except Exception as e:
            print(f"  [!] b64 decode error: {e}"); return "", "", ""
    proxy_list = []
    hy2_line_refs = []
    seen_names = {}
    lx_counters = {}
    new_b64_lines = [INFO_VLESS_PREFIX + urllib.parse.quote(n, safe="") for n in INFO_NODES]
    raw_custom_singbox = ""

    # TRƯỜNG HỢP 1: Nguồn trả về JSON Sing-box (như Liangxin và DJJC outbounds)
    if decoded.strip().startswith("{") and '"outbounds"' in decoded:
        try:
            sb_data = json.loads(decoded)
            p_lower = provider_name.lower()
            is_custom_prov = p_lower in ("custom_v7", "custom_v8", "custom_source", "v7", "v8")
            kept_outbounds = []
            renamed_map = {}

            for ob in sb_data.get("outbounds", []):
                old_name = ob.get("tag", "")
                ob_type = ob.get("type", "")
                if ob_type in ("selector", "urltest", "direct", "block", "dns"):
                    kept_outbounds.append(ob)
                    continue
                if is_spam_node(old_name): continue
                if ob.get("server") in ("127.0.0.1", "1.1.1.1"): continue

                if is_kitty_source(p_lower):
                    new_name = clean_kitty_node(old_name)
                elif "liangxin" in p_lower or p_lower == "lx" or "7777699.xyz" in p_lower:
                    new_name = clean_liangxin_node(old_name, lx_counters)
                elif "djjc" in p_lower or p_lower == "dj":
                    new_name = clean_djjc_node(old_name)
                else:
                    new_name = clean_universal_node(old_name)

                if new_name in seen_names:
                    seen_names[new_name] += 1
                    new_name = f"{new_name} ({seen_names[new_name]})"
                else:
                    seen_names[new_name] = 1

                renamed_map[old_name] = new_name
                ob_copy = dict(ob)
                ob_copy["tag"] = new_name
                kept_outbounds.append(ob_copy)

                p_type = ob.get("type")
                if p_type in ("hysteria2", "hy2"):
                    tls = ob.get("tls", {})
                    fp_val = tls.get("fingerprint") or (tls.get("utls") or {}).get("fingerprint")
                    px = {
                        "name": new_name, "type": "hysteria2", "server": ob.get("server"),
                        "port": int(ob.get("server_port") or 443), "password": ob.get("password"),
                        "udp": True, "skip-cert-verify": bool(tls.get("insecure"))
                    }
                    if tls.get("server_name"): px["sni"] = tls["server_name"]
                    if fp_val:                 px["fingerprint"] = str(fp_val)
                    if tls.get("alpn"):        px["alpn"] = tls["alpn"] if isinstance(tls["alpn"], list) else [str(tls["alpn"])]
                    obfs = ob.get("obfs", {})
                    if obfs.get("type"): px["obfs"] = obfs["type"]
                    if obfs.get("password"): px["obfs-password"] = obfs["password"]
                    mport = ob.get("mport") or ob.get("ports") or ob.get("server_ports")
                    if mport:
                        if isinstance(mport, list):
                            mport = ",".join(str(x).replace(":", "-") for x in mport)
                        px["mport"] = str(mport)
                        px["ports"] = str(mport)
                    proxy_list.append(px)
                    uri = proxy_to_uri(px)
                    if uri:
                        hy2_line_refs.append((len(new_b64_lines), px))
                        new_b64_lines.append(uri)

                elif p_type == "vless":
                    tls_obj = ob.get("tls", {})
                    transport_obj = ob.get("transport", {})
                    flow = ob.get("flow", "")
                    sec_type = "none"
                    reality_obj = tls_obj.get("reality", {})
                    
                    px = {
                        "name": new_name,
                        "type": "vless",
                        "server": ob.get("server"),
                        "port": int(ob.get("server_port") or 443),
                        "uuid": ob.get("uuid"),
                        "udp": True,
                    }
                    if flow:
                        px["flow"] = flow
                    
                    utls = tls_obj.get("utls", {})
                    fp = utls.get("fingerprint", "")
                    if fp:
                        px["client-fingerprint"] = fp
                    
                    sni = tls_obj.get("server_name", "")
                    if sni:
                        px["servername"] = sni

                    if tls_obj.get("enabled"):
                        px["tls"] = True
                        if reality_obj.get("enabled") or reality_obj.get("public_key"):
                            sec_type = "reality"
                            ro = {}
                            if reality_obj.get("public_key"):
                                ro["public-key"] = reality_obj["public_key"]
                            if reality_obj.get("short_id"):
                                ro["short-id"] = reality_obj["short_id"]
                            if ro:
                                px["reality-opts"] = ro
                        else:
                            sec_type = "tls"
                        if tls_obj.get("insecure"):
                            px["skip-cert-verify"] = True

                    tr_type = transport_obj.get("type", "tcp")
                    if tr_type == "ws":
                        px["network"] = "ws"
                        ws_path = transport_obj.get("path", "/")
                        ws_headers = transport_obj.get("headers", {})
                        ws_host = ws_headers.get("Host") or sni or px["server"]
                        px["ws-opts"] = {
                            "path": ws_path,
                            "headers": {"Host": ws_host}
                        }
                    elif tr_type == "grpc":
                        px["network"] = "grpc"
                        px["grpc-opts"] = {
                            "grpc-service-name": transport_obj.get("service_name", "")
                        }
                    else:
                        px["network"] = "tcp"

                    proxy_list.append(px)

                    # Tạo URI VLESS hoàn chỉnh đưa vào new_b64_lines
                    params = []
                    if tr_type == "ws":
                        params.append("type=ws")
                        ws_path = transport_obj.get("path", "/")
                        ws_headers = transport_obj.get("headers", {})
                        ws_host = ws_headers.get("Host") or sni or px["server"]
                        params.append(f"path={urllib.parse.quote(ws_path)}")
                        if ws_host:
                            params.append(f"host={urllib.parse.quote(ws_host)}")
                    elif tr_type == "grpc":
                        params.append("type=grpc")
                        service_name = transport_obj.get("service_name", "")
                        if service_name:
                            params.append(f"serviceName={urllib.parse.quote(service_name)}")
                    else:
                        params.append("type=tcp")

                    params.append(f"security={sec_type}")
                    if sec_type == "reality":
                        if reality_obj.get("public_key"):
                            params.append(f"pbk={reality_obj['public_key']}")
                        if reality_obj.get("short_id"):
                            params.append(f"sid={reality_obj['short_id']}")
                        if sni:
                            params.append(f"sni={sni}")
                        if fp:
                            params.append(f"fp={fp}")
                    elif sec_type == "tls":
                        if sni:
                            params.append(f"sni={sni}")
                        if fp:
                            params.append(f"fp={fp}")
                        if tls_obj.get("insecure"):
                            params.append("insecure=1")

                    if flow:
                        params.append(f"flow={flow}")

                    query_str = "&".join(params)
                    vless_uri = f"vless://{px['uuid']}@{px['server']}:{px['port']}?{query_str}#{urllib.parse.quote(new_name)}"
                    new_b64_lines.append(vless_uri)

            # Bảo toàn nguyên vẹn cấu trúc Sing-box gốc (dns, route, experimental) cho nguồn Custom V7/V8
            if is_custom_prov and kept_outbounds:
                info_obs = [
                    {
                        "type": "vless", "tag": f"{name} § {i}",
                        "server": "127.0.0.1", "server_port": 1,
                        "uuid": "00000000-0000-0000-0000-000000000000", "packet_encoding": "xudp",
                        "tls": {"enabled": True, "server_name": "vpntrinhhg.pages.dev"},
                    }
                    for i, name in enumerate(INFO_NODES)
                ]
                valid_group_tags = {ob.get("tag") for ob in kept_outbounds if ob.get("tag")}
                for ob in kept_outbounds:
                    if isinstance(ob.get("outbounds"), list):
                        ob["outbounds"] = [
                            renamed_map.get(n, n) for n in ob["outbounds"]
                            if n in renamed_map or n in valid_group_tags or n in ("direct", "block", "dns-out")
                        ]
                    if ob.get("default") in renamed_map:
                        ob["default"] = renamed_map[ob["default"]]
                if isinstance(sb_data.get("route"), dict):
                    if sb_data["route"].get("final") in renamed_map:
                        sb_data["route"]["final"] = renamed_map[sb_data["route"]["final"]]
                    for r_item in sb_data["route"].get("rules", []):
                        if isinstance(r_item, dict) and r_item.get("outbound") in renamed_map:
                            r_item["outbound"] = renamed_map[r_item["outbound"]]
                if isinstance(sb_data.get("dns"), dict):
                    for s_item in sb_data["dns"].get("servers", []):
                        if isinstance(s_item, dict) and s_item.get("detour") in renamed_map:
                            s_item["detour"] = renamed_map[s_item["detour"]]
                sb_data["outbounds"] = kept_outbounds[:5] + info_obs + kept_outbounds[5:]
                raw_custom_singbox = json.dumps(sb_data, ensure_ascii=False, indent=2)

        except Exception as e:
            print(f"  [!] Lỗi parse Singbox JSON: {e}")
            return "", "", ""

    # TRƯỜNG HỢP 1B: Nguồn trả về Clash YAML (có mục proxies:)
    elif re.search(r"(?:^|\n)\s*proxies\s*:", decoded):
        try:
            y_data = yaml.safe_load(decoded)
            p_lower = provider_name.lower()
            for px in (y_data.get("proxies") or [] if isinstance(y_data, dict) else []):
                if not isinstance(px, dict): continue
                old_name = str(px.get("name") or "")
                if is_spam_node(old_name) or px.get("server") in ("127.0.0.1", "1.1.1.1"): continue
                if is_kitty_source(p_lower):
                    new_name = clean_kitty_node(old_name)
                elif "liangxin" in p_lower or p_lower == "lx" or "7777699.xyz" in p_lower:
                    new_name = clean_liangxin_node(old_name, lx_counters)
                elif "djjc" in p_lower or p_lower == "dj":
                    new_name = clean_djjc_node(old_name)
                else:
                    new_name = clean_universal_node(old_name)
                seen_names[new_name] = seen_names.get(new_name, 0) + 1
                if seen_names[new_name] > 1:
                    new_name = f"{new_name} ({seen_names[new_name]})"
                px_copy = dict(px)
                px_copy["name"] = new_name
                if px_copy.get("ports") or px_copy.get("mport"):
                    hop = str(px_copy.get("ports") or px_copy.get("mport"))
                    px_copy["ports"] = hop
                    px_copy["mport"] = hop
                proxy_list.append(px_copy)
                uri_line = proxy_to_uri(px_copy)
                if uri_line:
                    if str(px_copy.get("type") or "").lower() in ("hysteria2", "hy2"):
                        hy2_line_refs.append((len(new_b64_lines), px_copy))
                    new_b64_lines.append(uri_line)
        except Exception as e:
            print(f"  [!] Lỗi parse YAML: {e}")
            return "", "", ""

    # TRƯỜNG HỢP 2: Nguồn trả về danh sách URI truyền thống
    else:
        lines = [l.strip() for l in decoded.splitlines() if l.strip() and "://" in l]
        for line in lines:
            if "127.0.0.1" in line or "://" not in line: continue
            old_name = urllib.parse.unquote(line.split("#", 1)[-1]) if "#" in line else None
            if is_spam_node(old_name): continue

            # v2.6 — 2026-11-06 21:10 (UTC+7) — Nhận diện nguồn Liangxin mới (7777699.xyz / OwO), đọc provider metadata và hỗ trợ ?hg=
            p_lower = provider_name.lower()
            if is_kitty_source(p_lower):
                new_name = clean_kitty_node(old_name)
            elif "liangxin" in p_lower or p_lower == "lx" or "7777699.xyz" in p_lower:
                new_name = clean_liangxin_node(old_name, lx_counters)
            elif "djjc" in p_lower or p_lower == "dj":
                new_name = clean_djjc_node(old_name)
            else:
                new_name = clean_universal_node(old_name)

            if new_name in seen_names:
                seen_names[new_name] += 1
                new_name = f"{new_name} ({seen_names[new_name]})"
            else:
                seen_names[new_name] = 1

            uri_base = line.split("#")[0]
            new_line = uri_base + "#" + urllib.parse.quote(new_name or "", safe="")
            proxy = uri_to_proxy(new_line)
            if proxy:
                proxy_list.append(proxy)
                if proxy.get("type") in ("hysteria2", "hy2"):
                    hy2_line_refs.append((len(new_b64_lines), proxy))
                    if normalize_hex_fp(proxy.get("fingerprint")):
                        new_line = proxy_to_uri(proxy) or new_line
            new_b64_lines.append(new_line)
    hy2_enriched = enrich_missing_hy2_fingerprints(proxy_list, cache=hy2_pin_cache)
    if hy2_enriched:
        print(f"  [Hy2] Enriched {hy2_enriched} Hysteria2 node(s) with TLS SHA-256 pin")
    for idx, px_ref in hy2_line_refs:
        if normalize_hex_fp(px_ref.get("fingerprint")):
            updated_uri = proxy_to_uri(px_ref)
            if updated_uri:
                new_b64_lines[idx] = updated_uri
    new_b64 = base64.b64encode("\n".join(new_b64_lines).encode("utf-8")).decode("ascii")
    print(f"  Parsed {len(proxy_list)} real proxies")
    p_low = provider_name.lower()
    if is_kitty_source(p_low):
        mode = "kitty"
    elif "liangxin" in p_low or p_low == "lx" or "7777699.xyz" in p_low:
        mode = "liangxin"
    elif "djjc" in p_low or p_low == "dj":
        mode = "djjc"
    elif p_low in ("custom_v7", "v7"):
        mode = "custom_v7"
    elif p_low in ("custom_v8", "v8"):
        mode = "custom_v8"
    else:
        mode = "combo"
    yaml_str    = build_yaml(proxy_list, mode)        if proxy_list else ""
    singbox_str = raw_custom_singbox if raw_custom_singbox else (build_singbox_full(proxy_list, mode) if proxy_list else "")
    return new_b64, yaml_str, singbox_str

# ── Parse traffic ─────────────────────────────────────────────────────────────
def parse_traffic(header: str) -> dict:
    def gi(p): m = re.search(p, header or ""); return int(m.group(1)) if m else 0
    up, dn, tot, exp = gi(r"upload=(\d+)"), gi(r"download=(\d+)"), gi(r"total=(\d+)"), gi(r"expire=(\d+)")
    used_gb  = (up + dn) / 1_073_741_824
    total_gb = tot       / 1_073_741_824
    pct      = round((used_gb / total_gb) * 100) if total_gb > 0 else 0
    exp_str  = datetime.datetime.fromtimestamp(exp).strftime("%d/%m/%Y") if exp > 0 else "Vĩnh viễn"
    return {"used": f"{used_gb:.2f}", "total": f"{total_gb:.2f}", "percent": pct, "expire": exp_str}


def is_lock_orig(u_val: str) -> bool:
    s = str(u_val or "").strip().lower()
    return s in ("dabikhoa", "da_bi_khoa")


def extract_source_token(u_val: str) -> str:
    s = str(u_val or "").strip()
    if not s or is_lock_orig(s):
        return ""
    try:
        m_kt = re.search(r'/oosaka/([a-zA-Z0-9_%-]{8,})', s, re.IGNORECASE)
        if m_kt:
            kt_tok = urllib.parse.unquote(m_kt.group(1)).strip()
            if len(kt_tok) >= 6:
                return kt_tok
        parsed_u = urllib.parse.urlparse(s)
        qs = urllib.parse.parse_qs(parsed_u.query)
        qs_low = {str(k).lower(): v for k, v in qs.items()}
        for k in ("owo", "token", "top", "oos", "hg", "liki", "lidj", "kidj", "sub", "key", "auth", "id"):
            if qs_low.get(k) and len(urllib.parse.unquote(qs_low[k][0]).strip()) >= 6:
                return urllib.parse.unquote(qs_low[k][0]).strip()
        for _, v_list in qs.items():
            if v_list:
                dec_v = urllib.parse.unquote(v_list[0]).strip()
                if re.match(r'^[a-zA-Z0-9_-]{12,}$', dec_v):
                    return dec_v
        segs = [x for x in parsed_u.path.split("/") if x]
        if segs:
            last = urllib.parse.unquote(segs[-1]).strip()
            if re.match(r'^[a-zA-Z0-9_-]{16,}$', last) and last.lower() not in ("subscribe", "liangxin", "owo", "v1", "api", "client"):
                return last
    except Exception:
        pass
    return ""


def fetch_upstream_sub(orig_url: str):
    """Ưu tiên Clash YAML (FlClash) để giữ đủ hy2 fingerprint & ports/mport; tự fallback v2rayN/6.23."""
    for ua in ("FlClash/v0.9.3 clash-verge Platform/windows", "v2rayN/6.23"):
        try:
            r = requests.get(orig_url, headers={
                "User-Agent": ua,
                "Accept": "text/html,application/xhtml+xml,application/xml,text/yaml,*/*;q=0.8",
            }, timeout=30)
            if r.status_code == 200:
                txt = r.text.strip()
                if len(txt) >= 500 and "ERROR" not in txt:
                    return r
        except Exception:
            pass
    return None


# ── Main ──────────────────────────────────────────────────────────────────────
def update_all():
    print("=== VPN Trinh Hg — update_sub.py v2.6 ===")
    auth_headers = {"Authorization": f"Bearer {os.environ['WEB_API_SECRET2']}"}
    try:
        res = requests.get(API_LINKS, headers=auth_headers, timeout=15); res.raise_for_status()
        links_db = res.json()
    except Exception as e:
        print(f"[!] Lấy links thất bại: {e}"); sys.exit(1)

    pool_db = []
    try:
        r_pool = requests.get(f"{WORKER_DOMAIN}/api/link_pool", headers=auth_headers, timeout=15)
        if r_pool.status_code == 200:
            pool_db = r_pool.json() if isinstance(r_pool.json(), list) else []
    except Exception:
        pool_db = []

    print(f"Tổng links: {len(links_db)} | Tổng kho nguồn: {len(pool_db)}")
    seen_orig = {}
    seen_prov = {}

    # 1. Nạp metadata provider từ LINK_POOL trước (để có sẵn cấu hình Admin đã xác nhận)
    for pl in pool_db:
        if not isinstance(pl, dict): continue
        for u_key, p_key in (("url", "provider"), ("url2", "provider2"), ("url3", "provider3")):
            u_val = str(pl.get(u_key) or "").strip()
            p_val = str(pl.get(p_key) or "").strip()
            if not u_val or is_lock_orig(u_val): continue
            tok = extract_source_token(u_val)
            if tok:
                seen_orig[tok] = u_val
                if p_val and p_val != "other":
                    seen_prov[tok] = p_val

    # 2. Quét toàn bộ ALL_LINKS (cả chân 1 orig, chân 2 orig2 và chân 3 orig3 của Link Combo)
    for lnk in links_db:
        if not isinstance(lnk, dict): continue
        for u_key, p_key in (("orig", "provider"), ("orig2", "provider2"), ("orig3", "provider3")):
            u_val = str(lnk.get(u_key) or "").strip()
            p_val = str(lnk.get(p_key) or "").strip()
            if not u_val or is_lock_orig(u_val): continue
            tok = extract_source_token(u_val)
            if tok:
                if tok not in seen_orig:
                    seen_orig[tok] = u_val
                if p_val and p_val != "other" and not seen_prov.get(tok):
                    seen_prov[tok] = p_val

    print(f"Link gốc cần fetch: {len(seen_orig)}")
    global_subs_payload = {}
    hy2_pin_cache = {}

    for orig_token, orig_url in seen_orig.items():
        u_low = orig_url.lower()
        saved_p = str(seen_prov.get(orig_token) or "").lower()
        # Ưu tiên 1: Metadata đã được Admin lưu trong LINK_POOL / ALL_LINKS
        if saved_p in ("custom_v7", "v7"):
            provider = "custom_v7"
        elif saved_p in ("custom_v8", "v8"):
            provider = "custom_v8"
        elif saved_p in ("kt", "kitty"):
            provider = "Kitty"
        elif saved_p in ("lx", "liangxin"):
            provider = "Liangxin"
        elif saved_p in ("dj", "djjc"):
            provider = "DJJC"
        # Ưu tiên 2: Tự động nhận diện theo URL khi chưa có saved_p
        elif is_kitty_source(u_low):
            provider = "Kitty"
        elif "liangxin" in u_low or "7777699.xyz" in u_low or "owo=" in u_low or "/api/v1/owo" in u_low:
            provider = "Liangxin"
        elif "djjc" in u_low or "/api/v1/client/subscribe" in u_low:
            provider = "DJJC"
        else:
            provider = "Custom_Source"
        print(f"\n→ [{provider}] token: {orig_token[:12]}... url: {orig_url[:55]}...")
        try:
            r = fetch_upstream_sub(orig_url)
            if not r:
                print(f"  [!] Không tải được payload hợp lệ từ FlClash / v2rayN"); time.sleep(3); continue
            raw_b64   = r.text.strip()
            user_info = r.headers.get("subscription-userinfo", "")
            print(f"  b64/yaml length: {len(raw_b64)} chars")
            if len(raw_b64) < 500 or "ERROR" in raw_b64:
                print("  [!] Bỏ qua - dữ liệu quá ngắn hoặc lỗi"); time.sleep(3); continue
            traffic = parse_traffic(user_info)
            final_b64, final_yaml, final_singbox = process_b64(raw_b64, provider, hy2_pin_cache=hy2_pin_cache)
            try:
                base64.b64decode(final_b64 + "=" * ((-len(final_b64)) % 4))
                print(f"  [OK] b64 ({len(final_b64)} chars)")
            except Exception as e:
                print(f"  [WARN] b64 invalid: {e}, dùng raw"); final_b64 = raw_b64
            global_subs_payload[orig_token] = {
                "body_b64": final_b64, "body_yaml": final_yaml,
                "body_singbox": final_singbox, "info": user_info, "traffic": traffic,
            }
        except Exception as e:
            import traceback; print(f"  [!] Lỗi: {e}"); traceback.print_exc()
        time.sleep(3)

    if global_subs_payload:
        print(f"\n[+] Đang đẩy BATCH {len(global_subs_payload)} links lên KV...")
        try:
            push_res = requests.post(API_BATCH_PUSH, json=global_subs_payload, headers={"Authorization": f"Bearer {os.environ['WEB_API_SECRET2']}"}, timeout=30)
            print(f"  [OK] Batch Push → HTTP {push_res.status_code}")
        except Exception as e: print(f"  [!] Lỗi Batch Push: {e}")
    else:
        print("\n[!] Không có data nào hợp lệ để push.")
    print("\n=== Hoàn thành ===")

if __name__ == "__main__":
    update_all()

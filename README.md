<p align="center"><img src="https://raw.githubusercontent.com/your98k/Icon-Hub/main/icons/Rule-Hub.png" alt="Rule-Hub Logo" width="240"></p>

# Rule-Hub

自用及精选的 **Stash 覆写**合集，专为 Stash 整理与适配。

🌐 **在线覆写画廊**：[your98k.github.io/Rule-Hub](https://your98k.github.io/Rule-Hub/)（支持搜索、标签筛选、一键安装）

✈️ **在线 Stash 配置工坊**：[your98k.github.io/Rule-Hub/builder.html](https://your98k.github.io/Rule-Hub/builder.html)（参考 Tower 塔台分流设计：管理机场订阅与自有节点、内置 ACL4SSR / 871 项在线规则库 / 自建规则集 / 分组补充规则定制，仅导出 Stash 专属 `.yaml` 配置与 `.stoverride` 覆写）

> ⚠️ **带「自定义参数」的覆写需要 Stash 3.7 及以上版本。** 低于 3.7 导入会失败（报错类似 `the override is invalid`）。涉及：Porntube、哔哩哔哩、YouTube、京东、Reven、Telegram、Trakt、去上网、广告拦截整合版、HTTPDNS 防绕行、开屏广告净化、高德地图、百度地图、Pinterest、酷安、百度贴吧、DJ多多、Uki 界面净化、菜鸟、阿里云盘、百度网盘、网易云音乐、微博、小红书、爱奇艺、优酷视频、芒果TV、喜马拉雅、快手、雪球、夸克、得物、盒马、叮咚买菜、京东外卖、银行类、银行金融防 VPN 检测、Soul、Spotify、小宇宙、知乎、拼多多、滴滴出行、闲鱼、粉笔、Keep、转转、财新、携程、淘宝、美柚、中国联通、爱回收、买单侠、爱奇艺体育、中国广电、咪咕视频、QQ音乐、MyBlockAds 等原生参数版覆写。

## 安装

在 Stash 中打开「覆写」→「＋」→「从 URL 下载」，粘贴对应的 Raw 或 CDN 链接，保存并启用。

> 部分覆写需要 MitM：在 Stash 设置中生成并安装 CA 证书，再到 iOS「设置 → 通用 → 关于本机 → 证书信任设置」中完全信任。更新覆写后，请彻底退出对应 App 再重新打开。

## 收录覆写

| 覆写 | 版本要求 | 说明 | Raw | CDN |
| :--- | :--- | :--- | :---: | :---: |
| 菜鸟去广告 | Stash 3.7+ | Stash 原生 `mock` + `response-jq` 净化首页搜索/瀑布流、寄件券、我的页与发现页，3 项原生开关，零外部脚本 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/CaiNiao.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/CaiNiao.stoverride) |
| HTTPDNS 防绕行 | Stash 3.7+ | 纯网络层零 MitM；3 项原生参数分级拦截通用关键词、公有云 HTTPDNS、App 私有调度域及公共 HTTPDNS IP（全带 `no-resolve`），防止绕过 Stash DNS 分流 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/HTTPDNSGuard.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/HTTPDNSGuard.stoverride) |
| Porntube VIP 解锁 | Stash 3.7+ | Yu9191 上游 2026-11-14 四脚本版移植；视频页内嵌播放器按钮（网页播放/lenna/SenPlayer/Infuse/VLC/自定义），5 项原生参数，跳转默认关闭 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Porntube.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Porntube.stoverride) |
| YouTube 去广告增强版 | Stash 3.7+ | 12 项参数（10 开关 + 字幕/歌词翻译 + 首页补强），内嵌脚本 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/YouTube-ADBlock-Enhanced.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/YouTube-ADBlock-Enhanced.stoverride) |
| 哔哩哔哩去广告 | Stash 3.7+ | Biliverse v0.7.5 移植，32 项原生参数，无需 BoxJS；内置 8 条 QUIC 拦截 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Bilibili.ADBlock.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Bilibili.ADBlock.stoverride) |
| BiliBili Global 原生参数版 | Stash 3.7+ | Biliverse Global v0.9.3；10 项原生参数：CDN 类型、四地区开关、四地区策略名称及日志。内嵌核心脚本，固定版本 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/BiliBili.Global.Native.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/BiliBili.Global.Native.stoverride) |
| Biliverse Enhanced 原生参数版 | Stash 3.7+ | Biliverse Enhanced v0.6.4；21 项原生参数（首页顶栏/标签页/底部导航、分区、我的页、iPad 页、日志）。**默认保留 App 内「自定义标签页」保存的顺序**，需接管时打开「首页标签页优先采用本覆写参数」；另可选配置优先来源 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Biliverse.Enhanced.Native.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Biliverse.Enhanced.Native.stoverride) |
| Biliverse Redirect 原生参数版 | Stash 3.7+ | Biliverse Redirect v0.2.25；5 项原生参数选港澳台 OverseaVideo / 国际版 BStar / 大陆 PCDN / MCDN 目标主机名。修正上游覆写残留的 Loon/Surge `header` 动作与 `{{{Host.X}}}` 模板，改为 Stash `transparent` 并保留原路径与签名 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Biliverse.Redirect.Native.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Biliverse.Redirect.Native.stoverride) |
| Pinterest 去广告 | Stash 3.7+ | Stash 原生参数化 `response-jq`；2 项原生开关分别控制首页瀑布流与「更多探索」推广位过滤，对字段缺失、`null` 及非数组结构原样放行 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Pinterest.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Pinterest.stoverride) |
| iRingo Location 定位 | Stash 3.7+ | NSRingo Location v4.3.2；2 项原生参数（定位地区、日志等级）。**上游该覆写写的是 `releases/latest`，而 GeoServices 已并入 MapKit、最新版删除了 `/pep/gcc` 处理**，照原样装等于空跑；本版把脚本固定到仍实现定位改写的 v4.3.2 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/iRingo.Location.Native.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/iRingo.Location.Native.stoverride) |
| 红果短剧去广告 | 通用 | 域名拦截，不改动全局 IPv6/DNS | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/HongGuo.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/HongGuo.stoverride) |
| 番茄小说去广告 | 通用 | 50 条域名拦截（广告 SDK / 埋点上报 / 素材下发 / 抖音引流），全部 `no-track`；**不做 MitM 与改写**——该 App 有证书校验，一开 MitM 就断网 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/DragonRead.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/DragonRead.stoverride) |
| Trakt 增强 | Stash 3.7+ | DemoJameson Loon 插件移植：页面与海报中文化、历史剧集按剧合并、详情页 Forward/Infuse/Rex 跳转；12 项原生参数，13 条脚本路由，脚本每日同步上游 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Trakt.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Trakt.stoverride) |
| 腾讯视频净化 | iOS/tvOS 3.2.5+ | 开屏/暂停/底部推荐广告过滤；脚本每日自动同步上游 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/TxvideoAD.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/TxvideoAD.stoverride) |
| Telegram 链接跳转 | Stash 3.7+ | t.me 等链接 307 跳转至所选 Telegram 客户端，3 项原生参数 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Telegram.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Telegram.stoverride) |
| 京东去广告 + 比价 | Stash 3.7+ | 原生 `mock` + `response-jq` 去广告与慢慢买历史价格，6 项原生参数 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/JingDong.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/JingDong.stoverride) |
| 虎扑去广告 | iOS/tvOS 2.8+ | Stash 原生 jq，不依赖远程脚本；勿与其他虎扑规则叠加 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/HuPu.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/HuPu.stoverride) |
| 百度地图去广告 | Stash 3.7+ | Stash 原生 `mock` + `response-jq` 净化开屏、打车营销、周边推广与我的页，2 项原生开关；需去 SSL Pinning 的签名 IPA 与 MitM，App Store 原版无效 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/BaiduMap.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/BaiduMap.stoverride) |
| 高德地图去广告 | Stash 3.7+ | 纯声明式 `mock` + `response-jq`，零外部脚本，5 项原生开关净化开屏/首页/打车/搜索/地点详情/酒店/我的页，需 MitM | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Amap.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Amap.stoverride) |
| usAge Pro 解锁 | Stash 3.7+ | 改写账号权益接口响应，把 `entitlements.pro.active` 置为有效（/api/v1/me、/api/v1/auth/apple、/api/v1/me/entitlements）；需 MitM，脚本每日同步 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/usAgePro.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/usAgePro.stoverride) |
| Reven 内购解锁 | Stash 3.7+ | 移植 reven.lpx；RevenueCat / Superwall / Adapty 三框架通杀，2 项原生参数（跳过指定 App、注入策略）；MitM 解密后由内嵌脚本透明转发到 Reven 服务替换订阅响应 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Reven.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Reven.stoverride) |
| FilmNoir解锁内购 | Stash 3.7+ | 只对 FilmNoir(app.filmnoir.appstore)生效;请求侧删除 RevenueCat 条件缓存头避免 304,响应侧在真实 customer info 上补写 plus/premier 权益与订阅记录,并清掉 x-signature;9 项原生参数,其他 App 原样放行 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/FilmNoir.Unlock.v2.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/FilmNoir.Unlock.v2.stoverride) |
| 水印猫会员信息解锁 | iOS/tvOS 3.2.5+ | 移植 89996462/Quantumult-X 的 sym.js；实测 App 接口域名为 watersymaoa.zijiemofang.cn（上游的 yunxiaoguo.cn 已弃用，两个域名均已覆盖）；需 MitM，脚本每日同步 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/ShuiYinMao.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/ShuiYinMao.stoverride) |
| 去上网 去广告 | Stash 3.7+ | 76 条域名拦截（实测 30+ 广告联盟，含二进制静态分析才可见的 iytcdn/adiu.amap/mon.toutiao）；开屏广告由自有接口 AES 下发，改为替换响应为空 data 让 App 直接跳过，不破解密钥；4 项原生参数 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/QuShangWang.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/QuShangWang.stoverride) |
| 广告拦截整合版 | Stash 3.7+ | 合并原「纯净广告过滤」与「广告联盟拦截」，去掉两份之间的重复域名（408→362 条），纯网络层零 MitM；五档原生参数：广告与国内联盟、海外联盟与归因、埋点遥测、推送统计、第三方素材；广告档启用 pre-matching 建连前拦截 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/AdBlock.Unified.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/AdBlock.Unified.stoverride) |
| 百度贴吧去广告 | Stash 3.7+ | Stash 原生 `mock` + `response-jq` 净化启动配置/个人页/侧栏/吧首页，protobuf 响应由内嵌精简运行时脚本处理；3 项原生开关；需 MitM | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/BaiduTieba.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/BaiduTieba.stoverride) |
| 多邻国解锁会员 | Stash 3.7+ | 注入 `gold_subscription` 解锁会员,到期时间每次刷新都往后推;4 项原生参数:经验加倍(倍数可选)、限时挑战时长、解锁全部关卡、直接通关(自动跳过 `MATCH_PRACTICE` 与 `SIDE_QUEST_RAMP_UP_PRACTICE` 两类清了会卡加载的练习);mitm 只覆盖 `ios-api-*`,并丢弃 QUIC 强制回落 HTTP/2;需 MitM | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Duolingo.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Duolingo.stoverride) |
| 开屏广告净化 | Stash 3.7+ | 5 条建连前分流 + 11 条 HTTP 引擎规则 + 80 条合并 `mock` + 31 条响应体改写（15 jq + 16 正则替换），覆盖 447 个 MitM 域名；纯声明式无远程脚本，2 项原生参数 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/SplashAdGuard.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/SplashAdGuard.stoverride) |
| 浮现 Floaty 解锁 Pro | Stash 3.7+ | RevenueCat 内购解锁；请求侧删条件缓存头避免 304，响应侧在真实 customer info 上补写 `floaty_pro` / `浮现_pro` 权益并清 `x-signature`；买断按官方结构写（`expires_date` 为 `null`、只写 `non_subscriptions`，且必须带 `transaction_id` / `store_transaction_id`，缺这两项记录会被 SDK 静默丢弃）；3 项原生参数 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Floaty.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Floaty.stoverride) |
| DNS 防泄漏 | Stash 3.7+ | 海外与未归类 DNS 只走一家 DoH 并经指定代理出站（16 个公共上游可选），`geosite:cn` 国内域名分域直连加密 DoH（防拿到海外 CDN IP 击穿 `GEOIP,CN` 导致国内软件误走代理），`geosite:private` 保留 `system` 并放行局域网 53/853；7 个直连引导，拦截外部 53/853。需填「DNS 出口」，无需 MitM；[新手教程](docs/DNSLeakGuard-新手教程.md) · [设置与验证](docs/DNSLeakGuard.md) | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/DNSLeakGuard.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/DNSLeakGuard.stoverride) |
| DNS 防泄漏（私人 DoH 版） | Stash 3.7+ | 纯自定义私人 DoH 版：移除公共海外上游防抢跑，支持 3 槽（域名/IPv4，可配海外/国内与代理/直连），国内默认阿里 DoH（可关）；勿与标准版同时启用。[设置与自定义说明](docs/DNSLeakGuard.md) | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/DNSLeakGuard_Custom.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/DNSLeakGuard_Custom.stoverride) |
| 志愿汇去广告 | Stash 3.7+ | 静态度量 iOS 5.9.5，拦 11 家广告 SDK（AnyThink/TopOn、GDT、快手、趣盟、Smartdigimkt、AdGain/YFAds、BeiZi、Tianmu、AdScope、JADYun、穿山甲）共 50 条域名规则；**纯域名层不开 MitM**——包内含 Wultra SSLPinning，碰自有 API 会让登录打卡失效；推送通道单列放行。2 项原生参数 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Volunteer.AdBlock.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Volunteer.AdBlock.stoverride) |
| Uki 界面净化 | Stash 3.7+ | 纯声明式 `mock` + `response-jq` 净化开屏、弹窗、各类横幅、娱乐浮窗、个人页推广与搜索推荐词，零外部脚本，4 项分模块开关，需 MitM | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/UkiPure.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/UkiPure.stoverride) |
| 银行金融 防 VPN 检测 | Stash 3.7+ | 138 个银行、支付清算、CFCA 与主流证券域名直连 + Fake-IP 真实解析放行 + 本地/国内直连 DNS + 全端口免 MitM，2 项原生参数，零脚本；需配合开启「仅使用 Tunnel 代理」，真机实测工/农/招/云闪付通过，建设银行无效 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/BankVPNGuard.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/BankVPNGuard.stoverride) |

## 使用要点

- **Porntube**：播放器按钮注入在视频页，「自定义」填完 Scheme 必须点「保存」，由页面请求 `/porntube-scheme` 写回本地存储，留空不覆盖。跳转默认关闭，想解锁后自动唤起播放器才把「播放器跳转」改成 yes。需信任 MitM CA；站点走 QUIC 时脚本不触发。**不要与旧版 Porntube 覆写同时启用**——同名脚本会互相顶掉，异名脚本会各触发一次导致双重改写。
- **YouTube**：默认关闭字幕/歌词翻译；介意字幕或歌词内容外发时请保持关闭。「首页信息流补强」误删正常卡片时可关闭；不要与其他 YouTube 去广告覆写同时启用。
- **哔哩哔哩**：开屏广告若重新出现，多为 QUIC 绕过；覆写已内置 8 条 QUIC REJECT 规则。去广告未生效时，把「[调试] 日志等级」调到 INFO 查看脚本日志；不要与其他 B 站去广告覆写叠加。
- **BiliBili Global**：在覆写「参数」中设置。大陆默认 DIRECT，港澳台填写现有节点或策略组名；开关开启但策略名为空时，该地区跳过自动探测。停用原版 Global，避免重复处理。核心脚本固定 v0.9.3，不随上游自动更新；文件约 1.16 MB。已完成静态与模拟测试，未做真机播放联调。
- **Biliverse Enhanced**：需信任 MitM CA。首页标签页默认跟随 App 分区页「自定义标签页」保存的顺序；只有在参数里打开「首页标签页优先采用本覆写参数」后，才会用覆写里的标签参数覆盖。列表类参数（标签页、分区、我的页各项）用英文逗号分隔，可选值清单写在参数说明里——Stash 参数只有输入框/单选/开关三种控件，没法做勾选。界面没变化时先确认 App「我的 → Biliverse 哔哩万象」入口是否正常。
- **Biliverse Redirect**：只改视频 CDN 主机名，不改分流规则。需要设备支持重定向主机名（Stash 走 `transparent`，无需额外开关）。港澳台、国际版、大陆 PCDN/MCDN 分开选，选到的域名必须是官方列表里的真实 CDN 主机名。与「链接重定向合集」（`Redirect.stoverride`）是两份不同东西，不冲突。
- **Pinterest**：纯 `body-rewrite`，需信任 MitM CA，无参数。只剔除 `is_promoted` 显式为 `true`/`"true"` 的条目；字段缺失或为 `null` 时保留，避免 Pinterest 改字段后整条瀑布流被清空。若广告又出现，先在 Stash 连接记录里确认接口路径是否已从 `/v3/feeds/home/` 变更。
- **iRingo Location**：把「基于网络的地区检测」结果固定为所选国家/地区代码，`AUTO` 表示保留 Apple 原始返回。需信任 MitM CA。覆写自带一条 `DOMAIN,gspe1-ssl.ls.apple.com,DIRECT` 规则。**脚本只在响应 `Content-Type` 属于 XML/plist 族时改写 `/pep/gcc`**（`text/plain` 不触发），这是上游实现的分支条件；定位没变化时先在连接记录里确认该请求的响应类型与域名。脚本已固定在 v4.3.2，不会跟随上游（上游已移除定位功能）。
- **腾讯视频**：首次使用需卸载重装 App，并冷启动 2–3 次；脚本每 24 小时自动拉取，无需手动更新。
- **京东**：保持「获取慢慢买 Cookie」参数开启，在慢慢买 App「我的」页刷新一次即可获取 Cookie。
- **usAge Pro**：需信任 MitM CA；启用后彻底结束 App 再重新打开。脚本由云端拉取、每 24 小时自动更新，无需手动改本地文件；与其他同名脚本（`usage-pro`）不要重复启用。
- **Reven**：需信任 MitM CA；Adapty 需卸载重装 App 才生效。解锁后报错或闪退的 App（如 Filebar），把它的 UA 关键词填进「跳过指定 App」，多个用英文逗号分隔，填 `-` 表示全解锁；lifetime 没解成功时把「注入策略」换成 `lifetime_sub` 再试。不要与 Loon 版插件同时启用。
- **Telegram**：「代理指向的策略」须填写当前配置中已存在的策略组或节点名。
- **菜鸟**：Stash 原生实现（1 条 AMDC `AND` 规则 + 3 条 `mock` + 4 条 `response-jq` 响应改写），支持 3 项开关，无远程脚本，只需信任 MitM CA。首页若仍有广告位残留，多为 App 走 QUIC 或没有彻底退出 App 重进。
- **番茄小说**：纯域名拦截，无需 MitM，不改 DNS/IPv6。**该 App 有 SSL Pinning**：一旦覆写里出现 `mitm`（哪怕只列域名、没有任何改写动作），App 就会报「网络出错，请点击重试」。所以路径级秒拒与响应体清理都上不了，只保留域名层。开屏、章末这类走自己接口的广告去不掉；广告 SDK、埋点、素材、引流入口已全部拦死。
- **去上网**：开屏广告由 App 自有接口 `qudaapi.8quan.com` 下发，响应为 AES-CBC 密文（密钥运行时绑定，静态拿不到）。覆写不对抗加密，而是把 400–600 字节的那个响应替换成空 `data` 的合法 JSON，App 解密时无内容可显示，直接跳过开屏。**范围别调宽**：`<600` 会连 190 字节的初始化响应一起替换，可能导致 App 起不来。脚本会把最后一次命中的长度写进 `qd_skip_log`；若 App 更新后开屏复活，先读这个值再按实际长度调整。
- **Trakt**：需信任 MitM CA 并开启 MitM，否则脚本不触发。12 项参数与上游 Loon 插件一一对应；「篡改应用授权」默认关闭，仅在第三方 App 报连接数超限时开启。「翻译引擎」选 DeepLX 可免翻墙但较慢。不要与 Loon 版 Trakt 插件同时启用——同名请求会被两边各改写一次。
- **广告拦截整合版**：原「纯净广告过滤」（AdFilter）与「广告联盟拦截」（AdSDKShield）已合并为本文件，两个旧文件已删除，旧链接不要再启用。纯网络层拦截，零 MitM，五档参数（广告与国内联盟、海外联盟与归因、埋点遥测、推送统计、第三方素材）；广告与国内联盟档用 `pre-matching` 在建连前直接拒绝，带「直连放行」选项的档位不走 pre-matching（否则配置加载失败）。建议在覆写列表里**排到其他去广告覆写前面**，以免广告连接先被其他规则放行；启用后不要再叠加同类去广告覆写，重复匹配只是白耗性能。
- **水印猫**：只改写会员字段（isPurchasedSubscribe、waterVipInfo、maskMobile、nickName），需信任 MitM CA；脚本每 24 小时从仓库内的 `Stash/ShuiYinMao.stash.js` 同步，内嵌 payload 仅作离线兜底。**域名会变**：上游脚本写的是 yunxiaoguo.cn，实测 App 已改用 zijiemofang.cn，覆写已同时覆盖两者；若日后又失效，先在 Stash 的连接记录里看 App 实际连哪个域名，再据此调整 mitm 与 match，不要只信脚本注释。
- **多邻国**（`Duolingo.stoverride`）：解锁会员，必须开 MitM。早期 iOS 7.149.2 只要解密就弹「登录期限已过」并强制登出（请求全 200，说明是 App 客户端判断），该版本一度下线；Stash 内核修复后已重新上架并实测可用。原先的纯去广告版（只拦域名、零 MitM）已下架。残留广告多为 App 走了 HTTP/3，或被系统缓存，彻底退出重进即可。
- **浮现 Floaty**：需信任 MitM CA；改完参数要彻底退出 App 再打开（RevenueCat 会缓存 customerInfo，不冷启不会重新拉）。「订阅形态」决定注入哪种记录：年度/月度写 `subscriptions`，永久买断写 `non_subscriptions` 且 `expires_date` 为 `null`——买断若写进 `subscriptions` 或给了未来到期时间，客户端会当成订阅，永久判定永远不成立。买断形态下 Customer Center 的购买卡依赖那条记录的 `transaction_id` / `store_transaction_id`：缺任一字段整条会被静默丢弃，表现为会员功能正常但页面显示「未找到订阅」。
- **DNS 防泄漏**：必须先在参数里填「DNS 出口」（配置里真实存在的节点或策略组），不填不生效；不知道怎么填就抄 Stash 首页「代理」里正在用的那个名字，[新手教程](docs/DNSLeakGuard-新手教程.md) 有一分钟清单。默认海外与未归类域名走选定的代理 DoH 上游，`geosite:cn` 国内域名走「国内域名 DNS」（默认阿里 `223.6.6.6` 直连加密 DoH）拿到大陆 IP 以确保 `GEOIP,CN` 正常直连、不让国内软件误走代理；`geosite:private` 走 `system` 并放行局域网 53/853。引导 DNS 默认阿里 `223.6.6.6`——它是直连出站、国内可达；换成 Cloudflare/Google 的引导在国内网络常连不通，表现为节点域名解析失败、整条 VPN 起不来。上游选带「拦」字的（Cloudflare 1.1.1.2 / 1.1.1.3、AdGuard 去广告档与拦成人档）会真的屏蔽域名，个别 App 可能因此报错；AdGuard 的「不过滤」档不做任何过滤。IPv6 上游要求节点支持 IPv6。依赖自定义公司/校园专用域名分域解析的场景，注意原 `nameserver-policy` 会被替换。有私人 DoH 需求请改用独立覆写 `DNSLeakGuard_Custom.stoverride`（支持 3 个域名/IPv4 槽，与标准版二选一，不要同时启用）。
- **志愿汇**：纯域名拦截，无需 MitM，也不改任何接口响应。**不要**给它开 MitM——该 App 带 Wultra SSL Pinning，解密自有域名会让登录、打卡、志愿时长全部失效。推送通道（友盟 utoken、个推/个验）已单列放行，拦掉会收不到活动与审核通知；「统计与埋点」只覆盖日志上报端点。若某版本启动变慢，把「广告拦截方式」从 pre-matching 切成 REJECT。
- **开屏广告净化**（`SplashAdGuard.stoverride`）：纯声明式规则与响应改写，无远程脚本，需信任 MitM CA。提供 2 项原生参数：「纯广告域拦截方式」控制 5 条建连前 `pre-matching` 规则（默认 `REJECT-DROP`）；「响应体结构化广告净化」控制全部 15 条 `response-jq` 清洗逻辑（默认开启），遇个别应用布局异常时可关闭排查。
- **Uki 界面净化**（`UkiPure.stoverride`）：纯声明式 `mock` 与 `response-jq` 实现，无外部脚本依赖，需信任 MitM CA；启用或修改模块开关后请彻底退出 Uki 再重新打开。
- **银行金融 防 VPN 检测**（`BankVPNGuard.stoverride`）：必须在 Stash 手动开启「设置 → 网络 → 仅使用 Tunnel 代理」，否则 App 读取系统 HTTP 代理仍会报警；覆写通过 `DIRECT` 前插规则、`fake-ip-filter`、`nameserver-policy` 与全端口 `-domain:*` 免 MitM 四层协同，防止走代理出口、返回 `198.18.x.x` 假 IP 或误解密触发 SSL Pinning。**真机实测结果**：工商银行、农业银行、招商银行、云闪付通过不弹窗，**中国建设银行无效**（即使全部连接均 `DIRECT` 且零 MitM 并开启「仅使用 Tunnel 代理」，建行仍触发本地 `utun` 网卡/环境检测弹窗，需改用 iOS「快捷指令 → 个人自动化」打开建行断开 Stash、关闭时恢复）。与 `DNSLeakGuard.stoverride` 共存时请将本覆写排在 `DNSLeakGuard` 之后，蜂窝网络下若遇解析异常可将参数「银行与金融域名 DNS」切至阿里云 `223.6.6.6` 或 DNSPod `1.12.12.12` DoH；与 `Bank.stoverride` 共存时本覆写 `-` 排除规则优先，会关闭银行域名 MitM。

## 鸣谢

[Yu9191/Rewrite](https://github.com/Yu9191/Rewrite)（Porntube 上游）· [Sparkle](https://github.com/kokoryh/Sparkle)（kokoryh）· [Biliverse/ADBlock](https://github.com/Biliverse/ADBlock)（ClydeTime / VirgilClyne / app2smile / RuCu6 / Maasea）· Maasea / gholts / RuCu6 / DivineEngine / Choler · [Hey-sayiwanna](https://github.com/Hey-sayiwanna/YouTube-ADBlock-on-Feed) · Tartarus2014 · ZenmoFeiShi/Qx · [jsforbaby](https://reven.jsforbaby.workers.dev/reven/reven.lpx)（Reven）· TomCatXue（番茄小说）· DemoJameson（Trakt）· [Tower（塔台）](https://github.com/pengchujin/tower)（pengchujin，MIT，在线配置工坊规则体系与交互设计来源）

本项目仅供学习研究与个人自用，请勿商用。

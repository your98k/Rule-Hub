<p align="center"><img src="https://raw.githubusercontent.com/your98k/Icon-Hub/main/icons/Rule-Hub.png" alt="Rule-Hub Logo" width="200"></p>

# Rule-Hub

精选的 **Stash 覆写**合集。

- 🌐 在线覆写画廊：<https://your98k.github.io/Rule-Hub/>（搜索、标签筛选、一键安装）
- ✈️ 在线配置工坊：<https://your98k.github.io/Rule-Hub/builder.html>（机场订阅与节点管理、在线规则库、导出 Stash 配置 / 覆写）

> 带「自定义参数」的覆写需 **Stash 3.7+**，低版本导入会报 `the override is invalid`。

## 安装

Stash →「覆写」→「＋」→「从 URL 下载」，粘贴下表的 Raw 或 CDN 链接并启用。

需 MitM 的覆写：先在 Stash 安装 CA 证书，再到 iOS「设置 → 通用 → 关于本机 → 证书信任设置」里信任；启用或改参数后彻底退出对应 App 再重开。

## 收录覆写

| 覆写 | 要求 | 说明 | Raw | CDN |
| :--- | :--- | :--- | :---: | :---: |
| 菜鸟去广告 | Stash 5.1+ | 全场景去广告 + Orange 云控接管禁用开屏聚合 SDK，6 项参数（首次需清缓存冷启 2 次） | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/CaiNiao.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/CaiNiao.stoverride) |
| HTTPDNS 防绕行 | Stash 3.7+ | 拦截 HTTPDNS 绕过分流，3 项参数 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/HTTPDNSGuard.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/HTTPDNSGuard.stoverride) |
| Porntube VIP 解锁 | Stash 3.7+ | VIP 解锁+去广告，内嵌播放器按钮 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Porntube.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Porntube.stoverride) |
| YouTube 去广告增强版 | Stash 3.7+ | 去广告 + 字幕/歌词翻译等 12 项参数 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/YouTube-ADBlock-Enhanced.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/YouTube-ADBlock-Enhanced.stoverride) |
| 哔哩哔哩去广告 | Stash 3.7+ | Biliverse 去广告，32 项参数，内置 QUIC 拦截 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Bilibili.ADBlock.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Bilibili.ADBlock.stoverride) |
| BiliBili Global 原生参数版 | Stash 3.7+ | Global 版：CDN 类型与四地区分流 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/BiliBili.Global.Native.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/BiliBili.Global.Native.stoverride) |
| Biliverse Enhanced 原生参数版 | Stash 3.7+ | Enhanced 版：顶栏/分区/我的页等 21 项参数 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Biliverse.Enhanced.Native.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Biliverse.Enhanced.Native.stoverride) |
| Biliverse Redirect 原生参数版 | Stash 3.7+ | Redirect 版：港澳台/国际版/大陆 CDN 选线 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Biliverse.Redirect.Native.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Biliverse.Redirect.Native.stoverride) |
| Pinterest 去广告 | Stash 3.7+ | 首页瀑布流与「更多探索」去推广 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Pinterest.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Pinterest.stoverride) |
| iRingo Location 定位 | Stash 3.7+ | 固定网络定位地区（v4.3.2） | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/iRingo.Location.Native.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/iRingo.Location.Native.stoverride) |
| 红果短剧去广告 | 通用 | 域名拦截 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/HongGuo.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/HongGuo.stoverride) |
| 番茄小说去广告 | Stash 3.7+ | 92 条域名拦截 + 核心域直连提速，2 项参数（勿开 MitM） | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/DragonRead.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/DragonRead.stoverride) |
| Trakt 增强 | Stash 3.7+ | 中文化、合并历史剧集、外部播放器跳转 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Trakt.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Trakt.stoverride) |
| 腾讯视频净化 | iOS/tvOS 3.2.5+ | 开屏/暂停/推荐广告过滤 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/TxvideoAD.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/TxvideoAD.stoverride) |
| 优酷视频 去广告 | Stash 3.7+ | 全场景去广告与界面净化，47 项参数（需重装 App 并冷启 2 次） | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/YoukuVideo.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/YoukuVideo.stoverride) |
| Telegram 链接跳转 | Stash 3.7+ | t.me 链接跳转指定客户端 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Telegram.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Telegram.stoverride) |
| 京东去广告 + 比价 | Stash 5.1+ | 京东/京东外卖全场景去广告 + 云控开屏总控与私有TLS回落 + App 内面板 + 慢慢买比价，15 项参数 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/JingDong.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/JingDong.stoverride) |
| 虎扑去广告 | iOS/tvOS 2.8+ | 原生 jq 去广告，勿叠加同类规则 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/HuPu.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/HuPu.stoverride) |
| 百度地图去广告 | Stash 3.7+ | 开屏/营销/周边净化（需签名 IPA） | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/BaiduMap.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/BaiduMap.stoverride) |
| 高德地图去广告 | Stash 3.7+ | 净化开屏/首页/打车/我的页等，6 项参数，高德专属防绕过（未生效需清高德缓存重开） | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Amap.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Amap.stoverride) |
| usAge Pro 解锁 | Stash 3.7+ | 解锁 Pro 权益 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/usAgePro.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/usAgePro.stoverride) |
| Reven 内购解锁 | Stash 3.7+ | RevenueCat / Superwall / Adapty 通用内购解锁 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Reven.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Reven.stoverride) |
| FilmNoir解锁内购 | Stash 3.7+ | 仅 FilmNoir：补写 plus/premier 权益 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/FilmNoir.Unlock.v2.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/FilmNoir.Unlock.v2.stoverride) |
| 水印猫会员信息解锁 | iOS/tvOS 3.2.5+ | 会员信息字段改写 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/ShuiYinMao.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/ShuiYinMao.stoverride) |
| 去上网 去广告 | Stash 3.7+ | 域名拦截 + 跳过开屏广告 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/QuShangWang.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/QuShangWang.stoverride) |
| 广告拦截整合版 | Stash 3.7+ | 362 条域名拦截，五档开关，零 MitM | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/AdBlock.Unified.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/AdBlock.Unified.stoverride) |
| 百度贴吧去广告 | Stash 3.7+ | 启动配置/个人页/侧栏/吧首页净化 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/BaiduTieba.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/BaiduTieba.stoverride) |
| 多邻国解锁会员 | Stash 3.7+ | 解锁会员 + 4 项参数 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Duolingo.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Duolingo.stoverride) |
| 开屏广告净化 | Stash 3.7+ | 447 域名开屏广告净化，纯声明式 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/SplashAdGuard.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/SplashAdGuard.stoverride) |
| 浮现 Floaty 解锁 Pro | Stash 3.7+ | RevenueCat 内购解锁 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Floaty.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Floaty.stoverride) |
| DNS 防泄漏 | Stash 3.7+ | 海外 DoH 走代理，国内 DoH 直连（需填出口） | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/DNSLeakGuard.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/DNSLeakGuard.stoverride) |
| DNS 防泄漏（私人 DoH 版） | Stash 3.7+ | 自定义私人 DoH（勿与标准版同用） | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/DNSLeakGuard_Custom.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/DNSLeakGuard_Custom.stoverride) |
| 志愿汇去广告 | Stash 3.7+ | 50 条域名拦截（勿开 MitM） | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/Volunteer.AdBlock.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/Volunteer.AdBlock.stoverride) |
| Uki 界面净化 | Stash 3.7+ | 开屏/弹窗/横幅/推荐词净化 | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/UkiPure.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/UkiPure.stoverride) |
| 银行金融 防 VPN 检测 | Stash 3.7+ | 银行/证券直连（需开「仅使用 Tunnel 代理」） | [链接](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/BankVPNGuard.stoverride) | [链接](https://cdn.jsdelivr.net/gh/your98k/Rule-Hub@main/Stash/BankVPNGuard.stoverride) |

## 注意事项

- **Porntube**：页面底部按钮条「自定义」填好 Scheme 点「保存」后生效（留空不覆盖）；不要与旧版 Porntube 覆写同开。
- **MitM 类**：改完参数或装好后要冷启 App；不要叠加同类的去广告覆写（YouTube、B 站、虎扑等）。
- **番茄小说 / 志愿汇**：有 SSL Pinning，**不要开 MitM**，只用域名拦截。
- **银行金融 防 VPN 检测**：需在 Stash 开「仅使用 Tunnel 代理」，建设银行无效。
- **百度地图**：需去 SSL Pinning 的签名 IPA，App Store 原版无效。
- **DNS 防泄漏**：先在参数里填「DNS 出口」（配置里存在的节点或策略组名），详见 [新手教程](docs/DNSLeakGuard-新手教程.md) / [设置与验证](docs/DNSLeakGuard.md)。
- **京东**：需 **Stash 5.1+** 并开启 MitM；已整合京东与京东外卖全场景净化、类 Orange 云控开屏总控（接管 `basicConfig` 广告核心降级与 `start` 冷却锁定）及 `PROTOCOL,TLS` 私有通道回落（勿再叠加 `JingdongWaimai.stoverride`）；可在「我的 → 设置 → 去广告设置」开关，底栏「东东」在「设置 → 通用 → APP底部AI入口」关闭；若此前缓存了开屏素材，启用后请在京东「我的 → 设置 → 通用 → 清除本地缓存」并冷启动 2 次；比价保持「获取慢慢买 Cookie」开启，到慢慢买 App「我的」页刷新一次。
- **腾讯视频**：首次使用需卸载重装 App，并冷启动 2–3 次。
- **菜鸟**：以 Stash 原生规则（`REJECT-NO-DROP` 防绕过）+ `header-rewrite` + 13 条 `body-rewrite` 为主体，内嵌 `CaiNiaoOrange.js` 接管菜鸟 `appKey 23050476` 云控（禁用穿山甲/优量汇），6 项参数。首次启用/更新请在菜鸟「我的 → 设置 → 清除缓存」后冷启 2 次；开启「屏蔽首页底部瀑布流广告」时 8.11+ 客户端会将空瀑布流原生渲染为「加载竟然失败了」占位卡（不影响查包裹），介意可关该开关。
- **优酷视频**：首次启用需卸载重装 App，进首页等 3–5 秒后冷启动至少 2 次。
- **iRingo Location**：固定用 v4.3.2（新版已删定位改写，原版空跑）。
- **广告拦截整合版**：已合并旧的「纯净广告过滤」「广告联盟拦截」，旧文件已删，旧链接不要再用。
- 其余脚本类覆写会按各自周期自动同步上游，详见覆写内参数说明。

## 鸣谢

[Sparkle](https://github.com/kokoryh/Sparkle) · [Biliverse/ADBlock](https://github.com/Biliverse/ADBlock) · [Trakt（DemoJameson）](https://github.com/DemoJameson/Proxy.Modules) · [Qx（ZenmoFeiShi）](https://github.com/ZenmoFeiShi/Qx) · [Quantumult-X（89996462）](https://github.com/89996462/Quantumult-X) · [Tower 塔台](https://github.com/pengchujin/tower)（配置工坊设计参考）及其他原规则作者。

本项目仅供学习研究与个人自用，请勿商用。

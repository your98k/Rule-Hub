# DNS 防泄漏：指定上游，也指定出口

> 🔰 **第一次用、只想知道「DNS 出口」填什么？** 先看 [新手教程](DNSLeakGuard-新手教程.md)，一页看完就能跑。

- 标准版：[标准版覆写](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/DNSLeakGuard.stoverride) · 作者：your98k · v1.4.0（2026-11-29，4 项参数，推荐大多数用户）
- 自定义版：[私人 DoH 自定义版](https://raw.githubusercontent.com/your98k/Rule-Hub/main/Stash/DNSLeakGuard_Custom.stoverride) · 作者：your98k · v1.1.0（2026-11-29，纯自定义 3 槽，不含公共海外上游防抢跑，国内默认阿里 DoH 可关；**两份二选一，勿同时启用**）

目标是让 **Stash 本地需要做的海外与未归类公网域名查询**只交给一个 DNS-over-HTTPS（DoH）端点，并让到这个端点的连接经选定代理出去；同时让 **`geosite:cn` 命中的国内域名**默认走直连加密 DoH（如阿里 `223.6.6.6`）拿大陆 CDN IP，确保常见以 `GEOIP,CN,DIRECT` 兜底国内流量的配置不会因为拿到海外 CDN IP 而让国内软件全部误走代理。网页流量仍按原来的分流规则走。它不是全设备断网保护，也不会给检测网站单独安排一个“好看”的出口。

## 启用前与安装

- **私有/局域网域名已默认保留 `system`，但自定义公司/校园专用分域 DNS 会被替换。** 本版将 `nameserver-policy` 设为 `geosite:cn`（走参数 `cn_dns`）与 `geosite:private`（走 `system`），并在规则中放行局域网 `GEOIP,LAN` 的 53/853 端口。依赖其他自定义公司/校园分域解析规则时请谨慎启用。
- 在 Stash → 覆写 → 从 URL 下载中粘贴上面的 Raw 地址。**在参数「DNS 出口」填入你现有的节点或策略组的完整名称**（不会填就看[新手教程](DNSLeakGuard-新手教程.md)），最容易核验的是固定的真实节点。若用组，要检查最终选中的成员；空组、DIRECT 或会回退到 DIRECT 的组均不符合目标。保存并应用，连接 VPN，使用**规则模式**。
- 「默认 DNS 上游」与「国内域名 DNS」各自只选一家。选的是连接解析器用的 IP 版本，不是查询类型；IPv4 上游同样能查询 AAAA。**无需安装或信任 MitM 证书。**
- 停用冲突的 DNS 覆写或让本项最后应用。若认证门户或专有内网异常，停用本项并重新应用原配置；这也会恢复原有 DNS 行为。整个过程不修改订阅源文件。

## 参数：16 个上游、4 个国内分域、7 个引导

上游全部是 **IP 字面量 DoH 端点**（`https://<IP>/dns-query`）。用 IP 而不是 `dns.quad9.net` 这类主机名，是为了不引入“解析器地址本身还要先解析”的依赖。

| 上游选项 | 端点 | 特点 |
| --- | --- | --- |
| Cloudflare · 默认 | `1.1.1.1` | 通用 |
| Cloudflare · 拦恶意 | `1.1.1.2` | 过滤恶意域名 |
| Cloudflare · 拦恶意+成人 | `1.1.1.3` | 过滤恶意 + 成人内容 |
| Google · 默认 | `8.8.8.8` | 通用 |
| AdGuard · 去广告/追踪 | `94.140.14.14` | 过滤广告与跟踪域名 |
| AdGuard · 拦成人+恶意 | `94.140.14.15` | 家庭保护档，过滤成人 + 恶意 |
| AdGuard · 不过滤 | `94.140.14.140` | 同一家，不做任何过滤 |
| DNS.SB · 无日志 | `185.222.222.222` | 宣称不留日志 |
| DNS.SB · 无日志（备用） | `45.11.45.11` | 同上，另一台 |
| 阿里云 · 国内 | `223.5.5.5` | 国内 CDN 结果 |
| DNSPod · 国内 | `120.53.53.53` | 国内 CDN 结果 |
| Cloudflare · IPv6 | `[2606:4700:4700::1111]` | 需节点支持 IPv6 |
| Cloudflare 拦恶意 · IPv6 | `[2606:4700:4700::1112]` | 同上 |
| Cloudflare 拦恶意+成人 · IPv6 | `[2606:4700:4700::1113]` | 同上 |
| Google · IPv6 | `[2001:4860:4860::8888]` | 同上 |
| DNS.SB · IPv6 | `[2a09::]` | 同上 |

过滤型选项会真的屏蔽域名：个别 App 或站点依赖广告/统计域名时可能报错。要“干净解析”就选默认那几项。

国内域名 DNS（`cn_dns`）通过 `nameserver-policy` 的 `geosite:cn` 单独接管，默认直连国内加密 DoH：

| 国内域名选项 | 端点 | 说明 |
| --- | --- | --- |
| 阿里云 `223.6.6.6` · 国内直连 DoH（推荐） | `https://223.6.6.6/dns-query` | **默认**，返回大陆 CDN IP，命中 `GEOIP,CN,DIRECT` 直连且经规则强制直连出站 |
| DNSPod `1.12.12.12` · 国内直连 DoH | `https://1.12.12.12/dns-query` | 国内直连加密 DoH 备选 |
| 系统 DNS · 运营商/本地网络 | `system` | 交给本地网络/运营商 DNS 解析国内域名 |
| Cloudflare `1.1.1.1` · 走代理（严格模式） | `https://1.1.1.1/dns-query` | 严格模式，国内域名也经代理发往海外；仅适合自带国内域名白名单的配置 |

为什么需要单独把 `geosite:cn` 分出去：常见机场配置并没有内置全量国内域名列表，而是靠底部的 `GEOIP,CN,DIRECT` 放行国内流量。如果把淘宝、微信、小红书、抖音、B 站等国内域名也经海外代理送往 `1.1.1.1`，大厂的 GeoDNS 会返回香港/新加坡等海外加速节点 IP；这些 IP 命中不了 `GEOIP,CN`，结果所有国内软件都会跌进 `MATCH` 走代理。单独分域到直连加密 DoH 后，国内域名拿到真实大陆 IP，既保持加密防劫持，又不会破坏 `GEOIP,CN` 直连与国内 CDN 调度；海外域名和防泄漏检测站（如 `dnsleaktest.com`、`browserleaks.com`）不命中 `geosite:cn`，依然走代理出口的海外 DoH。

引导 DNS（`default-nameserver` / `proxy-server-nameserver`）**直连出站**，只用来解析节点域名。解析方因此能看到本机公网出口和节点域名；这是引导路径的固有代价，无法既直连又隐藏出口。

| 引导选项 | 端点 | 说明 |
| --- | --- | --- |
| 阿里云 223.6.6.6 · 国内可达 | `https://223.6.6.6/dns-query` | **默认**，国内网络基本可达 |
| DNSPod 1.12.12.12 · 国内可达 | `https://1.12.12.12/dns-query` | 国内备选 |
| Cloudflare 1.0.0.1 | `https://1.0.0.1/dns-query` | 国内网络常连不通 |
| Google 8.8.4.4 | `https://8.8.4.4/dns-query` | 同上 |
| Cloudflare · IPv6 | `https://[2606:4700:4700::1001]/dns-query` | 需本机 IPv6 |
| Google · IPv6 | `https://[2001:4860:4860::8844]/dns-query` | 同上 |
| DNS.SB · IPv6 | `https://[2a11::]/dns-query` | 同上 |

默认引导从 Cloudflare `1.0.0.1` 改为**阿里 `223.6.6.6`**：引导是直连的，而国内网络到 Cloudflare/Google 的 443 常被阻断；一旦不通就是“节点域名解析失败 → 整条 VPN 起不来”。这条是经验判断，没有在你的网络上实测；能直连 Cloudflare 的网络可以在参数里换回去。

### 自定义私人 DoH（3 槽 · 仅自定义版）

自定义版**移除了 16 家公共海外上游**（防止与私人 DoH 并发抢跑），海外解析完全由自定义槽负责（槽 1 主机必填且默认开启「用于海外」）。

| 参数 | 作用与填法 |
| --- | --- |
| 主机 / 路径 | 填域名或 IPv4（不带 `https://`）与 `/` 开头路径；槽 1 主机必填，槽 2/3 不用保持默认 `192.0.2.1` |
| 地址类型 | 域名选「域名」，纯 IPv4 选「IPv4」；**选错会导致配置加载失败**（不支持 IPv6 地址） |
| 用于海外 / 用于国内 | 多槽开启时并发取最快（海外至少留 1 个槽开启）；若自建国内 DoH，可把「国内域名 DNS」设为「不用」防并发抢跑 |
| 出口 | 「经 DNS 出口代理」走指定节点；「直连」不走代理（适合自建国内 DoH） |

NextDNS 示例：主机 `dns.nextdns.io`、路径 `/你的ID`、类型 `域名`、用于海外 `用`（默认）、出口 `经 DNS 出口代理`。不用槽 2/3 时保持默认。

## 为什么这样设计

| 容易忽略的路径 | 本版的处理 |
| --- | --- |
| 国内域名走海外 DoH 拿到海外 CDN IP | 配置 `nameserver-policy` 将 `geosite:cn` 默认指向直连国内加密 DoH（阿里 `223.6.6.6`），并前置对应 IP/443 `DIRECT` 规则，确保国内软件解析到大陆 IP、正常命中 `GEOIP,CN,DIRECT`，不掉入 `MATCH` 走代理。 |
| 写了 DoH，但连接仍直连 | `dns.follow-rule: true`，前置精确的解析器 IP + 443 端口规则：海外上游走你指定的代理，国内直连 DoH（`223.6.6.6`、`1.12.12.12`）显式走 `DIRECT`。规则使用 `no-resolve`，普通业务域名不会为了匹配这些规则而先触发查询。 |
| 选项多了，某个选项忘了配规则 | 每个代理上游选项都有一条对应的 `IP-CIDR/32` 或 `IP-CIDR6/128` 规则，每个国内直连 DoH 都有对应的 `DIRECT` 规则，且代理集合与直连集合严格不相交。 |
| 引导地址被写进代理规则 | 引导若经代理，解析节点就要先有节点，形成回环。所有引导地址与国内直连 DoH 地址在 443 上均为 `DIRECT`，不得进入代理上游规则。 |
| 新 DNS 生效，旧服务器也收到一份 | Stash 会并发询问配置的多个上游，`fallback` 也可能并发。本版分别**替换**常规/引导/节点上游，清空 `fallback`，并将 `nameserver-policy` 替换为受控的 `geosite:cn` 与 `geosite:private: system`（内网域名走系统 DNS，不送公网）。保留原有 hosts、Fake-IP 例外和 IPv6 策略，并启用 DNS 的 TLS 证书验证。 |
| 节点地址本身是域名，代理还没建好 | 用独立的 `proxy-server-nameserver` **直连加密**解析节点，避免“先有代理才能解析代理”的循环。`default-nameserver` 同样使用 IP 字面量 DoH；普通 DoH 地址本身无需查域名。引导不是网站查询的备用通道。 |
| App 自行连接 DNS，同时避免误杀内网 53 | 对**进入 Stash 分流引擎**且非局域网（`NOT GEOIP,LAN,no-resolve`）的 53（UDP/TCP）、853（DoT/DoQ）直接拦截，既阻止外部明文/DoT 泄漏，又保留内网 `system` DNS 对局域网路由器（如 `192.168.x.1:53`）的可达性。App 内置 DoH/HTTPDNS 与网页共享 443，针对已知 HTTPDNS 的列表另作补充。 |

这里的“单一上游”描述 Stash 的**本地普通解析**，不是对所有 DNS 的承诺。Fake-IP 下有的 TCP 连接直接把域名交给代理服务器解析；部分 UDP 代理也会在节点侧另行解析。因而节点自己的解析器出现在测试页，有时正是远端解析的预期表现。隧道断开、系统排除路由、并行 DNS 描述文件、浏览器自带安全 DNS、iCloud 专用代理均需分别核验。DoH 不是匿名协议；解析器仍能看到查询内容，直连网站的目的 IP 等也不会因此隐去。

## 端点实测记录（2026-11-23）

在一台位于美国芝加哥的 Linux 主机上，对每个候选端点发同一条 `example.com` 的 A 与 AAAA 查询，用 `curl` 校验证书（含 IP SAN）后读 DoH 响应，要求 HTTP 200 且答案数大于 0。**这是端点可用性测试，不是你手机上的实测**；国内网络对这些端点的可达性另需以本机为准。

- 通过并已收录：`1.1.1.1`、`1.1.1.2`、`1.1.1.3`、`8.8.8.8`、`8.8.4.4`、`94.140.14.14`、`94.140.14.15`、`94.140.14.140`、`94.140.14.141`、`185.222.222.222`、`45.11.45.11`、`223.5.5.5`、`223.6.6.6`、`120.53.53.53`、`1.12.12.12`、`[2606:4700:4700::1111]`、`[::1112]`、`[::1113]`、`[::1001]`、`[2001:4860:4860::8888]`、`[::8844]`、`[2a09::]`、`[2a11::]`。
- 第二轮补测：AdGuard 不过滤档 `94.140.14.140` / `94.140.14.141`、DNS.SB 备用 `45.11.45.11` 通过，已补进选项；其余候选全部失败——CleanBrowsing（`185.228.168.9`/`.10`/`185.228.169.11` 及 IPv6）、DNS4EU（`86.54.11.100`/`.200`/`.13`）、Applied Privacy（`146.255.56.98`）、LibreDNS（`116.202.176.26`）、HiNet（`168.95.1.1`）、UltraDNS（`64.6.64.6`）在 IP 直连下报 TLS 错误、502 或无响应；AdGuard 的 **IPv6** 不过滤档（`2a10:50c0::1:ff`/`::2:ff`）同样 TLS internal error。
- 未收录及原因：**Quad9**（`9.9.9.9`/`9.9.9.10`/`149.112.112.112`/`2620:fe::fe`）用 IP 直连返回 505，要求 SNI 为 `dns.quad9.net`；**ControlD** `76.76.2.0`、**Mullvad** `194.242.2.2` 证书不接受 IP 字面量；**NextDNS** 必须带配置 ID；**DNSPod** `119.29.29.29`、**百度** `180.76.76.76`、**TWNIC** `101.101.101.101`、**Yandex** `77.88.8.8`、**dns0.eu**、**IIJ** 三个端口超时或无响应；**AdGuard IPv6** `2a10:50c0::ad1:ff`、**阿里 IPv6** `2400:3200::1` 报 TLS internal error / 证书不匹配。

也就是说：能放进这个覆写的是“**支持 IP 字面量 + 证书含 IP SAN**”的解析器，这一类比“有公共 DoH”少得多。想用 Quad9、ControlD 这类，只能填主机名，那就要先解析主机名——回到引导依赖，所以本覆写不提供。

## 验证方法：把“谁解析”和“从哪出去”分开看

1. **先核配置。** 在合并后的配置确认 `follow-rule: true`、DNS 证书校验开启；默认 `nameserver` 只有一项、`fallback` 为空、`nameserver-policy` 仅有 `geosite:cn` 与 `geosite:private`；443 的解析端点规则位于宽泛的直连/兜底规则之前。选择固定代理；记录其他加密 DNS 与 iCloud 专用代理的状态，做前后对照时保持一致。不要只看 VPN 图标。
2. **查实际出站与国内分流。** 分别触发未缓存的海外域名查询与国内域名查询（如淘宝/知乎）：海外查询应走所选代理上游的 `IP:443` 经目标节点出站；国内查询应走 `223.6.6.6:443`（或 `1.12.12.12:443`）直连并得到大陆 IP，正常命中 `GEOIP,CN` 直连。不要把缓存命中、Fake-IP 或节点远端解析造成的“没有记录”当作通过。
3. **再跑网页测试。** 在同一浏览器打开 [DNSLeakTest Extended](https://www.dnsleaktest.com/) 和 [BrowserLeaks DNS](https://browserleaks.com/dns)，在 Wi-Fi、蜂窝和重连后各测一次。对照解析器的运营方：海外检测站点不命中 `geosite:cn`，预期只出现你选的公共解析器（或节点解析器），不应该出现本地运营商。出现意料之外的本地运营商，回查第 1、2 步；单看国旗或一次全绿均不足以判定。
4. **反向验证。** 在可切换的测试配置中，把「DNS 出口」暂设为 `REJECT`，重新应用，触发一次新的海外域名本地解析（避开缓存、hosts 和节点远端解析）。这条查询应当失败，而不是改走系统 DNS；而此时国内 `geosite:cn` 域名仍可正常解析直连。恢复真实节点再试。更严格的检查是在自管路由器观察该设备的外网接口：测试期间不应出现本机对公网解析器的明文 53；同时核对海外 DoH 是否经节点。网站显示的解析器列表本身证明不了设备到解析器这一段的路由。

## 查阅依据

- Stash 官方：[内置 DNS](https://stash.wiki/features/dns-server)、[覆写合并与参数](https://stash.wiki/configuration/override)、[分流与 no-resolve](https://stash.wiki/rules/rule-types)、[策略组](https://stash.wiki/proxy-protocols/proxy-groups)、[移动端开销](https://stash.wiki/faq/effective-stash)。只用原生 DNS 和分流规则，没有脚本、远程规则集、MitM 或请求体缓存。
- 协议和解析方：[IETF RFC 8484](https://www.rfc-editor.org/rfc/rfc8484)、[Cloudflare 公共 DNS 隐私说明](https://developers.cloudflare.com/1.1.1.1/privacy/public-dns-resolver/)、[阿里公共 DNS 的 IP 直连 DoH](https://alidns.com/articles/6018321800a44d0e45e90d71)。
- 验证与系统边界：[DNSLeakTest 的测试原理](https://www.dnsleaktest.com/what-is-the-difference.html)、[Apple 专用代理的 DNS 行为](https://support.apple.com/guide/security/icloud-private-relay-security-secad8ce3233/web)。
- 对照社区原件：[可莉镜像的同名 Loon 插件](https://github.com/fkingikelee/fkikelee/blob/HEAD/lpx/Prevent_DNS_Leaks.lpx)主要给检测站指定代理；[奶思 HTTPDNS 拦截器](https://github.com/fmz200/wool_scripts/blob/HEAD/Stash/override/blockHTTPDNS.stoverride)针对已知 App 解析服务。两者解决的都不是 Stash 上游与出口的选择，因此这里没有照搬域名列表。

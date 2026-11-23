# DNS 防泄漏：指定上游，也指定出口

[Stash 覆写（测试分支）](https://raw.githubusercontent.com/your98k/Rule-Hub/test/Stash/DNSLeakGuard.stoverride) · 作者：your98k

目标是让 **Stash 本地需要做的普通公网域名查询**只交给一个 Cloudflare DNS-over-HTTPS（DoH）端点，并让到这个端点的连接经选定代理出去。网页流量仍按原来的分流规则走。它不是全设备断网保护，也不会给检测网站单独安排一个“好看”的出口。

## 启用前与安装

- **依赖公司、校园、家庭私有 DNS 或运营商专用域名时，请保留其专用配置。** 本版在合并结果中清空了分域 DNS：内部名字可能解析失败，也可能被发送给公共解析器。直连网站按代理出口附近的 DNS 结果选 CDN 时也可能变慢。
- 在 Stash → 覆写 → 从 URL 下载中粘贴上面的 Raw 地址。**在参数「DNS 出口」填入你现有的节点或策略组的完整名称**，最容易核验的是固定的真实节点。若用组，要检查最终选中的成员；空组、DIRECT 或会回退到 DIRECT 的组均不符合目标。保存并应用，连接 VPN，使用**规则模式**。
- 「常规 DNS 上游」默认走 `1.1.1.1:443`，IPv6 出口也可选 `[2606:4700:4700::1111]:443`。选的是连接解析器用的 IP 版本，不是查询类型；IPv4 上游也能查询 AAAA。**无需安装或信任 MitM 证书。**
- 停用冲突的 DNS 覆写或让本项最后应用。若认证门户或内网异常，停用本项并重新应用原配置；这也会恢复原有 DNS 行为。整个过程不修改订阅源文件。

## 为什么这样设计

| 容易忽略的路径 | 本版的处理 |
| --- | --- |
| 写了 DoH，但连接仍直连 | `dns.follow-rule: true`，前置精确的解析器 IP + 443 端口规则，目标为你指定的代理。DoH 自身只负责加密；直连 DoH 时解析方仍能看见设备公网出口。规则使用 `no-resolve`，普通业务域名不会为了匹配这两条规则而先触发查询。 |
| 新 DNS 生效，旧服务器也收到一份 | Stash 会并发询问配置的多个上游，`fallback` 也可能并发。分别**替换**常规/引导/节点上游，清空 `fallback` 和 `nameserver-policy`；旧配置的 `system`、明文备用和按域名指定的旧服务器不会残留在这些字段。保留原有 hosts、Fake-IP 例外和 IPv6 策略，并启用 DNS 的 TLS 证书验证。 |
| 节点地址本身是域名，代理还没建好 | 用独立的 `proxy-server-nameserver` **直连加密**解析节点，避免“先有代理才能解析代理”的循环。默认 `1.0.0.1`；域名节点连不上时可在参数中选择当地可达的 IPv6 地址或阿里公共 DNS。`default-nameserver` 同样使用 IP 字面量 DoH；普通 DoH 地址本身无需查域名。引导不是网站查询的备用通道。要连节点域名也不对直连解析器公开，使用服务方支持的 IP 节点，保持正确的 TLS/SNI 和证书校验。 |
| App 自行连接 DNS | 对**进入 Stash 分流引擎**的 53（UDP/TCP）、853（DoT/DoQ）直接拦截，而不是把包重定向为 DoH。固定使用这些端口且无备用机制的 App 会解析失败。普通 443 和 mDNS 5353 保持原分流；App 内置 DoH/HTTPDNS 与网页共享 443，端口规则区分不开。应用支持时选“系统 DNS”；针对已知 HTTPDNS 的列表仅作补充。 |

这里的“单一上游”描述 Stash 的**本地普通解析**，不是对所有 DNS 的承诺。Fake-IP 下有的 TCP 连接直接把域名交给代理服务器解析；部分 UDP 代理也会在节点侧另行解析。因而节点自己的解析器出现在测试页，有时正是远端解析的预期表现。隧道断开、系统排除路由、并行 DNS 描述文件、浏览器自带安全 DNS、iCloud 专用代理均需分别核验。DoH 不是匿名协议；解析器仍能看到查询内容，直连网站的目的 IP 等也不会因此隐去。

## 验证方法：把“谁解析”和“从哪出去”分开看

1. **先核配置。** 在合并后的配置确认 `follow-rule: true`、DNS 证书校验开启；常规上游只有一项、备用表和分域表为空；443 的解析端点规则位于宽泛的直连/兜底规则之前。选择固定代理；记录其他加密 DNS 与 iCloud 专用代理的状态，做前后对照时保持一致。不要只看 VPN 图标。
2. **查实际出站。** 触发一次未缓存、确实需要 Stash 本地解析的新域名查询。若能看到所选常规解析器的 `IP:443`，检查其最终出站为目标节点而非 `DIRECT`。不要把 `1.0.0.1` 等**节点引导**的直连错认成普通查询；也不要把缓存命中、Fake-IP 或节点远端解析造成的“没有记录”当作通过。
3. **再跑网页测试。** 在同一浏览器打开 [DNSLeakTest Extended](https://www.dnsleaktest.com/) 和 [BrowserLeaks DNS](https://browserleaks.com/dns)，在 Wi-Fi、蜂窝和重连后各测一次。对照解析器的运营方：预期的公共解析器和节点解析器不必等于 VPN 出口 IP，也可能有多个地址。出现意料之外的本地运营商，回查第 1、2 步；单看国旗或一次全绿均不足以判定。
4. **反向验证。** 在可切换的测试配置中，把「DNS 出口」暂设为 `REJECT`，重新应用，触发一次新的本地解析（避开缓存、hosts 和节点远端解析）。这条查询应当失败，而不是改走系统 DNS。恢复真实节点再试。更严格的检查是在自管路由器观察该设备的外网接口：测试期间不应出现本机对公网解析器的明文 53；同时核对常规 DoH 是否经节点。网站显示的解析器列表本身证明不了设备到解析器这一段的路由。

## 查阅依据

- Stash 官方：[内置 DNS](https://stash.wiki/features/dns-server)、[覆写合并与参数](https://stash.wiki/configuration/override)、[分流与 no-resolve](https://stash.wiki/rules/rule-types)、[策略组](https://stash.wiki/proxy-protocols/proxy-groups)、[移动端开销](https://stash.wiki/faq/effective-stash)。只用原生 DNS 和四条分流规则，没有脚本、远程规则集、MitM 或请求体缓存。
- 协议和解析方：[IETF RFC 8484](https://www.rfc-editor.org/rfc/rfc8484)、[Cloudflare 公共 DNS 隐私说明](https://developers.cloudflare.com/1.1.1.1/privacy/public-dns-resolver/)、[阿里公共 DNS 的 IP 直连 DoH](https://alidns.com/articles/6018321800a44d0e45e90d71)。
- 验证与系统边界：[DNSLeakTest 的测试原理](https://www.dnsleaktest.com/what-is-the-difference.html)、[Apple 专用代理的 DNS 行为](https://support.apple.com/guide/security/icloud-private-relay-security-secad8ce3233/web)。
- 对照社区原件：[可莉镜像的同名 Loon 插件](https://github.com/fkingikelee/fkikelee/blob/HEAD/lpx/Prevent_DNS_Leaks.lpx)主要给检测站指定代理；[奶思 HTTPDNS 拦截器](https://github.com/fmz200/wool_scripts/blob/HEAD/Stash/override/blockHTTPDNS.stoverride)针对已知 App 解析服务。两者解决的都不是 Stash 上游与出口的选择，因此这里没有照搬域名列表。

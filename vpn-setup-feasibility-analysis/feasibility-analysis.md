## 1. 推文内容还原

**这条路线可作为短期、低流量的住宅出口实验。要把它做成可长期使用的 Windows 全局 VPN，还需验证落地协议、流量配额和断线行为。**

按核验记录，推文给出了三步。实际数据路径可以理解为 **Windows 客户端 → 中转 VPS → 住宅代理或第三方 VPN 出口 → 目标网站**。这是对推文的架构还原，作者没有给出完整的拓扑、软件配置或运行记录。正文无截断，未登录时未见作者自回复；15 条他人回复中可见 2 条，其余 13 条未核验。本次以核验后的正文、外链和三张附图记录为依据。[目标推文](https://x.com/iwishuagain/status/2124482549988880402) · [推文核验记录](./tweet-verified.md)

| 环节 | 推文明确给出的内容 | 缺省或待核验 |
|---|---|---|
| 中转 VPS | Oracle、AWS、Azure、Altare；作者首推 Oracle | 未给出“甲骨文焚决”的链接或步骤。`azure.microsoft.com` 是微软 Azure 官网，紧跟在 `altare 官网` 后疑似错位；Altare 单列的控制台是 `console.altare.gg`。 |
| 住宅出口 | VPN Gate、Cliproxy、ZooProxy、Hola、BrightVPN、Oxylabs。提到 Cliproxy 免费 CDK 和 AT&T、ZooProxy 可找客服，以及 Oxylabs 送两个 IP | 未给具体 CDK、套餐、端口、有效期或可用节点，也未说明要动态、粘性会话还是固定 IP。名单同时包含应用代理、志愿者 VPN 和消费级 VPN，接入方式不同。 |
| 自动组装 | 打开两个服务网站交给 `muse` | 推文未写明 `muse` 的产品、版本、权限或脚本，也未提供搭建过程。“五分钟”无法据此复现。 |

图 1 显示 Oxylabs **5 美元欢迎额度**。图 2 显示可选国家和 ASN，摘要金额为 **3.30 美元**，但缺少套餐名称、计费周期和交付记录。图 3 中，IPQualityScore 显示 65% 风险，其他四项显示 0%～3%，说明各数据库对该样本的判断不同。三图能证明当时看到的界面信息，无法确认两枚固定住宅 IP 已发放，或测试结果来自完整链路。[Oxylabs 欢迎额度说明](https://oxylabs.io/blog/introducing-new-oxylabs-dashboard) · [Oxylabs ASN 选项说明](https://developers.oxylabs.io/help-center/products-and-features/location-settings-for-proxies)

## 2. 前提条件与环境评估

- **中转资源。** 需要一个符合资格的云账号、一台允许该用途且可管理的 Linux 实例、可达的公网地址或端口、SSH 公钥，以及配置防火墙和转发的权限。先确认实例规格、CPU 架构、入口协议、流量配额和公网 IP 费用。选 Oracle 或普通 Azure 时准备合资格的银行卡；AWS 多数新用户可免填支付方式，部分账户会被要求补验；Azure 学生版需验证学籍。个人客户端可直接连接公网 IP，域名、Cloudflare 和管理面板均为可选。[Oracle 免费层 FAQ](https://www.oracle.com/cloud/free/faq/) · [AWS 免费层 FAQ](https://aws.amazon.com/free/free-tier-faqs/) · [Azure 免费账户](https://azure.microsoft.com/en-us/pricing/purchase-options/azure-account) · [Azure 学生版](https://azure.microsoft.com/en-us/free/students)
- **落地资源。** 商业代理需要可用套餐或试用额度、服务端主机名与端口、代理用户名和密码或 VPS 出口 IP 白名单；按需要确认国家、ASN、会话期限、并发、目标限制和自动续费。VPN Gate 走志愿者节点和兼容客户端，无需注册。使用自有家宽时，需要授权的常开网关、可用上行和管理员权限；若处于 CGNAT 后，由家中网关主动向 VPS 建立隧道。Windows 端按用途选逐应用代理或隧道客户端。[Oxylabs 住宅代理接入文档](https://developers.oxylabs.io/help-center/getting-started/start-using-residential-proxies) · [VPN Gate FAQ](https://www.vpngate.net/en/about_faq.aspx)
- **本机环境评估（已脱敏）。** 测试主机已启用本地回环系统代理端口（无 `AutoConfigURL`），由现有本地代理内核进程监听，WinHTTP 显示直连。系统可调用 OpenSSH，并检测到既有代理辅助服务及 TAP-Windows 虚拟适配器；默认 IPv4 路由指向本地网关，未见常见的两条 `/1` 全局隧道路由。该快照不足以排除按目标分流、过滤驱动或客户端自定义规则。
- **共存风险。** 新客户端绑定同一回环地址和端口会与现有本地代理进程冲突。即使使用独立端口，遵循系统代理的应用仍可能先交给旧代理，而新 TUN 又可能接管旧代理的外连，导致双重转发、回环或出口随应用变化。首轮只让测试应用显式使用经确认空闲的新端口；进入全局模式验证时，再检查 IPv4/IPv6、DNS、端点路由及断线回退。[Windows 路由指标说明](https://learn.microsoft.com/en-us/troubleshoot/windows-server/networking/automatic-metric-for-ipv4-routes) · [WinHTTP 代理说明](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/netsh-winhttp)

## 3. 可行性与风险分析

截至 **2026 年 11 月 23 日**，公开资料可核实下列产品和条款。账户资格、所在区域库存、CDK 兑付、实际节点和端到端表现均未做登录或付费验证。

| 候选 | 公开资料与实际限制 |
|---|---|
| **Oracle** | Always Free 有合资格计算资源，另有最高 30 天的 300 美元试用。注册需本人有效信息和合资格银行卡；每人限一个免费账户。主区域可能缺容量，满足空闲条件的实例可能被回收，长期闲置账户也可能暂停。[免费层 FAQ](https://www.oracle.com/cloud/free/faq/) · [Always Free 资源说明](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) |
| **AWS** | 合资格新用户注册获 100 美元，完成指定活动最多再获 100 美元。免费计划在满 6 个月或额度耗尽时结束，以先到者为准。已有或曾有 AWS 账户会影响资格，个别注册需追加验证。推文所称“容易封号”没有发生率证据，公开协议列有滥用、安全风险等暂停情形。[免费层 FAQ](https://aws.amazon.com/free/free-tier-faqs/) · [AWS 客户协议](https://aws.amazon.com/agreement/) |
| **Azure** | 普通新用户有 200 美元、30 天试用，以及指定服务的 12 个月月度免费量；30 天后继续使用需转按量付费，超量可计费。学生版为 100 美元、12 个月、免信用卡，需学籍验证，优惠用途限于教育及相关开发研究。微软保留复核资格和暂停服务的权利。[Azure 免费账户](https://azure.microsoft.com/en-us/pricing/purchase-options/azure-account) · [学生优惠条款](https://azure.microsoft.com/en-us/pricing/offers/ms-azr-0170p/) · [Azure 订阅协议](https://azure.microsoft.com/en-us/support/legal/subscription-agreement/) |
| **Altare** | 免费应用托管公开可见；Altare Go 是容器，不能加载内核模块。带独立内核的伦敦 Workstations 仍在测试，官方文档把免费名额限定为最早加入的 30 位测试者。普通账户能否拿到实例、长期保有公网端口并获准作中转，尚未确认。[免费套餐](https://altare.gg/en/help/billing/is-altare-one-required) · [Altare Go](https://docs.altare.gg/cli/go) · [Workstations](https://docs.altare.gg/workstations) |
| **Oxylabs** | 官方确认新用户 5 美元欢迎额度。住宅池公开试用档按 5 美元/GB 计，若额度全用于该档，约 **1 GB**；公开入门付费订阅为 **15 美元/月**，可能计税。住宅池、ISP 和独享 ISP 是不同产品。“送两个固定住宅 IP”未核实。高级筛选可能触发 KYC，部分网站类别受限。[住宅代理定价](https://oxylabs.io/pricing/residential-proxy-pool) · [独享 ISP 文档](https://developers.oxylabs.io/help-center/getting-started/start-using-dedicated-isp-proxies) · [KYC 政策](https://oxylabs.io/kyc-and-safety) |
| **Cliproxy / ZooProxy** | Cliproxy 官方提供联系客服申请试用的渠道，未确认免费 CDK、实际流量或 AT&T 库存。ZooProxy 官方 CDK 页面描述企业套餐生成兑换码，公开入门试用标价 **2.40 美元/1 GB**；没有证据表明普通用户注册即送，或用完必补。两家的可用流量、有效期、用途审核和续费条件需按账户核实。[Cliproxy 定价与试用](https://cliproxy.com/pricing/residential-proxies/) · [Cliproxy 服务条款](https://cliproxy.com/terms-service.html) · [ZooProxy CDK](https://zooproxy.com/cdk/) · [ZooProxy 定价](https://zooproxy.com/residential-proxy/) |
| **VPN Gate** | 支持 OpenVPN、SoftEther 等协议。志愿者节点会换 IP、下线或超负荷。官方政策列明连接日志至少保留三个月，志愿节点保存包头至少两周。适合短时验证，住宅属性、固定出口和敏感会话保密性均不宜依赖。[节点列表](https://www.vpngate.net/en/) · [反滥用与日志政策](https://www.vpngate.net/en/about_abuse.aspx) |
| **Hola / BrightVPN** | 免费 Hola 会贡献设备资源及带宽，Hola Premium 可只使用网络。BrightVPN 免费服务依赖 Bright Data 的后台资源共享，其 FAQ 还要求接入端使用住宅 ISP IP，因此普通云 VPS 直接作为 BrightVPN 客户端可能被拒。第三方流量经本人线路发出，可能消耗带宽，并使本人 IP 承担信誉、投诉或 ISP 条款风险。两家均缺少本次已核实的、适合 VPS 无人值守运行的上游接口。[Hola 带宽说明](https://support.hola.org/en/articles/9636266-is-hola-using-my-bandwidth) · [Hola 商业模式说明](https://support.hola.org/en/articles/9636342-how-does-hola-make-money) · [BrightVPN FAQ](https://brightvpn.com/faq) |

技术上要分清两种接法。**HTTP CONNECT 或 SOCKS5 落地**可以转发支持的应用流量。TUN 能接管本机流量，但上游仍要逐项验证 UDP、DNS、IPv6 和 QUIC；仅看到 SOCKS5 支持不足以确认 UDP 可用。**VPN Gate 落地**则是在 VPS 上再建立网络层隧道，需要把管理员 SSH、入站隧道回包和落地端点的连接留在正确路由上。否则第二层默认路由可能切断第一层。两种接法都应防止落地断线后测试流量静默改走 VPS 公网。[Oxylabs 协议支持](https://developers.oxylabs.io/help-center/products-and-features/supported-protocols) · [VPN Gate 协议说明](https://www.vpngate.net/en/about_faq.aspx)

两跳会增加时延，吞吐受最慢一段、共享出口负载和流量限额约束。住宅 ASN 不能保证长期可达、低风控分或目标网站接受，尤其是公开节点、轮换代理和共享 IP。客户端到 VPS 的加密也只覆盖这一段，落地服务仍可能看到目标和连接元数据，应保留端到端 HTTPS 及证书校验。成本要合计 VPS、IPv4、云出站流量、住宅流量或固定 IP 费用。作为对照，带公网 IPv4 的 Lightsail Linux 入门档公开价为 **5 美元/月**，尚未计入住宅落地、超量和税费。[Lightsail 定价](https://aws.amazon.com/lightsail/pricing/) · [Oxylabs 可接受使用政策](https://oxylabs.io/legal/v1-acceptable-use-policy)

## 4. 需用户确认与提供的信息清单

| 需确认 | 进入第二阶段所需信息 |
|---|---|
| 用途 | 住宅出口实验还是日常高速全局 VPN；哪些应用必须走隧道，是否需要 UDP、IPv6、固定 IP、指定地区或 ASN。 |
| 费用 | 是否绝对 0 元，能否接受银行卡预授权，试用用尽是否立即停止，允许的月预算、测试流量和费用上限。 |
| VPS | 选定服务商及账户所在地区，是否已有合资格账号或实例。已有实例时提供公网地址、登录用户名、SSH 端口和主机指纹，通过公钥授权临时部署身份。 |
| 落地 | 选定住宅代理、VPN Gate 或自有家宽。商业代理需确认套餐、额度、到期时间、自动续费、协议及目标限制。自有家宽需确认设备和线路使用授权、CGNAT 情况及常开条件。 |
| 本机与隐私 | 是否要求现有本地代理持续可用，是否允许在约定窗口切换 TUN，是否接受志愿节点日志或 Hola/BrightVPN 的资源共享。 |
| 自动化 | 如要使用 `muse`，需提供准确项目链接、版本与授权范围。云 API Token 仅在明确采用 API 部署时需要，使用短期、最小权限凭证。银行卡、密码、SSH 私钥和长期 Token 由用户在服务商或本机安全界面管理。 |

## 5. 第二阶段（搭建与验证）执行方案草案

| 路径 | 实施方式 | 交付目标 |
|---|---|---|
| **A · 按推文做免费住宅出口实验** | 用已确认可开通的 Oracle Always Free 或 AWS Free Plan，配已入账的 Oxylabs 额度，或已确认的 Cliproxy/ZooProxy 试用。优先验证有文档、可认证的应用代理。VPN Gate 可作为独立短测分支，按其日志条件验收。 | 指定应用通过 VPS 从约定地区或 ASN 发起 TCP/HTTPS 请求。只有上游协议与实测覆盖所需流量时，才扩大到全局模式。免费资源缺失时在当步停止，由用户决定是否调整预算。 |
| **B · 自建可控 VPN** | 用用户授权的 Linux VPS 与 Windows WireGuard 客户端。日常使用可直接从 VPS 出口；若必须用真实家宽，由自有常开网关主动连回 VPS，再经家宽出站。 | 直接 VPS 出口适用于更看重速度和可控性的场景。加自有家宽出口可控制出口设备及日志，但可用性和上传带宽取决于家中线路。[WireGuard Windows 客户端](https://www.wireguard.com/install/) · [WireGuard 协议](https://www.wireguard.com/protocol/) |

**实施顺序**

1. 选定路径及预算，检查账户中的额度、有效期、实例配额、协议和用途许可。记录待验证的目标应用及地区或 ASN。采集原代理、路由、DNS、出口和性能基线，确定回滚配置。
2. 开通获准资源，配置 SSH 公钥与最小防火墙暴露。从 VPS 单独验证落地身份、可达性和计量。若采用第二条 VPN 隧道，先保住 SSH 管理、入口回包和落地端点路由，再接入业务流量。
3. 用独立的本机端口接入单个测试应用，验证真实出口、HTTPS 证书、目标服务和断线阻断。需要全局 VPN 时，再启用 TUN 验证 DNS、IPv6 和 UDP。保留既有本地代理的访问测试，确认没有循环转发或意外换出口。
4. 完成持续性、重连、回滚和费用验证。交付拓扑、客户端配置、费用记录和测试结果，配置中排除凭证。

以下是**拟议验收门槛**，由用户在开工前确认。免费试用的流量测试需在总量上限内执行。

| 项目 | 验收方法与门槛 |
|---|---|
| 出口及可用性 | 两个独立出口查询源同时验证公网 IP 和约定地区/ASN。连续 30 分钟、每分钟 3 次 HTTPS 探测，至少 **89/90** 成功，并测通实际目标应用。要求固定 IP 时，整轮不得换 IP。 |
| 性能 | A 路径用限量样本做 3 轮吞吐测试，中位数至少 **5 Mbps**，HTTPS 首字节时间 P95 不超过 **2 秒**。B 路径做 3 轮 30 秒测试，下行中位数至少 **20 Mbps**、上行至少 **5 Mbps**。两条路径均记录同一目的地的基线及晚高峰结果。 |
| 协议及泄漏 | 若按全局 VPN 验收，分别测试 HTTPS、DNS、IPv4、IPv6 和所需 UDP；测试流量经指定出口，无未授权 DNS 查询或 IPv6 直连。故意断开落地 **3 次**，测试流量均按约定失败关闭，不回退至 VPS 或本机出口。 |
| 重连与共存 | 断网恢复、睡眠唤醒、客户端重启各测 **1 次**，每次 **30 秒内**恢复。逐应用模式下验证现有本地代理仍可用；退出新方案后 **60 秒内**恢复基线代理、路由、DNS 及访问。 |
| 费用 | 对照测试前后账单和流量计数。绝对 0 元方案要求**实际应付为 0**，且没有自动转付费或续费；付费方案按批准上限验收。 |

第一阶段仅执行了公开资料检索和本机只读检查，未修改文件或配置、安装软件、注册账号、购买或部署资源。上述量化门槛尚未实测。

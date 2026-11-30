# 分流规则组 v1

规则文件采用 UTF-8 编码，扩展名为 `.yaml`、`.yml` 或 `.json`。文件最大 2 MiB，最多 64 组、共 5,000 条规则。[示例规则组](example-ruleset.yaml)可直接导入。首次使用自动加载示例，之后读取 `state/ruleset.json`。恢复示例会替换已保存的规则组。连接中的代理在重新连接后加载新规则。

| 字段 | 要求 |
| --- | --- |
| `version` | 必填，整数 `1` |
| `name` | 必填，非空字符串 |
| `description` | 可选，字符串 |
| `default_outbound` | 可选，`tyty`（默认）、`chain` 或 `direct` |
| `groups` | 必填，按优先顺序排列的列表，可以为空 |

每组需要 `name`、`outbound` 和 `rules`。组名须为非空字符串。`enabled` 为布尔值，默认 `true`。启用组计入出站统计，每组内重复规则仅保留首次出现的位置。旧版设置里的链式域名列表由规则组接替。

| 出站 | 流量路径 | 分流策略下的域名 DNS |
| --- | --- | --- |
| `chain` | Tyty → GCP SSH，丢弃该路径的 UDP 流量 | `dns-gcp`，经 GCP 的 Cloudflare DoH |
| `tyty` | 仅 Tyty | `dns-remote`，经 Tyty 的 Cloudflare DoH |
| `direct` | 本机直连 | `dns-direct`，UDP 公共 DNS |
| `reject` | 拦截 | 拒绝匹配的 DNS 查询 |

## 写法与匹配

每条规则可写成 `{type: domain_suffix, value: example.com}`，也可写成 `"DOMAIN-SUFFIX,example.com"`。简写类型不区分大小写。结构化字段名和类型使用表中的拼写。

| 类型 | 简写 | 匹配 |
| --- | --- | --- |
| `domain` | `DOMAIN` | 精确域名，按 IDNA 转为小写 ASCII |
| `domain_suffix` | `DOMAIN-SUFFIX` | 域名本身及各级子域名，例如 `example.com` 匹配 `api.example.com` |
| `domain_keyword` | `DOMAIN-KEYWORD` | 域名中的子串，忽略大小写，关键词须非空且不得含空白或控制字符 |
| `ip_cidr` | `IP-CIDR`、`IP-CIDR6` | IPv4 或 IPv6 网段，要求带数字前缀长度，自动归整为网络地址 |

优先顺序如下。

1. 系统先拒绝 `play.googleapis.com` 及其子域名，以及 GCP 端点 IPv4（含 IPv4 映射形式）。
2. 内部出口探测入口按指定出站探测。
3. TUN 与分应用模式识别协议并劫持 DNS。分应用模式下，白名单外的 TUN 流量走受保护的直连路径。显式使用本地代理入口的请求按所选策略处理。
4. 分流策略从上到下检查启用组。组内规则任一命中即采用该组的出站。预览以该组中首条命中的原始规则显示说明。全链式、仅 Tyty 和本机直连策略统一按所选出站处理。
5. 未命中时采用 `default_outbound`。

DNS 分类沿用域名组的顺序和默认出站。IP-CIDR 用于匹配流量目的地址，预览按输入的 IP 或域名匹配。预览与出口列表显示的是目标分类。出口列表通过各出站独立检测出口 IP。

## 防直连 GCP 的五层保护

1. **配置校验**。GCP SSH 强制通过 `detour: tyty`，Tyty 必须是有效端口上的回环 SOCKS。生成配置、检查配置和交给 sing-box 启动时均检查这些约束及系统拒绝规则的顺序。
2. **路由拦截**。客户端流量首先经过 GCP `/32` 拒绝规则。走直连的域名先解析，再检查目的地址。导入时拒绝启用的直连组包含 GCP 地址的网段或匹配该地址的域名规则，也拒绝 `0.0.0.0/0` 和 `::/0` 直连规则。全局默认直连使用 `default_outbound: direct`。
3. **防火墙白名单**。两个 Tyty IPv4 检测结果必须一致，并与本机直连公网 IPv4 不同。后台修复通过 sing-box 的直连探测入口取得本机 IPv4，避免检测流量被当前 TUN 再次接管。无法获得本机 IPv4 时停止同步。gcloud 强制经同一回环 Tyty HTTP 代理，写入范围为经验证的单一 IPv4 `/32`。
4. **独立上游**。Mihomo 绑定物理网卡，规则仅为 `MATCH,UPSTREAM`。GCP 用量查询经回环 SOCKS5 中继，SSH 只连接本机。
5. **运行时出口检测**。启用 GCP 时，发现 Tyty 与本机出口 IPv4 重合，或实际 GCP 出口 IPv4 与配置不符，立即断开。链式出口暂时不可达时，已启用的入口自动同步可在后台尝试修复一次。

本应用的保护覆盖经 sing-box 接入的流量及本应用发起的 GCP 管理操作。系统代理模式下，遵循系统代理设置由各应用决定。

# Proxy Desktop

Windows 桌面代理客户端。深色 WinForms 界面提供 Tyty 登录、订阅节点选择、额度查询、连接管理和分流预览。登录会话由 Windows DPAPI 按当前用户加密保存。

| 接入模式 | 流量入口 |
| --- | --- |
| 全局（Global） | 为遵循 Windows 系统代理设置的应用提供本地代理 |
| 分应用（Per-App） | 通过 TUN 按应用的可执行文件名匹配白名单 |
| TUN | 通过虚拟网卡接入流量，并按所选策略转发 |

接入模式与出站策略可独立选择。出站包括 Tyty → GCP SSH、仅 Tyty、本机直连和规则分流。分流支持导入 YAML 或 JSON 规则组并导出为 YAML，可在界面预览规则命中情况。IPPure 和 IPify 探测用于查看实际出口 IP。可获得 IPPure 数据时同时显示归属、网络类型和纯净度信息。

## 架构

| 文件 | 职责 |
| --- | --- |
| `Proxy-Desktop.ps1`、`Launcher.cs`、`打开代理.cmd` | WinForms 界面和 Windows 启动入口 |
| `ProxyCore.py` | 管理 sing-box 和独立 Mihomo 进程，生成路由配置，管理出口探测和 GCP 入口 |
| `TytyClient.py` | 接入 Tyty 登录、订阅和用量接口，管理加密会话 |
| `Ruleset.py`、[`rules/`](rules/) | 校验和匹配规则组，包含规范与可导入的示例 |
| `RotateGcpIp.py` | 预检并按需更换 GCP 的临时外部 IPv4 |
| `Current-Session-Port.mjs` | 兼容旧会话的回环端口中转，将 10808 转发到 10888，上游不可用时自动关闭 |
| [`docs/`](docs/) | 链式代理的历史故障诊断和修复验证 |
| [`tests/`](tests/) | 协议、规则、代理配置、出站保护和回环中继测试 |

Mihomo 绑定物理网卡并在回环地址上提供 Tyty 上游，sing-box 负责链式 SSH、DNS、分流和 TUN。防直连 GCP 共五层，包括强制 SSH 经 Tyty、在路由和 DNS 解析后阻断对 GCP 端点的直连、将 GCP 入口白名单限制为验证后的 Tyty IPv4 `/32`、隔离物理上游及 SSH 中继，以及运行时核对出口身份。详见[分流规则组规范](rules/RULESET-SPEC.md)。

## 运行环境

- Windows、PowerShell 7 和 Python 3.10 或更高版本。TUN 和分应用模式需要管理员权限。界面优先使用所配置 Google Cloud CLI SDK 的内置 Python，否则从 PATH 启动 `python.exe`。
- Python 需能导入 `ruamel.yaml`。可用 `python -m pip install ruamel.yaml` 安装，也可使用 Google Cloud CLI SDK 自带的版本。
- 代理运行需要自备 Windows sing-box，可用已验证的 1.12.19。Tyty 需要支持 `--xor-config` 和 `--xor-key` 的兼容 Mihomo 构建。
- GCP 管理需要已认证的 Google Cloud CLI。GCP 用量查询需要 Windows OpenSSH 和能处理 `status` 命令的受限 SSH 入口。旧会话端口中转单独使用 Node.js。

## 配置

以下默认相对路径以本目录为基准。可在启动客户端的 PowerShell 会话中设置环境变量，例如 `$env:PROXY_DESKTOP_SING_BOX = 'sing-box.exe 的绝对路径'`。路径变量建议使用绝对路径。

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| `PROXY_DESKTOP_SING_BOX` | `./sing-box.exe` | sing-box 路径 |
| `PROXY_DESKTOP_TYTY_CORE` | `./mihomo.exe` | 兼容的 Mihomo 路径 |
| `PROXY_DESKTOP_GCP_SDK` | `../../.gcp-cli/google-cloud-sdk` | SDK 安装目录，认证配置放在该目录旁的 `config/` |
| `PROXY_DESKTOP_GCP_PROFILE` | `../Direct-GCP-sing-box.json` | 本地 GCP SSH 配置 |
| `PROXY_DESKTOP_GCP_PROJECT` | `your-gcp-project-id` | GCP 项目 ID |
| `PROXY_DESKTOP_GCP_FIREWALL` | `your-gcp-ssh-firewall` | GCP SSH 入站防火墙规则名 |
| `PROXY_DESKTOP_GCP_NETWORK` | `default` | 入站防火墙规则所属网络 |
| `PROXY_DESKTOP_GCP_TAG` | `your-proxy-tag` | 入站防火墙规则的目标网络标记 |
| `PROXY_DESKTOP_GCP_HOST_ALIAS` | `your-gcp-proxy-vm` | OpenSSH 校验使用的主机别名 |
| `PROXY_DESKTOP_GCP_INSTANCE` | `your-proxy-vm` | IP 更换目标实例 |
| `PROXY_DESKTOP_GCP_ZONE` | `us-west1-b` | IP 更换目标实例的可用区 |
| `PROXY_DESKTOP_GCP_REGION` | `us-west1` | 区域参数，目前更换流程通过实例的可用区操作 |
| `PROXY_DESKTOP_GCP_VPC` | `your-proxy-vpc` | IP 更换时校验的 VPC 名称 |
| `PROXY_DESKTOP_DEFAULT_NODE` | 空 | 未保存节点选择时为 IP 更换脚本指定首选节点 |
| `PROXY_DESKTOP_TYTY_XOR_KEY` | `REPLACE_WITH_TYTY_XOR_KEY` | Tyty 协议参数编码与响应解码 |
| `PROXY_DESKTOP_TYTY_UA` | `REPLACE_WITH_TYTY_UA` | Tyty 订阅请求的 User-Agent |
| `PROXY_DESKTOP_TYTY_PLATFORM` | `REPLACE_WITH_TYTY_PLATFORM` | Tyty 订阅请求的平台参数 |
| `PROXY_DESKTOP_TYTY_BASES` | `https://tyty-api-1.example.invalid,https://tyty-api-2.example.invalid` | 逗号分隔的 Tyty API 地址，按顺序尝试 |
| `PROXY_DESKTOP_PWSH` | 从 PATH 查找 `pwsh.exe` | C# 启动器和网卡检测使用的 PowerShell 7 路径 |

接入实际 Tyty 服务时，在本机填写授权使用的协议参数和地址，再在界面登录。GCP 链式代理需要一个仅保存在本机的 JSON 配置。将真实配置和 SSH 密钥放在工作树外，并设置对应的配置路径。以下字段展示格式，地址、SSH 用户、公钥和密钥路径均需替换。

```json
{
  "outbounds": [
    {
      "type": "ssh",
      "tag": "gcp",
      "server": "203.0.113.10",
      "server_port": 443,
      "user": "your-ssh-user",
      "private_key_path": "ssh/client.key",
      "host_key": ["YOUR_PINNED_SSH_HOST_PUBLIC_KEY"]
    }
  ]
}
```

`private_key_path` 的相对路径以该 JSON 所在目录为基准。使用 GCP 用量查询时，还需在 `../known_hosts` 中为 `PROXY_DESKTOP_GCP_HOST_ALIAS` 固定同一个主机公钥。自动同步仅接受匹配已配置网络、目标标记与 TCP 443 的入站规则。界面里的 GCP 地址和规则导入结果分别保存为 `endpoint.json` 和 `state/ruleset.json`。

## 启动与测试

从本目录启动界面，或双击 `打开代理.cmd`（需要 PATH 中有 PowerShell 7）。

```powershell
pwsh.exe -NoProfile -STA -File .\Proxy-Desktop.ps1
```

可使用 Windows 自带的 .NET Framework C# 编译器生成无控制台窗口的启动器。

```powershell
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /target:winexe /reference:System.Windows.Forms.dll /out:Proxy-Desktop.exe Launcher.cs
```

在 Windows 上运行完整测试集。未设置外部程序且目录内没有 sing-box 时，自动跳过五项会调用该程序的测试。

```powershell
python -m unittest discover -s tests -v
$env:PROXY_DESKTOP_SING_BOX = '外部 sing-box.exe 的绝对路径'
python -m unittest discover -s tests -v
```

有 GCP 配置时，`python RotateGcpIp.py` 执行只读预检，`python RotateGcpIp.py --apply` 才会更换临时外部 IPv4，并在本地记录结果。脚本限定为单网卡、Standard Tier 的专用 e2-micro 实例。

## 归档范围

归档含源码、测试、规则和故障记录。个人路径、GCP 资源名、Tyty 私有协议参数和内部接口地址已改由环境变量提供。故障记录中的出口地址和节点名已替换为占位符。会话、流量日志、本地配置、密钥、二进制、备份和缓存均在归档之外。

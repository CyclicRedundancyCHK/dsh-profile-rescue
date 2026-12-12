# DSH 启动前配置恢复指南

[下载离线工具](https://github.com/CyclicRedundancyCHK/dsh-profile-rescue/releases/download/v1.0.0/dsh-profile-rescue.html) · [校验值](https://github.com/CyclicRedundancyCHK/dsh-profile-rescue/releases/download/v1.0.0/SHA256SUMS) · [英文说明及测试方法](README.md)

DSH 启动时如果出现 `Unexpected token`、`failed to parse overlay`，或工作区列表突然为空，先保留原文件。下面的方法适合在考虑重置配置之前排查。工具只生成可供核对的副本，不直接改写原文件。

![离线工具的中文界面](docs/start-zh.png)

## 先做备份

1. 完全退出 DSH，复制整个配置目录到私密位置。若要检查工作区列表，请另外备份 `storages/workspace.json`。
2. 下载上面的 HTML，使用本机 Chrome 或 Edge 打开。可先点「用示例试一试」。页面离线运行，不需要账号、API Key 或运行中的 DSH。
3. 只选择需要检查的文件，每次最多 12 个，每个不超过 1 MiB。请勿选择凭据文件。下载的恢复副本仍可能包含敏感信息，请保存在私密目录，不要上传到讨论区。

| 平台 | 桌面版配置目录 | 工作区文件所在目录 |
| --- | --- | --- |
| Windows | `%USERPROFILE%\.dsh\profiles\desktop` | `%USERPROFILE%\.dsh\storages` |
| macOS 或 Linux | `~/.dsh/profiles/desktop` | `~/.dsh/storages` |

如已修改 `DSH_HOME` 或配置名称，请按实际位置查找。可以在 Windows 文件资源管理器地址栏中直接粘贴对应路径。

## 根据检查结果处理

**[启动时报 JSON 解析错误](https://github.com/deepseek-ai/deepseek-harness/discussions/15394)**

选择配置目录里的 `package.json`。文件开头如果有 UTF-8 BOM，工具会先检查移除后的内容能否解析，且是否包含 DSH 组合包列表。确认后才会提供副本，只去掉 `EF BB BF` 三个字节，保留中文、换行、缩进和键顺序。用支持十六进制查看的编辑器可以核对前三个字节。保存时选择无 BOM 的 UTF-8。

**[补丁引号或重复键导致启动失败](https://github.com/deepseek-ai/deepseek-harness/discussions/9294)**

选择 `cordis.patch.yml`。某些「缩进错误」是由双引号提前闭合引起的。单行示例如下。

```yaml
# 有歧义
prefix: "请先核对 "温度" 字段"
# 修复候选
prefix: "请先核对 \"温度\" 字段"
```

工具只对简单单行字符串，或三行字符串中间一行的成对引号提出建议。若有反斜杠、注释、多个语法错误或其他歧义，请自行对照编辑器检查。重复键需要比较两个值，工具不会替你选择。

若已触发恢复流程，找出同目录的 `cordis.patch.yml.bak-时间戳`，文件名末尾也可能带序号。可一起检查多份备份。对照自己的修改时间和内容选择可信版本，能解析只代表语法通过。恢复补丁无法自动找回曾被禁用的插件，请在启动后逐一核对。

**[工作区列表读不出](https://github.com/deepseek-ai/deepseek-harness/discussions/13479)**

检查 `storages/workspace.json`。当第 2 版工作区文件含有 `workspaces` 表且去掉 BOM 后能解析，工具可导出只移除前三个字节的副本。它不重建索引、不修改会话文件，也不修复目录迁移或路径映射。

**版本差异也会影响 YAML**

在临时目录中测试发现，首行直接以 `- id: web` 开始的补丁，前面加上 BOM 后，DSH 0.2.2-rc.5 可以读取，0.3.0-rc.1 在第 1 行第 4 列报错。在 BOM 后先放一行注释的对照样本，两版都通过。工具会同时检查两套解析规则。详见[复现用例](test/dsh.mjs)。

## 核对后再替换

先将副本下载到单独的目录，用本地编辑器比较改动。备份里的 `!!js` 表达式在本工具中不会运行，但 DSH 加载配置时可能执行，请只恢复自己信任的文件。浏览器下载重名文件时可能自动追加序号，替换前请确认最终文件名。

确认 DSH 已退出后，只替换已核对的目标文件。重启并检查插件启用状态、工作区列表和会话归属。如果结果异常，退出后恢复自己的完整备份。语法检查无法保证插件、凭据或会话数据都有效。

本工具属于独立社区项目。验证使用了隔离的 DSH 命令行配置和官方 JSON 存储后端，未对真实用户配置或桌面应用执行恢复。

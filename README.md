# DSH Profile Rescue

[中文操作指南](GUIDE.zh-CN.md) · [Download the offline tool](https://github.com/CyclicRedundancyCHK/dsh-profile-rescue/releases/download/v1.0.0/dsh-profile-rescue.html) · [Checksums](https://github.com/CyclicRedundancyCHK/dsh-profile-rescue/releases/download/v1.0.0/SHA256SUMS)

If [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) stops before it can load plugins, you can still check its configuration. Download one HTML file, open it locally in Chrome or Edge and choose **Try an example**. No server, installation, account, API key or running DSH instance is required.

![Checking sample files in the offline tool](docs/examples-en.png)

## Before resetting a profile

1. **Quit DSH.** Back up the complete profile and any workspace file you intend to examine. Keep the backup private.
2. Open the downloaded HTML locally. Drop only the files listed below onto it. The default Desktop folder is `%USERPROFILE%\.dsh\profiles\desktop` on Windows or `~/.dsh/profiles/desktop` on macOS and Linux. Use your actual `DSH_HOME` and profile name if customized. The workspace file lives separately under `$DSH_HOME/storages`.
3. Download a proposed copy to a separate folder. Compare it with your original, including any `!!js` expressions. Restore only trusted data. The browser may rename duplicate downloads, so check the destination name carefully.
4. With DSH still closed, replace only the affected file after review. Reopen DSH and check profiles, enabled plugins and the workspace list. Restore your backup if you see unexpected changes.

**Keep downloads private.** A recovered document can contain paths, secrets or executable configuration. Never attach a full profile to an issue. A syntax pass does not establish that plugin code is safe or that a session can resume.

## What it checks

| File or symptom | Action available |
| --- | --- |
| [BOM in package.json](https://github.com/deepseek-ai/deepseek-harness/discussions/15394) · [Related report](https://github.com/deepseek-ai/deepseek-harness/discussions/14851) | Remove exactly EF BB BF when the remaining JSON contains a DSH profile bundle list. |
| [Unescaped quotes or duplicate keys](https://github.com/deepseek-ai/deepseek-harness/discussions/9294) in `cordis.patch.yml` | Show a location. Suggest escaping paired inner quotes in narrow one-line or three-line cases. Never choose between duplicate values. |
| `cordis.patch.yml.bak-<timestamp>` with an optional numeric suffix | Check a saved patch and offer it under the active name. This does not restore the bundle list reset by DSH. |
| [BOM in workspace.json](https://github.com/deepseek-ai/deepseek-harness/discussions/13479) | Remove the prefix from a version 2 workspace unit with a workspaces table. Preserve the bytes of every record. |
| BOM immediately before `- id:` in a patch | Offer a BOM-free copy if a parser rejects the original and both accept the remaining bytes. See the reproduction below. |

The tool caps each file at 1 MiB, each selection at 12 files and each worker at five seconds. It accepts UTF-8 and uses two YAML parsers with inert `!!js` scalar tags. It checks basic structure and syntax, without evaluating expressions, opening unrelated files, loading plugins, validating individual workspace records or writing back to the input. Reports omit source excerpts and arbitrary filenames. The HTML embeds its scripts and styles and blocks network connections through a content security policy. Your browser still manages downloads.

## Reproduction and validation

In a disposable profile, compare a UTF-8 patch beginning directly with these bytes of text against the same patch with `EF BB BF` prepended.

```yaml
- id: web
  config:
    fetchProvider: http
```

| `dsh --profile headless --dump-config` | 0.2.2-rc.5 | 0.3.0-rc.1 |
| --- | --- | --- |
| Plain UTF-8 | Pass | Pass |
| UTF-8 BOM immediately before the list marker | Pass | Fails at line 1, column 4 |
| BOM followed by a comment line before the list | Pass | Pass |
| Recovered copy | Pass | Pass |

Both CLIs rejected a BOM-prefixed profile manifest, unescaped quotes and duplicate keys. They accepted the recovered manifest, the quote suggestions and the valid backup used for the duplicate-key case. The released JSON storage backends rejected the BOM-prefixed workspace unit and loaded both test records after removal. These are synthetic profile and storage checks, independent of an Electron Desktop launch.

### Run the tests

Use Node.js 24.24.0, npm and a local Chrome installation. For Edge set `BROWSER_CHANNEL=msedge`.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm run test:browser
npm install --prefix ../dsh-check --ignore-scripts --no-audit @deepseek-ai/dsh@0.2.2-rc.5
node test/dsh.mjs ../dsh-check/node_modules/@deepseek-ai/dsh/lib/bin.js
```

Repeat the last two commands with `0.3.0-rc.1` in a separate runtime folder. [CI](https://github.com/CyclicRedundancyCHK/dsh-profile-rescue/actions/workflows/verify.yml) tests both versions. The browser test uses a fresh offline context, checks four downloads byte for byte and tests five viewport widths in both languages.

Independent community project following the [DSH contribution guide](https://github.com/deepseek-ai/deepseek-harness/blob/master/CONTRIBUTING.md). The implementation is MIT licensed. The built file includes the license notices for `js-yaml` and `yaml`.

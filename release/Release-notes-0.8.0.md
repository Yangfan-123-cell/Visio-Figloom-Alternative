## Use Codex and Antigravity inside Figloom

Launch **Figloom** from the Windows desktop or Start menu, or double-click a `.figloom` project. In **AI drawing → Describe**, choose **Codex** or **Antigravity**, enter a brief and click **Generate**. Review the preview before inserting editable shapes and connectors. Figloom connects automatically and remembers your choice. You can leave the terminal closed.

- **Windows x64** — Run the MSI to install or upgrade. The separate Figloom AI shortcut is no longer needed. The MSI is unsigned.
- **Portable** — Extract the ZIP and double-click `Figloom.cmd` on Windows. Open `index.html` directly for offline editing. Direct HTML still offers manual CLI pairing.
- **AI requirements** — Install Node.js 22+ and sign in to Codex CLI or Antigravity CLI. The launcher looks for `node` and `codex` or `agy` on PATH. If Windows restricts PowerShell scripts, use **Open file** in the offline editor. Automatic connection and double-click import need the launcher.

**Ready** means the CLI was detected. Switching assistants is local. **Generate** sends the brief and your chosen attachments to the selected CLI and may use credits. Each window automatically closes its local connection shortly after you exit. Drawing, Mermaid import and export work offline without a CLI.

## 在 Figloom 内使用 Codex 和 Antigravity

从 Windows 桌面、开始菜单启动 **Figloom**，或双击 `.figloom` 工程。在右侧的 **AI 绘图 → 描述绘图** 选择 **Codex** 或 **Antigravity**，输入要求后点击 **生成**。预览满意后，可把图形和连线插入画布继续编辑。软件会记住上次的选择，无需打开终端或复制配对码。

- **Windows x64** 可运行 MSI 安装或升级。已移除独立的 Figloom AI 快捷方式。安装包尚未签名。
- **免安装版** 解压后双击 `Figloom.cmd`。直接打开 `index.html` 可离线编辑，也可手动配对。
- **AI 运行条件** 需要 Node.js 22 或更高版本，以及已登录的 Codex CLI 或 Antigravity CLI。系统要能在 PATH 中找到 `node` 和 `codex` 或 `agy`。如果 Windows 限制 PowerShell 脚本运行，可在离线首页选择“打开文件”。自动连接与双击工程需要启动脚本。

“已就绪”表示已检测到对应的 CLI。切换助手只在本地进行，点击“生成”才会发送绘图要求及主动附加的内容，并可能消耗模型额度。关闭窗口后，对应的本地助手会自动退出。离线绘图、导入 Mermaid 和导出文件均可独立使用。

## SHA-256

```text
f2aeb8613861e58cac5dece03cb629b236dea30cfcbc61200b8fe98e4be2dcd1  Figloom-Portable-0.8.0.zip
9bb65c18e1f79c75ad0461d0252e376517a3a3aa1cc3141bae571ca601582483  Figloom-Setup-0.8.0-x64.msi
```

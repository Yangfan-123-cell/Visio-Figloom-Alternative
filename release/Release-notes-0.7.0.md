## Paper clips, reusable assets and AI drawing

- Open **Assets → Clip from paper** to capture part of a PDF, image or screenshot. Clips are PNGs with a source filename and page number in the library. You can remove the white background.
- **Save selection** keeps editable shapes and attached connectors together. Drag the result into another project or share a `.figlib` library.
- Open **AI drawing → Try offline example** to turn a Mermaid flowchart into native Figloom objects. Edit the preview source before insertion. Undo the insertion with Ctrl + Z.
- Optionally connect Codex CLI or Antigravity CLI for text to diagram. Codex can also redraw a selected reference image. Check the resulting labels and links.

### Downloads

Download the **MSI** to install or upgrade on Windows 10/11 x64. The installer is unsigned. For the **portable ZIP**, extract the files and open `index.html` in Edge or Chrome. Back up local drafts as `.figloom` files before moving the portable folder.

Offline drawing, clipping and Mermaid import require no external tools. Direct AI generation requires Node.js 22+ and a signed-in CLI. Start **Figloom AI** from the Windows Start menu or run `node figloom-ai.mjs` in the portable folder. Pair in the editor, then review the request before you click **Generate**. Prompts and attachments are sent through the CLI and may use credits. See the [guide](https://github.com/Yangfan-123-cell/Visio-Figloom-Alternative/blob/v0.7.0/README.md#optional-cli-connection).

## 论文素材库与 AI 绘图

- **素材 → 提取素材** 支持多页 PDF、图片及截图，框选后保存为 PNG。可去白底，素材库记录来源文件名及页码。
- **收藏选区** 保存可编辑图形和附着连线，能跨工程拖放，支持导入导出 `.figlib` 素材包。
- 进入 **AI 绘图 → 试用离线示例**，可以将常用 Mermaid 流程图转为原生图形。插入前可修改预览，插入后可逐个编辑或一步撤销。
- Codex 和 Antigravity 均支持根据描述绘图。Codex 还可以根据指定图片重绘，请核对生成的文字和箭头。

Windows 10/11 x64 用户双击 MSI 安装或升级。安装包暂未签名。免安装版解压 ZIP 后用 Edge 或 Chrome 打开 `index.html`。移动免安装版前请将草稿保存为 `.figloom` 文件。

离线画图、裁剪和 Mermaid 转图无需额外工具。直连 AI 需要 Node.js 22+ 和已登录的 CLI。在开始菜单打开 **Figloom AI**，或在免安装目录运行 `node figloom-ai.mjs`，再在编辑器中配对。点击生成后，提示词和附件会经由所选 CLI 发送，可能消耗账号额度。详见[中文指南](https://github.com/Yangfan-123-cell/Visio-Figloom-Alternative/blob/v0.7.0/README.zh-CN.md)。

### SHA-256

```text
1c7c797adbe746ac8151843c870e8627ead73a97072319c5ec325581dfa965eb  Figloom-Setup-0.7.0-x64.msi
056ab9ff4756b4d37704f8396661f30e653740d4da23df9d6ec4a81aaced3cc6  Figloom-Portable-0.7.0.zip
```

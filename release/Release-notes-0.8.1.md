## Offline editing

This release removes AI drawing, image redrawing, CLI pairing, and the background service. The editor no longer starts a helper or connects to a model. Existing diagrams stay editable. PDF clipping, reusable assets, and local Mermaid import remain available.

- **Windows x64** — Run the MSI to upgrade. The desktop and Start menu shortcuts open the editor directly. The installer is unsigned.
- **Portable** — Extract the ZIP and open `index.html` in Edge or Chrome. The ZIP contains the editor and license files only. If you update an existing folder, use `index.html` even if an older launcher is still present. Export your projects and asset library before changing folders.
- **Mermaid** — Click **Mermaid** above the canvas to paste, preview, and insert an editable flowchart locally.

## 回归离线绘图

本版移除了 AI 绘图、图片重绘、CLI 配对和后台服务。启动编辑器时不再运行助手或连接模型。已有框图仍可编辑，保留 PDF 裁图、素材库和本地 Mermaid 导入。

- **Windows x64 安装版** 运行 MSI 即可升级。桌面与开始菜单快捷方式直接打开编辑器。安装包尚未签名。
- **免安装版** 解压后用 Edge 或 Chrome 打开 `index.html`。压缩包仅含编辑器和许可文件。如果覆盖旧目录，请直接打开 `index.html`，避开旧版遗留的启动脚本。更换目录前请导出工程和素材库。
- **Mermaid** 点击画布上方的 **Mermaid**，在本机粘贴、预览并插入可编辑的流程图。

## SHA-256

```text
589fe3be8f3a362d5d0577e753c070abc436db42a93fa514035f4df76b2823b1  Figloom-Portable-0.8.1.zip
0ea0df27cc4827e929f65b524a2e98e6078fe484247d369bb0db946b49b8c7aa  Figloom-Setup-0.8.1-x64.msi
```

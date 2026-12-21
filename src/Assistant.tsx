import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  ArrowUpRight,
  Cable,
  CodeXml,
  Copy,
  FileImage,
  LoaderCircle,
  Maximize2,
  Sparkles,
  X,
} from 'lucide-react'
import { generate, local as t, pair, type Connection, type Provider } from './aiClient'
import { diagramPrompt, exampleDiagram, parseDiagram, toDiagram } from './diagram'
import { Preview } from './art'
import { Modal } from './Dialogs'
import { type Language, tr } from './i18n'
import type { Project } from './model'
import './assistant.css'

type Props = {
  locale: Language
  open: boolean
  close: () => void
  doc: Project
  ids: string[]
  reference?: { src: string }
  setReference: (value?: string) => void
  insert: (doc: Project) => void
  notify: (s: string) => void
}

// 配对信息只活在当前窗口内，不写入浏览器、工程或 URL。
let session: Connection | undefined

function Connect({ connect, close }: { connect: (c?: Connection) => void; close: () => void }) {
  const [code, setCode] = useState('')
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const signal = useRef(new AbortController())
  useEffect(() => () => signal.current.abort(), [])
  async function submit() {
    wait(true)
    try {
      const result = await pair(code, signal.current.signal)
      if (!result.available.codex && !result.available.antigravity)
        throw new Error(
          t(
            '没有检测到 Codex 或 Antigravity CLI，请安装并登录，再重启 Figloom AI。',
            'No supported CLI detected. Install and sign in to Codex or Antigravity CLI, then restart Figloom AI.',
          ),
        )
      connect(result)
    } catch (e) {
      if (e instanceof Error) fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <Modal title={t('连接本机 AI', 'Connect a local CLI')} close={close}>
      <form
        className="ai-connect"
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy) void submit()
        }}
      >
        <p>
          {t(
            '先安装 Node.js 22+ 并登录 Codex 或 Antigravity CLI。',
            'Install Node.js 22+ and sign in to Codex CLI or Antigravity CLI.',
          )}
        </p>
        <p>
          {t(
            '在 Windows 开始菜单打开 Figloom AI。免安装版在解压目录运行以下命令。',
            'Open Figloom AI from the Windows Start menu. For the portable edition run this command in the extracted folder.',
          )}
        </p>
        <code>node figloom-ai.mjs</code>
        <label>
          {t('配对码', 'Pairing code')}
          <input
            type="password"
            autoComplete="off"
            data-focus
            placeholder={t('粘贴终端中的配对码', 'Paste the code from the terminal')}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        <small>
          {t(
            '请保持终端运行。配对码仅在当前窗口使用，关闭终端即可停用。',
            'Keep the terminal open. The code stays in this window. Close the terminal to stop the connection.',
          )}
        </small>
        {error && (
          <p className="ai-error" role="alert">
            {error}
          </p>
        )}
        <div className="spread">
          {session ? (
            <button type="button" className="secondary" onClick={() => connect()}>
              {t('断开连接', 'Disconnect')}
            </button>
          ) : (
            <span />
          )}
          <button type="submit" className="primary" disabled={!code.trim() || busy}>
            {busy ? t('连接中…', 'Connecting…') : t('连接', 'Connect')}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function Assistant({ locale, open, close, doc, ids, reference, setReference, insert, notify }: Props) {
  const [connecting, showConnect] = useState(false)
  const [provider, pick] = useState<Provider | 'manual'>(
    !reference && session && !session.available.codex ? 'antigravity' : 'codex',
  )
  const [codeTab, showCode] = useState(false)
  const [large, zoom] = useState(false)
  const [request, setRequest] = useState('')
  const [code, setCode] = useState('')
  const [context, attach] = useState('')
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [fallback, setFallback] = useState('')
  const job = useRef<AbortController | null>(null)
  useEffect(() => {
    if (reference) {
      showCode(false)
      pick('codex')
      fail('')
    }
  }, [reference])
  useEffect(() => () => job.current?.abort(), [])
  const result = useMemo(() => {
    if (!code.trim()) return {}
    try {
      return { drawing: parseDiagram(code) }
    } catch (e) {
      return {
        warning: e instanceof Error ? e.message : locale === 'en' ? 'Invalid flowchart' : '流程图无效',
      }
    }
  }, [code, locale])
  if (!open) return null
  const drawing = result.drawing
  const manual = provider === 'manual'
  const connected = !!session && !manual && session.available[provider]
  const selectedImage = doc.nodes.find((n) => ids.includes(n.id) && n.kind === 'image')?.src
  const selected = ids.length > 0 && toDiagram(doc, ids)
  const image = provider === 'codex' ? reference?.src : undefined
  const prompt = diagramPrompt(
    [
      request.trim(),
      image
        ? t(
            '请根据所附参考图重建主要模块与箭头，保留原标签。',
            'Reconstruct the modules and arrows in the reference, preserving the labels.',
          )
        : null,
      context,
    ]
      .filter(Boolean)
      .join('\n\n'),
  )
  const ready = !!(request.trim() || image)
  function connect(c?: Connection) {
    session = c
    showConnect(false)
    if (c && !manual && !c.available[provider]) {
      fail(
        t(
          '未找到所选 CLI，请安装后重启 Figloom AI，或选择另一助手。',
          'Selected CLI not found. Install it and restart Figloom AI or select another assistant.',
        ),
      )
    } else fail('')
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      notify(t('已复制到剪贴板', 'Copied to clipboard'))
    } catch {
      setFallback(text)
    }
  }
  async function run() {
    if (!session || manual || busy || !ready) return
    const current = new AbortController()
    job.current = current
    wait(true)
    fail('')
    try {
      const response = await generate(session, { provider, prompt, image }, current.signal)
      if (!current.signal.aborted) {
        setCode(response)
        showCode(true)
      }
    } catch (e) {
      if (!current.signal.aborted && e instanceof Error) fail(e.message)
    } finally {
      job.current = null
      wait(false)
    }
  }
  const copyButton = (
    <button type="button" className="secondary" disabled={!ready || busy} onClick={() => copy(prompt)}>
      <Copy />
      {t('复制提示词', 'Copy prompt')}
    </button>
  )
  return (
    <aside className="assistant" aria-label={tr('AI 绘图')}>
      <div className="ai-head">
        <Sparkles />
        <b>{tr('AI 绘图')}</b>
        <button type="button" className="tiny" title={tr('关闭')} aria-label={tr('关闭')} onClick={close}>
          <X />
        </button>
      </div>
      <div className="scroll ai-body">
        <div className="ai-tabs">
          <button type="button" aria-pressed={!codeTab} onClick={() => showCode(false)}>
            <Sparkles />
            {t('描述绘图', 'Describe')}
          </button>
          <button type="button" aria-pressed={codeTab} onClick={() => showCode(true)}>
            <CodeXml />
            Mermaid
          </button>
        </div>
        {!codeTab ? (
          <>
            <div className="ai-provider">
              <select
                aria-label={t('绘图助手', 'Assistant')}
                value={provider}
                disabled={busy}
                onChange={(e) => {
                  pick(e.target.value as typeof provider)
                  fail('')
                }}
              >
                <option value="codex">Codex</option>
                <option value="antigravity">Antigravity</option>
                <option value="manual">{t('其他 AI', 'Other AI')}</option>
              </select>
              {!manual && session && (
                <button type="button" className="secondary" disabled={busy} onClick={() => showConnect(true)}>
                  <Cable />
                  {connected ? t('已连接', 'Connected') : t('未检测到', 'Not found')}
                </button>
              )}
            </div>
            <label className="ai-field">
              {t('绘图要求', 'Diagram brief')}
              <textarea
                maxLength={16000}
                disabled={busy}
                value={request}
                placeholder={t(
                  '例如，图像和文本分别经过编码器，融合后输出分类结果。用英文标注。',
                  'Encode images and text separately, fuse their embeddings, then classify. Label each stage.',
                )}
                onChange={(e) => setRequest(e.target.value)}
              />
            </label>
            <div className="ai-context">
              {context ? (
                <button type="button" disabled={busy} onClick={() => attach('')}>
                  {t('已附结构', 'Structure attached')}
                  <X />
                </button>
              ) : (
                selected && (
                  <button type="button" disabled={busy} onClick={() => attach(selected)}>
                    {t('附上选区结构', 'Attach selection')}
                  </button>
                )
              )}
              {provider === 'codex' && selectedImage && !image && (
                <button type="button" disabled={busy} onClick={() => setReference(selectedImage)}>
                  <FileImage />
                  {t('附上选中图片', 'Attach selected image')}
                </button>
              )}
            </div>
            {image && (
              <div className="ai-reference">
                <img src={image} alt={t('参考图', 'Reference')} />
                <span>{t('根据参考图重绘', 'Redraw reference')}</span>
                <button
                  type="button"
                  disabled={busy}
                  className="tiny"
                  aria-label={t('移除参考图', 'Remove reference')}
                  onClick={() => setReference()}
                >
                  <X />
                </button>
              </div>
            )}
            {manual ? (
              <p className="ai-note">
                {t(
                  '复制提示词交给其他 AI，在 Mermaid 页粘贴回复即可预览。',
                  'Copy the prompt into another AI, then paste its reply in the Mermaid tab.',
                )}
              </p>
            ) : (
              <p className="ai-note">
                {t(
                  '点击生成将通过 CLI 发送以下提示词及所附内容，可能消耗模型额度。',
                  'Generate sends the prompt and any attachments via the CLI and may use model credits.',
                )}
              </p>
            )}
            <details>
              <summary>{t('查看完整提示词', 'Review full prompt')}</summary>
              <pre>{prompt}</pre>
              {image && (
                <small>
                  {t(
                    '复制仅包含文字，请另行附上参考图。',
                    'Copy includes text only. Attach the image separately.',
                  )}
                </small>
              )}
            </details>
            <div className="ai-row">
              {copyButton}
              {busy ? (
                <button type="button" className="secondary" onClick={() => job.current?.abort()}>
                  <LoaderCircle className="ai-spin" />
                  {t('停止', 'Stop')}
                </button>
              ) : (
                !manual && (
                  <button
                    type="button"
                    className="primary"
                    disabled={connected && !ready}
                    onClick={() => (connected ? void run() : showConnect(true))}
                  >
                    <Sparkles />
                    {connected ? t('生成', 'Generate') : t('连接助手', 'Pair CLI')}
                  </button>
                )
              )}
            </div>
            {error && (
              <p role="alert" className="ai-error">
                {error}
              </p>
            )}
            {!connected && !manual && (
              <p className="ai-note">
                {t(
                  '也可直接复制提示词给其他 AI，再将回复粘贴到 Mermaid 页。',
                  'You can also copy the prompt to any AI and paste its reply in Mermaid.',
                )}
              </p>
            )}
          </>
        ) : (
          <>
            <label className="ai-field">
              {t('流程图源代码', 'Flowchart source')}
              <textarea
                className="ai-code"
                disabled={busy}
                spellCheck={false}
                maxLength={131072}
                value={code}
                placeholder={'flowchart LR\n  A["Input"] --> B("Encoder")\n  B --> C["Output"]'}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <div className="ai-context">
              {code && (
                <button type="button" disabled={busy} onClick={() => copy(code)}>
                  <Copy />
                  {tr('复制')}
                </button>
              )}
              {selected && (
                <button type="button" disabled={busy} onClick={() => setCode(selected)}>
                  {t('从选区读取', 'Read selection')}
                </button>
              )}
              {drawing && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    attach(
                      toDiagram(
                        drawing,
                        drawing.nodes.map((n) => n.id),
                      ),
                    )
                    setRequest('')
                    showCode(false)
                  }}
                >
                  {t('继续修改', 'Refine with AI')}
                  <ArrowUpRight />
                </button>
              )}
            </div>
            <p className="ai-note">
              {t(
                '支持 flowchart 和 graph 的常用语法。每行一条连线，不支持 subgraph。',
                'Common flowchart and graph syntax. Use one link per line. Subgraphs are unsupported.',
              )}
            </p>
            {result.warning && (
              <p role="alert" className="ai-error">
                {result.warning}
              </p>
            )}
          </>
        )}
        {busy && (
          <div role="status" className="ai-note">
            {t('正在生成框图…', 'Generating diagram…')}
          </div>
        )}
        {drawing ? (
          <div className="ai-output">
            <div className="spread">
              <b>{t('预览', 'Preview')}</b>
              <small>
                {drawing.nodes.length} {t('个图形', 'shapes')} · {drawing.edges.length} {t('条连线', 'links')}
              </small>
            </div>
            <button
              type="button"
              className="ai-preview"
              aria-label={t('放大预览', 'Enlarge preview')}
              onClick={() => zoom(true)}
            >
              <Preview doc={drawing} />
              <Maximize2 />
            </button>
          </div>
        ) : (
          !code && (
            <button
              type="button"
              className="ai-example"
              disabled={busy}
              onClick={() => {
                setCode(exampleDiagram)
                showCode(true)
              }}
            >
              {t('试用离线示例', 'Try offline example')}
              <ArrowUpRight />
            </button>
          )
        )}
      </div>
      {!!drawing && (
        <div className="ai-foot">
          <button type="button" className="primary" disabled={busy} onClick={() => insert(drawing)}>
            <ArrowDownToLine />
            {t('插入画布', 'Insert into canvas')}
          </button>
          <small>
            {t('保留原图，可逐项编辑或一次撤销。', 'Keeps the original. Edit each part or undo in one step.')}
          </small>
        </div>
      )}
      {connecting && <Connect close={() => showConnect(false)} connect={connect} />}
      {large && drawing && (
        <Modal title={t('预览', 'Preview')} close={() => zoom(false)} wide>
          <div className="ai-large">
            <Preview doc={drawing} />
          </div>
        </Modal>
      )}
      {fallback && (
        <Modal title={t('按 Ctrl + C 复制', 'Press Ctrl + C to copy')} close={() => setFallback('')}>
          <textarea readOnly data-focus value={fallback} />
        </Modal>
      )}
    </aside>
  )
}

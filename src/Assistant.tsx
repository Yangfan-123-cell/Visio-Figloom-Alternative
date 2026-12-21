import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  ArrowUpRight,
  Cable,
  CircleCheck,
  CodeXml,
  Copy,
  FileImage,
  LoaderCircle,
  Maximize2,
  Sparkles,
  X,
} from 'lucide-react'
import { generate, local as t, pair, type Connection, type Provider } from './aiClient'
import type { AIState } from './aiSession'
import { diagramPrompt, exampleDiagram, parseDiagram, toDiagram } from './diagram'
import { Preview } from './art'
import { Modal } from './Dialogs'
import { type Language, tr } from './i18n'
import type { Project } from './model'
import './assistant.css'

type Props = {
  ai: AIState
  onPair: (link?: Connection) => void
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

function Connect({
  session,
  connect,
  close,
}: {
  session?: Connection
  connect: (c?: Connection) => void
  close: () => void
}) {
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
            '没有检测到 Codex 或 Antigravity CLI，请安装并登录，再重新打开 Figloom。',
            'No supported CLI detected. Install and sign in to Codex or Antigravity CLI, then reopen Figloom.',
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
            '在 Windows 上，用 Figloom 快捷方式或双击解压目录的 Figloom.cmd 即可自动连接。直接打开 HTML 时，可在该目录运行以下命令手动连接。',
            'Use the Figloom shortcut or open Figloom.cmd on Windows to connect automatically. For a standalone HTML file, run this command in its folder to pair manually.',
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

function unavailable(mode: AIState['mode'], provider: Provider) {
  if (mode === 'connecting') return t('正在检测本机助手…', 'Checking local assistants…')
  if (mode === 'missing')
    return t(
      '未找到 Node.js 22+。安装后请重新打开 Figloom。',
      'Node.js 22+ is required. Install it and reopen Figloom.',
    )
  if (mode === 'failed')
    return t(
      '本机助手未连接。请从桌面快捷方式或 Figloom.cmd 重新打开 Figloom。',
      'The local assistant is offline. Reopen Figloom from its shortcut or Figloom.cmd.',
    )
  const cli = provider === 'codex' ? 'Codex CLI' : 'Antigravity CLI'
  return t(
    `未检测到 ${cli}。请选择已安装的助手，或安装并登录后重新打开 Figloom。`,
    `${cli} not found. Select an installed assistant or install it, sign in and reopen Figloom.`,
  )
}

function initialProvider(): Provider | 'manual' {
  try {
    const last = localStorage.getItem('figloom.provider')
    if (last === 'manual' || last === 'codex' || last === 'antigravity') return last
  } catch {
    // 隐私模式下继续使用本窗口选择。
  }
  return 'codex'
}

export function Assistant({
  ai,
  onPair,
  locale,
  open,
  close,
  doc,
  ids,
  reference,
  setReference,
  insert,
  notify,
}: Props) {
  const session = ai.link
  const [connecting, showConnect] = useState(false)
  const [preferred] = useState(initialProvider)
  const [choice, pick] = useState<Provider | 'manual'>()
  const available = session?.available
  let detected = preferred
  if (available && preferred !== 'manual' && !available[preferred]) {
    if (available.codex) detected = 'codex'
    else if (available.antigravity) detected = 'antigravity'
  }
  const provider = choice ?? (reference ? 'codex' : detected)
  const integrated = ai.mode !== 'browser'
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
    onPair(c)
    showConnect(false)
    if (c && !manual && !c.available[provider]) {
      fail(
        t(
          '未找到所选 CLI，请安装后重新打开 Figloom，或选择另一助手。',
          'Selected CLI not found. Install it and reopen Figloom or select another assistant.',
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
                  try {
                    localStorage.setItem('figloom.provider', e.target.value)
                  } catch {
                    // 无法保存偏好时仍可切换。
                  }
                  fail('')
                }}
              >
                <option value="codex">Codex</option>
                <option value="antigravity">Antigravity</option>
                <option value="manual">{t('其他 AI', 'Other AI')}</option>
              </select>
              {!manual && integrated && (
                <span role="status" className={connected ? 'ai-ready' : 'ai-unavailable'}>
                  {connected ? (
                    <>
                      <CircleCheck />
                      {t('已就绪', 'Ready')}
                    </>
                  ) : ai.mode === 'connecting' ? (
                    <LoaderCircle className="ai-spin" />
                  ) : (
                    t('不可用', 'Unavailable')
                  )}
                </span>
              )}
              {!manual && !integrated && session && (
                <button type="button" className="secondary" disabled={busy} onClick={() => showConnect(true)}>
                  <Cable />
                  {connected ? t('已连接', 'Connected') : t('未检测到', 'Not found')}
                </button>
              )}
            </div>
            {integrated && !manual && !connected && (
              <p className="ai-note">{unavailable(ai.mode, provider)}</p>
            )}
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
                    disabled={integrated ? !connected || !ready : connected && !ready}
                    onClick={() => (connected ? void run() : showConnect(true))}
                  >
                    <Sparkles />
                    {integrated || connected ? t('生成', 'Generate') : t('连接助手', 'Pair CLI')}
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
      {connecting && !integrated && (
        <Connect session={session} close={() => showConnect(false)} connect={connect} />
      )}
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

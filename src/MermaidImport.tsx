import { useMemo, useState } from 'react'
import { ArrowDownToLine, ArrowUpRight, CodeXml, Copy, Maximize2, X } from 'lucide-react'
import { exampleDiagram, parseDiagram, toDiagram } from './diagram'
import { Preview } from './art'
import { Modal } from './Dialogs'
import { type Language, tr } from './i18n'
import type { Project } from './model'
import './mermaid-import.css'

type Props = {
  locale: Language
  open: boolean
  close: () => void
  doc: Project
  ids: string[]
  insert: (doc: Project) => void
  notify: (s: string) => void
}

export function MermaidImport({ locale, open, close, doc, ids, insert, notify }: Props) {
  const [large, zoom] = useState(false)
  const [code, setCode] = useState('')
  const [fallback, setFallback] = useState('')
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
  const t = (zh: string, en: string) => (locale === 'en' ? en : zh)
  const drawing = result.drawing
  const selected = ids.length > 0 && toDiagram(doc, ids)

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      notify(t('已复制到剪贴板', 'Copied to clipboard'))
    } catch {
      setFallback(code)
    }
  }

  return (
    <aside className="mermaid-import" aria-label={tr('导入 Mermaid')}>
      <div className="mermaid-head">
        <CodeXml />
        <b>{tr('导入 Mermaid')}</b>
        <button type="button" className="tiny" title={tr('关闭')} aria-label={tr('关闭')} onClick={close}>
          <X />
        </button>
      </div>
      <div className="scroll mermaid-body">
        <label className="mermaid-field">
          {t('流程图源代码', 'Flowchart source')}
          <textarea
            className="mermaid-code"
            spellCheck={false}
            maxLength={131072}
            value={code}
            placeholder={'flowchart LR\n  A["Input"] --> B("Encoder")\n  B --> C["Output"]'}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        <div className="mermaid-context">
          {code && (
            <button type="button" onClick={copy}>
              <Copy />
              {tr('复制')}
            </button>
          )}
          {selected && (
            <button type="button" onClick={() => setCode(selected)}>
              {t('从选区读取', 'Read selection')}
            </button>
          )}
        </div>
        <p className="mermaid-note">
          {t(
            '支持 flowchart 和 graph 的常用语法。每行一条连线，不支持 subgraph。',
            'Common flowchart and graph syntax. Use one link per line. Subgraphs are unsupported.',
          )}
        </p>
        {result.warning && (
          <p role="alert" className="mermaid-error">
            {result.warning}
          </p>
        )}
        {drawing && (
          <div className="mermaid-output">
            <div className="spread">
              <b>{t('预览', 'Preview')}</b>
              <small>
                {drawing.nodes.length} {t('个图形', 'shapes')} · {drawing.edges.length} {t('条连线', 'links')}
              </small>
            </div>
            <button
              type="button"
              className="mermaid-preview"
              aria-label={t('放大预览', 'Enlarge preview')}
              onClick={() => zoom(true)}
            >
              <Preview doc={drawing} />
              <Maximize2 />
            </button>
          </div>
        )}
        {!code.trim() && (
          <button type="button" className="mermaid-example" onClick={() => setCode(exampleDiagram)}>
            {t('试用离线示例', 'Try offline example')}
            <ArrowUpRight />
          </button>
        )}
      </div>
      {drawing && (
        <div className="mermaid-foot">
          <button type="button" className="primary" onClick={() => insert(drawing)}>
            <ArrowDownToLine />
            {t('插入画布', 'Insert into canvas')}
          </button>
          <small>
            {t('保留原图，可逐项编辑或一次撤销。', 'Keeps the original. Edit each part or undo in one step.')}
          </small>
        </div>
      )}
      {large && drawing && (
        <Modal title={t('预览', 'Preview')} close={() => zoom(false)} wide>
          <div className="mermaid-large">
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

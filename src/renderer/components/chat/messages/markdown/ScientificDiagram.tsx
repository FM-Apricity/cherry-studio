import { type ReactNode, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { diagramSvgUrl, drawSmiles } from './scientificDiagramUtils'

type DiagramKind = 'svg' | 'smiles'

interface Props {
  kind: DiagramKind
  source: string
  inline?: boolean
  sourceView?: ReactNode
}

export default function ScientificDiagram({ kind, source, inline = false, sourceView }: Props) {
  const { t } = useTranslation()
  const sourceId = useId()
  const [showSource, setShowSource] = useState(false)
  const [result, setResult] = useState<{ source: string; kind: DiagramKind; url?: string; failed?: boolean }>()
  const current = result?.source === source && result.kind === kind ? result : undefined

  useEffect(() => {
    let cancelled = false
    const render = async () => {
      try {
        const url = kind === 'smiles' ? await drawSmiles(source) : diagramSvgUrl(source)
        if (!cancelled) setResult({ source, kind, url })
      } catch {
        if (!cancelled) setResult({ source, kind, failed: true })
      }
    }
    void render()
    return () => {
      cancelled = true
    }
  }, [kind, source])

  return (
    <span
      className={inline ? 'inline-flex max-w-full flex-col align-middle' : 'flex max-w-full flex-col gap-2'}
      style={{ whiteSpace: 'normal' }}>
      {current?.url && (
        <img
          src={current.url}
          alt={kind === 'smiles' ? t('markdown.diagram.molecule', { smiles: source }) : t('markdown.diagram.svg')}
          className="max-w-full rounded-md bg-white"
          style={{
            width: kind === 'smiles' ? (inline ? 180 : 360) : '100%',
            height: 'auto',
            maxHeight: 600,
            objectFit: 'contain'
          }}
          onError={() => setResult({ source, kind, failed: true })}
        />
      )}
      {current?.failed && <span role="alert">{t('markdown.diagram.failed')}</span>}
      {!current && <span role="status">{t('markdown.diagram.loading')}</span>}
      <button
        type="button"
        className="self-start text-xs text-link hover:underline"
        aria-expanded={showSource || !!current?.failed}
        aria-controls={sourceId}
        onClick={() => setShowSource((visible) => !visible)}>
        {t('markdown.diagram.source')}
      </button>
      {(showSource || current?.failed) && (
        <span id={sourceId} className="block max-w-full overflow-auto">
          {sourceView ?? <code style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{source}</code>}
        </span>
      )}
    </span>
  )
}

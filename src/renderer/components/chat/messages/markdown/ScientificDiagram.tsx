import { Code2 } from 'lucide-react'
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
      className={
        inline
          ? 'inline-flex max-w-full flex-col items-center align-middle'
          : 'flex w-full max-w-full flex-col items-center gap-2'
      }
      style={{ whiteSpace: 'normal' }}>
      <span
        className={
          inline
            ? 'inline-grid max-w-full grid-cols-[auto_auto] items-start gap-1'
            : 'grid w-full max-w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start'
        }>
        {current?.url && (
          <img
            src={current.url}
            alt={kind === 'smiles' ? t('markdown.diagram.molecule', { smiles: source }) : t('markdown.diagram.svg')}
            className={
              inline
                ? 'col-start-1 row-start-1 block max-w-full rounded-md bg-white'
                : 'col-start-2 row-start-1 block max-w-full rounded-md bg-white justify-self-center'
            }
            style={{ width: 'auto', height: 'auto', objectFit: 'contain' }}
            onError={() => setResult({ source, kind, failed: true })}
          />
        )}
        {current?.failed && (
          <span role="alert" className={inline ? 'col-start-1 row-start-1' : 'col-start-2 row-start-1'}>
            {t('markdown.diagram.failed')}
          </span>
        )}
        {!current && (
          <span role="status" className={inline ? 'col-start-1 row-start-1' : 'col-start-2 row-start-1'}>
            {t('markdown.diagram.loading')}
          </span>
        )}
        <button
          type="button"
          className={
            inline
              ? 'col-start-2 row-start-1 flex size-6 items-center justify-center rounded-md border border-border-subtle bg-background text-muted-foreground shadow-sm transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2'
              : 'col-start-3 row-start-1 flex size-6 items-center justify-center justify-self-end rounded-md border border-border-subtle bg-background text-muted-foreground shadow-sm transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2'
          }
          aria-label={t('markdown.diagram.source')}
          title={t('markdown.diagram.source')}
          aria-expanded={showSource || !!current?.failed}
          aria-controls={sourceId}
          onClick={() => setShowSource((visible) => !visible)}>
          <Code2 size={14} aria-hidden="true" />
        </button>
      </span>
      {(showSource || current?.failed) && (
        <span id={sourceId} className="block w-full max-w-full overflow-auto">
          {sourceView ?? <code style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{source}</code>}
        </span>
      )}
    </span>
  )
}

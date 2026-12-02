import { ChevronDown, Globe, Paperclip, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Tooltip } from '@cherrystudio/ui'
import ModelAvatar from '@renderer/components/Avatar/ModelAvatar'
import { CherryCloudModelSelector } from '@renderer/components/cherryCloud/CherryCloudModelSelector'
import { ModelSpeedControl } from '@renderer/components/ModelSpeedControl'
import { toast } from '@renderer/services/toast'
import { filterSupportedFiles } from '@renderer/utils/file'
import { toComposerAttachments } from '@renderer/utils/message/composerAttachment'
import { isNonChatModel } from '@shared/utils/model'
import type { WebToolUnavailableReason } from '@shared/utils/provider'

import type { QuickAssistantInput } from '../useQuickAssistantInput'

const REASON_KEYS: Partial<Record<WebToolUnavailableReason, string>> = {
  'no-backend': 'settings.tool.websearch.search_provider_placeholder',
  'model-unsupported': 'chat.input.web_search.builtin.disabled_content',
  'gemini-function-tool-conflict': 'chat.mcp.warning.gemini_web_search',
  'openai-minimal-reasoning': 'chat.web_search.warning.openai'
}

export default function AssistantInputControls({
  input,
  disabled,
  onFocusInput
}: {
  input: QuickAssistantInput
  disabled: boolean
  onFocusInput: () => void
}) {
  const { t } = useTranslation()
  const [selecting, setSelecting] = useState(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const { model, files, setFiles, fileCapabilities, searchUnavailableReason } = input
  const reportError = (error: unknown) => toast.error(error instanceof Error ? error.message : String(error))
  const searchHint = searchUnavailableReason
    ? t(REASON_KEYS[searchUnavailableReason] ?? 'error.model.not_exists')
    : t('chat.input.web_search.label')
  const chooseFiles = async () => {
    if (selecting) return
    setSelecting(true)
    try {
      const selected = await window.api.file.select({
        properties: ['openFile', 'multiSelections'],
        filters: [
          {
            name: 'Files',
            extensions:
              fileCapabilities.supportedExts.length > 20
                ? ['*']
                : fileCapabilities.supportedExts.map((ext) => ext.replace(/^\./, ''))
          }
        ]
      })
      if (!selected) return
      const supported = await filterSupportedFiles(selected, fileCapabilities.supportedExts)
      if (!mounted.current) return
      if (supported.length !== selected.length) {
        toast.info(t('chat.input.file_not_supported_count', { count: selected.length - supported.length }))
      }
      setFiles((current) => [...current, ...toComposerAttachments(supported)])
    } catch (error) {
      reportError(error)
    } finally {
      if (mounted.current) {
        setSelecting(false)
        onFocusInput()
      }
    }
  }

  return (
    <div
      className="flex shrink-0 flex-col gap-1 px-2 pt-1 [-webkit-app-region:no-drag]"
      data-ui="quick-assistant.input-controls">
      <fieldset
        disabled={disabled || input.modelLoading}
        className="m-0 flex min-w-0 flex-wrap items-center gap-1 border-0 p-0">
        <CherryCloudModelSelector
          multiple={false}
          value={model}
          filter={(candidate) => !isNonChatModel(candidate)}
          onSelect={(next) => void input.selectModel(next).catch(reportError)}
          onOpenChange={(open) => {
            if (!open) onFocusInput()
          }}
          allowPresentationSwitch
          mountStrategy="lazy-keep"
          side="bottom"
          align="start"
          trigger={
            <Button variant="ghost" size="sm" className="min-w-0 max-w-full" aria-label={t('button.select_model')}>
              {model && <ModelAvatar model={model} size={18} />}
              <span className="max-w-44 truncate">{model?.name ?? t('button.select_model')}</span>
              <ChevronDown size={14} aria-hidden />
            </Button>
          }
        />
        {model && (
          <ModelSpeedControl
            model={model}
            reasoningEffort={input.reasoningEffort}
            side="bottom"
            onReasoningEffortChange={(effort) => void input.selectReasoningEffort(effort).catch(reportError)}
          />
        )}
        <Tooltip content={searchHint}>
          <span>
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('chat.input.web_search.label')}
              aria-pressed={input.webSearchEnabled}
              disabled={input.searchLoading || (!input.webSearchEnabled && Boolean(searchUnavailableReason))}
              onClick={() => void input.selectWebSearch(!input.webSearchEnabled).catch(reportError)}>
              <Globe size={16} aria-hidden />
              {t('chat.input.web_search.label')}
            </Button>
          </span>
        </Tooltip>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t('chat.input.upload.attachment')}
          disabled={!model || selecting}
          onClick={() => void chooseFiles()}>
          <Paperclip size={16} aria-hidden />
          {t('chat.input.upload.attachment')}
        </Button>
      </fieldset>
      {files.length > 0 && (
        <ul className="m-0 flex max-h-24 list-none flex-wrap gap-1 overflow-y-auto p-0">
          {files.map((file) => (
            <li
              key={file.fileTokenSourceId}
              className="flex max-w-full items-center gap-1 rounded border border-border px-2 text-xs">
              <span className="truncate" title={file.origin_name}>
                {file.origin_name}
              </span>
              <Button
                variant="ghost"
                size="sm"
                disabled={disabled}
                aria-label={`${t('common.delete')}: ${file.origin_name}`}
                onClick={() =>
                  setFiles((current) => current.filter((item) => item.fileTokenSourceId !== file.fileTokenSourceId))
                }>
                <X size={12} aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

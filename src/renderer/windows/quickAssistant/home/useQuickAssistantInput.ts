import { useCallback, useEffect, useState } from 'react'

import { usePreference } from '@data/hooks/usePreference'
import { useComposerFileCapabilities } from '@renderer/components/composer/variants/shared/useComposerFileCapabilities'
import { useModels } from '@renderer/hooks/useModel'
import { useProviderById } from '@renderer/hooks/useProvider'
import { useWebSearchProviders } from '@renderer/hooks/useWebSearch'
import { getEffectiveMcpMode } from '@renderer/utils/mcpMode'
import type { ComposerAttachment } from '@renderer/utils/message/composerAttachment'
import { deriveThinkingOptions } from '@shared/ai/reasoning'
import type { QuickAssistantOverrides } from '@shared/data/preference/preferenceTypes'
import type { Assistant } from '@shared/data/types/assistant'
import type { Model } from '@shared/data/types/model'
import type { ReasoningEffortOption } from '@shared/types/aiSdk'
import { isNonChatModel } from '@shared/utils/model'
import { resolveWebToolRoutes } from '@shared/utils/provider'
import { resolveReadyWebSearchProvider } from '@shared/utils/webSearch'

export function useQuickAssistantInput(assistantId: string, assistant?: Assistant, assistantModel?: Model) {
  const [overrides, setOverrides] = usePreference('feature.quick_assistant.assistant_overrides')
  const [modelToolsPreferred] = usePreference('chat.web_search.model_tools_preferred')
  const { models, isLoading } = useModels({ enabled: true }, { fetchEnabled: Boolean(assistantId) })
  const saved = overrides[assistantId]
  const model =
    models.find((candidate) => candidate.id === saved?.modelId && !isNonChatModel(candidate)) ?? assistantModel
  const requestedEffort = saved?.reasoningEffort ?? assistant?.settings.reasoning_effort ?? 'default'
  const reasoningEffort = (model ? deriveThinkingOptions(model) : undefined)?.includes(requestedEffort)
    ? requestedEffort
    : 'default'
  const webSearchEnabled = saved?.webSearchEnabled ?? assistant?.settings.enableWebSearch ?? false
  const { provider } = useProviderById(model?.providerId)
  const {
    providers,
    defaultSearchKeywordsProvider,
    defaultFetchUrlsProvider,
    isLoading: searchLoading
  } = useWebSearchProviders()
  const searchProvider = resolveReadyWebSearchProvider(providers, defaultSearchKeywordsProvider, 'searchKeywords')
  const fetchProvider = resolveReadyWebSearchProvider(providers, defaultFetchUrlsProvider, 'fetchUrls')
  const routes =
    model && assistant
      ? resolveWebToolRoutes(model, provider, {
          webSearchEnabled: true,
          clientSearchAvailable: Boolean(searchProvider),
          clientFetchAvailable: Boolean(fetchProvider),
          modelToolsPreferred,
          endpointType: model.endpointTypes?.[0] ?? provider?.defaultChatEndpoint ?? undefined,
          hasFunctionToolSignals: getEffectiveMcpMode(assistant) !== 'disabled',
          reasoningEffort
        })
      : undefined
  const searchUnavailableReason = routes?.webSearch === 'none' ? (routes.reasons?.webSearch ?? 'no-backend') : undefined
  const fileCapabilities = useComposerFileCapabilities({ models: [], fallbackModel: model })
  const [files, setFiles] = useState<ComposerAttachment[]>([])
  useEffect(() => setFiles([]), [assistantId])

  const update = useCallback(
    (patch: QuickAssistantOverrides[string]) => {
      if (!assistantId) return Promise.resolve()
      return setOverrides({ ...overrides, [assistantId]: { ...overrides[assistantId], ...patch } })
    },
    [assistantId, overrides, setOverrides]
  )
  const selectModel = useCallback(
    (next: Model | undefined) => {
      if (!next) return Promise.resolve()
      const effort = deriveThinkingOptions(next)?.includes(reasoningEffort) ? reasoningEffort : 'default'
      return update({ modelId: next.id, reasoningEffort: effort })
    },
    [reasoningEffort, update]
  )
  const selectReasoningEffort = useCallback(
    (effort: ReasoningEffortOption) => update({ reasoningEffort: effort }),
    [update]
  )
  const selectWebSearch = useCallback((enabled: boolean) => update({ webSearchEnabled: enabled }), [update])

  return {
    model,
    modelLoading: Boolean(saved?.modelId) && isLoading,
    reasoningEffort,
    webSearchEnabled,
    effectiveWebSearchEnabled: webSearchEnabled && !searchUnavailableReason && !searchLoading,
    searchUnavailableReason,
    searchLoading,
    fileCapabilities,
    files,
    setFiles,
    selectModel,
    selectReasoningEffort,
    selectWebSearch
  }
}

export type QuickAssistantInput = ReturnType<typeof useQuickAssistantInput>

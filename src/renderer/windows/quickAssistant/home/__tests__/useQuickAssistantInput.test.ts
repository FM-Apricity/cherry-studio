import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { QuickAssistantOverrides } from '@shared/data/preference/preferenceTypes'
import type { Assistant } from '@shared/data/types/assistant'
import type { Model } from '@shared/data/types/model'

import { useQuickAssistantInput } from '../useQuickAssistantInput'

const state = vi.hoisted(() => ({
  overrides: {} as QuickAssistantOverrides,
  models: [] as Model[],
  modelLoading: false,
  reason: undefined as string | undefined,
  searchLoading: false,
  save: vi.fn(),
  routes: vi.fn()
}))
vi.mock('@data/hooks/usePreference', () => ({
  usePreference: (key: string) =>
    key === 'feature.quick_assistant.assistant_overrides' ? [state.overrides, state.save] : [true, vi.fn()]
}))
vi.mock('@renderer/hooks/useModel', () => ({
  useModels: () => ({ models: state.models, isLoading: state.modelLoading })
}))
vi.mock('@renderer/hooks/useProvider', () => ({ useProviderById: () => ({ provider: undefined }) }))
vi.mock('@renderer/hooks/useWebSearch', () => ({
  useWebSearchProviders: () => ({ providers: [], isLoading: state.searchLoading })
}))
vi.mock('@shared/utils/provider', () => ({ resolveWebToolRoutes: state.routes }))
vi.mock('@shared/utils/webSearch', () => ({ resolveReadyWebSearchProvider: () => undefined }))
vi.mock('@renderer/utils/mcpMode', () => ({ getEffectiveMcpMode: () => 'disabled' }))
vi.mock('@renderer/components/composer/variants/shared/useComposerFileCapabilities', () => ({
  useComposerFileCapabilities: () => ({ supportedExts: ['.pdf'] })
}))

const baseModel = {
  id: 'openai::base',
  providerId: 'openai',
  name: 'Base',
  capabilities: [],
  supportsStreaming: true,
  isEnabled: true,
  isHidden: false,
  reasoning: { selectableEfforts: ['low', 'high'] }
} as Model
const selectedModel = { ...baseModel, id: 'openai::selected', name: 'Selected' } as Model
const assistant = {
  id: 'assistant-1',
  modelId: baseModel.id,
  settings: { reasoning_effort: 'low', enableWebSearch: true }
} as Assistant

describe('useQuickAssistantInput', () => {
  beforeEach(() => {
    state.overrides = {}
    state.models = [baseModel, selectedModel]
    state.modelLoading = false
    state.searchLoading = false
    state.save.mockReset().mockImplementation(async (value) => {
      state.overrides = value
    })
    state.routes.mockReset().mockReturnValue({ webSearch: 'server', webFetch: 'none' })
  })

  it('starts with assistant values and writes only independent quick-assistant preferences', async () => {
    const original = { ...assistant, settings: { ...assistant.settings } }
    const { result, rerender } = renderHook(() => useQuickAssistantInput('assistant-1', assistant, baseModel))
    expect(result.current).toMatchObject({ model: baseModel, reasoningEffort: 'low', webSearchEnabled: true })
    await act(() => result.current.selectModel(selectedModel))
    rerender()
    await act(() => result.current.selectReasoningEffort('high'))
    rerender()
    await act(() => result.current.selectWebSearch(false))
    rerender()
    expect(state.overrides['assistant-1']).toEqual({
      modelId: selectedModel.id,
      reasoningEffort: 'high',
      webSearchEnabled: false
    })
    expect(assistant).toEqual(original)
  })

  it('keeps settings per assistant and restores them after reopening', async () => {
    state.overrides = {
      'assistant-1': { modelId: selectedModel.id, reasoningEffort: 'high', webSearchEnabled: false },
      'assistant-2': { reasoningEffort: 'low', webSearchEnabled: true }
    }
    const { result, rerender, unmount } = renderHook(({ id }) => useQuickAssistantInput(id, assistant, baseModel), {
      initialProps: { id: 'assistant-1' }
    })
    expect(result.current).toMatchObject({ model: selectedModel, reasoningEffort: 'high', webSearchEnabled: false })
    rerender({ id: 'assistant-2' })
    expect(result.current).toMatchObject({ model: baseModel, reasoningEffort: 'low', webSearchEnabled: true })
    await act(() => result.current.selectWebSearch(false))
    expect(state.overrides['assistant-1'].webSearchEnabled).toBe(false)
    unmount()
    const reopened = renderHook(() => useQuickAssistantInput('assistant-1', assistant, baseModel))
    expect(reopened.result.current.model).toBe(selectedModel)
    expect(reopened.result.current.reasoningEffort).toBe('high')
  })

  it('falls back when the saved model is absent and normalizes unsupported thinking', () => {
    state.overrides = { 'assistant-1': { modelId: 'openai::deleted', reasoningEffort: 'ultra' } }
    const { result } = renderHook(() => useQuickAssistantInput('assistant-1', assistant, baseModel))
    expect(result.current.model).toBe(baseModel)
    expect(result.current.reasoningEffort).toBe('default')
  })

  it('ignores an embedding model stored as a chat override', () => {
    state.models = [{ ...selectedModel, capabilities: ['embedding'] }]
    state.overrides = { 'assistant-1': { modelId: selectedModel.id } }
    const { result } = renderHook(() => useQuickAssistantInput('assistant-1', assistant, baseModel))
    expect(result.current.model).toBe(baseModel)
  })

  it('normalizes thinking when the newly selected model cannot reason', async () => {
    const { result } = renderHook(() => useQuickAssistantInput('assistant-1', assistant, baseModel))
    await act(() => result.current.selectModel({ ...selectedModel, reasoning: undefined }))
    expect(state.overrides['assistant-1'].reasoningEffort).toBe('default')
  })

  it('keeps a saved search preference but sends false when search is unavailable or loading', () => {
    state.routes.mockReturnValue({ webSearch: 'none', reasons: { webSearch: 'model-unsupported' } })
    const { result, rerender } = renderHook(() => useQuickAssistantInput('assistant-1', assistant, baseModel))
    expect(result.current.webSearchEnabled).toBe(true)
    expect(result.current.effectiveWebSearchEnabled).toBe(false)
    expect(result.current.searchUnavailableReason).toBe('model-unsupported')
    state.routes.mockReturnValue({ webSearch: 'server' })
    state.searchLoading = true
    rerender()
    expect(result.current.effectiveWebSearchEnabled).toBe(false)
    state.searchLoading = false
    rerender()
    expect(result.current.effectiveWebSearchEnabled).toBe(true)
    expect(state.routes).toHaveBeenLastCalledWith(
      baseModel,
      undefined,
      expect.objectContaining({ reasoningEffort: 'low', modelToolsPreferred: true })
    )
  })

  it('does not persist attachment drafts and clears them on assistant switch', () => {
    const { result, rerender } = renderHook(({ id }) => useQuickAssistantInput(id, assistant, baseModel), {
      initialProps: { id: 'assistant-1' }
    })
    act(() =>
      result.current.setFiles([
        { fileTokenSourceId: 'file-1', name: 'a.pdf', origin_name: 'a.pdf', ext: '.pdf', size: 1, type: 'document' }
      ])
    )
    expect(result.current.files).toHaveLength(1)
    rerender({ id: 'assistant-2' })
    expect(result.current.files).toEqual([])
    expect(state.save).not.toHaveBeenCalled()
  })
})

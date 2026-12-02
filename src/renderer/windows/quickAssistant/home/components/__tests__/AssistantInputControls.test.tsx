import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { FileMetadata } from '@renderer/types/file'
import type { Model } from '@shared/data/types/model'

import type { QuickAssistantInput } from '../../useQuickAssistantInput'
import AssistantInputControls from '../AssistantInputControls'

const state = vi.hoisted(() => ({ select: vi.fn(), filter: vi.fn(), error: vi.fn(), info: vi.fn() }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock('@cherrystudio/ui', () => ({
  Button: ({ children, ...props }: React.ComponentProps<'button'>) => (
    <button type="button" {...props}>
      {children}
    </button>
  ),
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>
}))
vi.mock('@renderer/components/Avatar/ModelAvatar', () => ({ default: () => null }))
vi.mock('@renderer/components/cherryCloud/CherryCloudModelSelector', () => ({
  CherryCloudModelSelector: ({ trigger }: { trigger: ReactNode }) => <>{trigger}</>
}))
vi.mock('@renderer/components/ModelSpeedControl', () => ({
  ModelSpeedControl: () => (
    <button type="button" aria-label="thinking">
      Thinking
    </button>
  )
}))
vi.mock('@renderer/services/toast', () => ({ toast: { error: state.error, info: state.info } }))
vi.mock('@renderer/utils/file', () => ({ filterSupportedFiles: state.filter }))

const file = {
  id: 'file-1',
  name: 'a.pdf',
  origin_name: 'a.pdf',
  path: '/tmp/a.pdf',
  ext: '.pdf',
  size: 1,
  type: 'document'
} as FileMetadata
const model = {
  id: 'openai::test',
  name: 'Test',
  providerId: 'openai',
  capabilities: [],
  supportsStreaming: true,
  isEnabled: true,
  isHidden: false
} as Model

function Harness({ disabled = false, searchUnavailable = false }: { disabled?: boolean; searchUnavailable?: boolean }) {
  const [files, setFiles] = useState<QuickAssistantInput['files']>([])
  return (
    <AssistantInputControls
      disabled={disabled}
      onFocusInput={() => {}}
      input={
        {
          model,
          files,
          setFiles,
          modelLoading: false,
          reasoningEffort: 'default',
          webSearchEnabled: false,
          effectiveWebSearchEnabled: false,
          searchLoading: false,
          searchUnavailableReason: searchUnavailable ? 'model-unsupported' : undefined,
          fileCapabilities: { supportedExts: ['.pdf'] },
          selectModel: vi.fn(),
          selectReasoningEffort: vi.fn(),
          selectWebSearch: vi.fn()
        } as unknown as QuickAssistantInput
      }
    />
  )
}

describe('AssistantInputControls', () => {
  beforeEach(() => {
    state.select.mockReset().mockResolvedValue([file])
    state.filter
      .mockReset()
      .mockImplementation(async (files) => files.filter((item: FileMetadata) => item.ext === '.pdf'))
    state.error.mockReset()
    state.info.mockReset()
    Object.assign(window.api.file, { select: state.select })
  })

  it('exposes model, thinking, search and attachment controls', () => {
    render(<Harness />)
    expect(screen.getByRole('button', { name: 'button.select_model' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'thinking' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'chat.input.web_search.label' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'chat.input.upload.attachment' })).toBeEnabled()
  })

  it('selects, lists and removes attachments with the shared file picker', async () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'chat.input.upload.attachment' }))
    expect(await screen.findByText('a.pdf')).toBeInTheDocument()
    expect(state.select).toHaveBeenCalledWith({
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Files', extensions: ['pdf'] }]
    })
    fireEvent.click(screen.getByRole('button', { name: 'common.delete: a.pdf' }))
    expect(screen.queryByText('a.pdf')).not.toBeInTheDocument()
  })

  it('rejects unsupported files while keeping supported ones', async () => {
    state.select.mockResolvedValue([file, { ...file, id: 'file-2', name: 'b.mp3', origin_name: 'b.mp3', ext: '.mp3' }])
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'chat.input.upload.attachment' }))
    expect(await screen.findByText('a.pdf')).toBeInTheDocument()
    expect(screen.queryByText('b.mp3')).not.toBeInTheDocument()
    expect(state.info).toHaveBeenCalledWith('chat.input.file_not_supported_count')
  })

  it('reports file selection failures without adding a broken attachment', async () => {
    state.select.mockRejectedValueOnce(new Error('unreadable'))
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'chat.input.upload.attachment' }))
    await waitFor(() => expect(state.error).toHaveBeenCalledWith('unreadable'))
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
  })

  it('disables unsupported search and disables controls while sending', () => {
    const { rerender } = render(<Harness searchUnavailable />)
    expect(screen.getByRole('button', { name: 'chat.input.web_search.label' })).toBeDisabled()
    rerender(<Harness disabled />)
    expect(screen.getByRole('button', { name: 'button.select_model' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'chat.input.upload.attachment' })).toBeDisabled()
  })
})

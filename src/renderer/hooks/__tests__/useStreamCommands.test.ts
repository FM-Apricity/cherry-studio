import { projectionIpc } from '@test-mocks/renderer/ProjectionIpc'
import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { useStreamCommands } from '../useStreamCommands'

afterEach(() => vi.restoreAllMocks())

it.each([true, false])('forwards explicit search=%s together with model, thinking and file parts', async (enabled) => {
  const ipc = projectionIpc()
  const fallback = ipc.request.getMockImplementation()!
  const accepted: unknown[] = []
  ipc.request.mockImplementation(async (route, input) => {
    if (route === 'ai.stream.open') {
      accepted.push(input)
      return { ok: true, data: { mode: 'started' } }
    }
    return fallback(route, input)
  })
  const hook = renderHook(() => useStreamCommands('quick-controls'))
  await act(async () => {
    await hook.result.current.sendMessage(
      { text: '', files: [{ type: 'file', url: 'file:///tmp/a.pdf', mediaType: 'application/pdf' }] },
      {
        throwOnError: true,
        body: { mentionedModels: ['p::m'], reasoningEffort: 'high', webSearchEnabled: enabled }
      }
    )
  })
  expect(accepted).toEqual([
    expect.objectContaining({
      mentionedModelIds: ['p::m'],
      reasoningEffort: 'high',
      webSearchEnabled: enabled,
      userMessageParts: [
        { type: 'file', url: 'file:///tmp/a.pdf', mediaType: 'application/pdf' },
        { type: 'text', text: '' }
      ]
    })
  ])
  hook.unmount()
})

it.each(['failure', 'blocked'])('rejects opt-in %s submissions and rolls back the optimistic message', async (mode) => {
  const ipc = projectionIpc()
  const fallback = ipc.request.getMockImplementation()!
  ipc.request.mockImplementation(async (route, input) => {
    if (route === 'ai.stream.open') {
      if (mode === 'failure') throw new Error('offline')
      return { ok: true, data: { mode: 'blocked', reason: 'invalid-request', message: 'blocked' } }
    }
    return fallback(route, input)
  })
  const hook = renderHook(() => useStreamCommands('quick-failed'))
  await act(async () => {
    await expect(hook.result.current.sendMessage({ text: 'keep me' }, { throwOnError: true })).rejects.toThrow(
      mode === 'failure' ? 'offline' : 'blocked'
    )
  })
  expect(hook.result.current.messages).toEqual([])
  hook.unmount()
})

it('does not let an old opt-in failure remove the new topic draft', async () => {
  const ipc = projectionIpc()
  const fallback = ipc.request.getMockImplementation()!
  let reject!: (error: Error) => void
  let opened = false
  ipc.request.mockImplementation(async (route, input) => {
    if (route === 'ai.stream.open') {
      if (!opened) {
        opened = true
        return new Promise((_resolve, fail) => {
          reject = fail
        })
      }
      return { ok: true, data: { mode: 'started' } }
    }
    return fallback(route, input)
  })
  const hook = renderHook(({ topic }) => useStreamCommands(topic), { initialProps: { topic: 'quick-old' } })
  let sent!: Promise<void>
  act(() => {
    sent = hook.result.current.sendMessage({ text: 'old' }, { throwOnError: true })
  })
  hook.rerender({ topic: 'quick-new' })
  await act(async () => {
    await hook.result.current.sendMessage({ text: 'new' })
  })
  await act(async () => {
    reject(new Error('offline'))
    await expect(sent).rejects.toThrow('offline')
  })
  expect(hook.result.current.messages).toMatchObject([{ role: 'user', parts: [{ type: 'text', text: 'new' }] }])
  expect(hook.result.current.error).toBeUndefined()
  hook.unmount()
})

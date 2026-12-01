import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@renderer/i18n/resolver'

import ScientificDiagram from '../ScientificDiagram'
import type * as DiagramModule from '../scientificDiagramUtils'
import { drawSmiles } from '../scientificDiagramUtils'

vi.mock('../scientificDiagramUtils', async (importOriginal) => ({
  ...(await importOriginal<typeof DiagramModule>()),
  drawSmiles: vi.fn()
}))

const mockDraw = vi.mocked(drawSmiles)

describe('ScientificDiagram', () => {
  beforeEach(async () => {
    mockDraw.mockReset()
    await i18n.changeLanguage('en-US')
  })

  it('shows the original source and a readable error when rendering fails', async () => {
    render(<ScientificDiagram kind="svg" source="<svg><rect></svg>" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to render this diagram')
    expect(screen.getByText('<svg><rect></svg>')).toBeVisible()
  })

  it('allows opening and closing the original molecular notation', async () => {
    mockDraw.mockResolvedValue('data:image/svg+xml,<svg/>')
    render(<ScientificDiagram kind="smiles" source="CCO" inline />)
    await screen.findByRole('img', { name: 'Molecular structure: CCO' })
    const button = screen.getByRole('button', { name: 'View source' })
    expect(button).toHaveAttribute('title', 'View source')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    const user = userEvent.setup()
    await user.tab()
    expect(button).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('CCO')).toBeVisible()
    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('CCO')).not.toBeInTheDocument()
  })

  it('does not let a slow old rendering overwrite the current molecule', async () => {
    let finishOld!: (url: string) => void
    mockDraw.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOld = resolve
        })
    )
    mockDraw.mockResolvedValueOnce('data:image/svg+xml,new')
    const { rerender } = render(<ScientificDiagram kind="smiles" source="CCO" />)
    rerender(<ScientificDiagram kind="smiles" source="CCC" />)
    expect(await screen.findByRole('img', { name: 'Molecular structure: CCC' })).toHaveAttribute(
      'src',
      'data:image/svg+xml,new'
    )
    await act(async () => {
      finishOld('data:image/svg+xml,old')
    })
    expect(screen.getByRole('img', { name: 'Molecular structure: CCC' })).toHaveAttribute(
      'src',
      'data:image/svg+xml,new'
    )
  })

  it('falls back to source if the browser cannot display the generated image', async () => {
    render(<ScientificDiagram kind="svg" source="<svg><rect/></svg>" />)
    fireEvent.error(await screen.findByRole('img', { name: 'SVG chart' }))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('<svg><rect/></svg>')).toBeVisible()
  })
})

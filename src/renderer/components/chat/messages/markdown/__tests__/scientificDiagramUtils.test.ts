import { describe, expect, it, vi } from 'vitest'

import { drawSmiles, sanitizeDiagramSvg } from '../scientificDiagramUtils'

const decodeSvg = (url: string) => decodeURIComponent(url.slice(url.indexOf(',') + 1))

describe('scientific diagrams', () => {
  it('preserves chart geometry, text and local gradient references', () => {
    const svg = sanitizeDiagramSvg(`<svg width="640" height="320">
      <defs><linearGradient id="bars"><stop offset="0" stop-color="#38bdf8"/></linearGradient></defs>
      <rect x="40" y="100" width="50" height="120" fill="url(#bars)"/>
      <polyline points="40,100 90,60 140,120" fill="none" stroke="blue"/>
      <text x="40" y="260" style="font-size:14px;fill:#333">频数</text>
    </svg>`)
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
    expect(doc.documentElement.getAttribute('viewBox')).toBe('0 0 640 320')
    expect(doc.querySelector('rect')?.getAttribute('fill')).toBe('url(#bars)')
    expect(doc.querySelector('polyline')?.getAttribute('points')).toBe('40,100 90,60 140,120')
    expect(doc.querySelector('text')?.textContent).toBe('频数')
  })

  it('removes executable content and remote resources without dropping the drawing', () => {
    const svg = sanitizeDiagramSvg(`<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">
      <script>alert(1)</script><foreignObject><div>HTML</div></foreignObject>
      <style>@import url(https://example.com/style.css);</style>
      <image href="https://example.com/tracker.png"/>
      <use href="https://example.com/a.svg#shape"/>
      <rect width="10" height="10" fill="url(https://example.com/paint.svg)" onclick="alert(2)"/>
      <animate attributeName="href" to="javascript:alert(1)"/>
    </svg>`)
    expect(svg).not.toMatch(/script|onload|onclick|foreignObject|<style|<image|<animate|https:\/\/example/)
    expect(svg).toContain('<rect')
  })

  it.each(['<svg><rect></svg>', '<box><svg/></box>', '<svg xmlns="https://example.com"/>'])(
    'rejects malformed or nonstandard SVG: %s',
    (source) => expect(() => sanitizeDiagramSvg(source)).toThrow()
  )

  it.each(['CCO', 'c1ccccc1', '[NH4+]'])(
    'draws a real molecule using the installed SMILES parser: %s',
    async (smiles) => {
      // JSDOM lacks canvas text metrics; the library has its own arithmetic fallback.
      const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
      try {
        const svg = decodeSvg(await drawSmiles(smiles))
        const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
        expect(doc.querySelector('parsererror')).toBeNull()
        expect(doc.documentElement.localName).toBe('svg')
        expect(doc.querySelector('line, path, text')).not.toBeNull()
      } finally {
        context.mockRestore()
      }
    }
  )

  it('rejects an invalid molecule rather than presenting a misleading structure', async () => {
    await expect(drawSmiles('not a molecule')).rejects.toBeDefined()
  })
})

import DOMPurify from 'dompurify'

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

/** Static drawings only: no HTML, CSS sheets, animation, links, or embedded resources. */
export function sanitizeDiagramSvg(source: string): string {
  if (source.length > 200_000) throw new Error('SVG is too large')
  const document = new DOMParser().parseFromString(source, 'image/svg+xml')
  const root = document.documentElement
  if (document.querySelector('parsererror') || root.localName !== 'svg') throw new Error('Invalid SVG')
  // An xmlns is commonly omitted in Markdown fences.
  if (!root.namespaceURI) root.setAttribute('xmlns', SVG_NAMESPACE)
  else if (root.namespaceURI !== SVG_NAMESPACE) throw new Error('Invalid SVG namespace')

  const clean = DOMPurify.sanitize(new XMLSerializer().serializeToString(root), {
    USE_PROFILES: { svg: true },
    FORBID_TAGS: ['style', 'a', 'image', 'foreignObject', 'animate', 'animateMotion', 'animateTransform', 'set'],
    RETURN_DOM: false
  })
  const sanitized = new DOMParser().parseFromString(clean, 'image/svg+xml')
  const svg = sanitized.documentElement
  if (sanitized.querySelector('parsererror') || svg.localName !== 'svg') throw new Error('Invalid sanitized SVG')
  for (const element of [svg, ...svg.querySelectorAll('*')]) {
    for (const attribute of Array.from(element.attributes)) {
      // Only local fragment references are useful in a self-contained chart.
      if (
        (attribute.localName === 'href' && !/^#[\w:.-]+$/.test(attribute.value)) ||
        (/url\s*\(/i.test(attribute.value) && !/^url\(\s*['"]?#[\w:.-]+['"]?\s*\)$/i.test(attribute.value)) ||
        /[\\@]/.test(attribute.value)
      ) {
        element.removeAttributeNode(attribute)
      }
    }
  }
  if (!svg.hasAttribute('viewBox')) {
    const width = Number.parseFloat(svg.getAttribute('width') ?? '')
    const height = Number.parseFloat(svg.getAttribute('height') ?? '')
    if (width > 0 && height > 0) svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  }
  svg.setAttribute('xmlns', SVG_NAMESPACE)
  return new XMLSerializer().serializeToString(svg)
}

/** The img context adds isolation: SVG never becomes part of the application's DOM. */
export function diagramSvgUrl(source: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sanitizeDiagramSvg(source))}`
}

export async function drawSmiles(source: string): Promise<string> {
  const smiles = source.trim()
  if (!smiles || smiles.length > 4096) throw new Error('Invalid SMILES length')
  const { default: SmilesDrawer } = await import('smiles-drawer')
  return new Promise((resolve, reject) => {
    SmilesDrawer.parse(
      smiles,
      (tree) => {
        try {
          const svg = document.createElementNS(SVG_NAMESPACE, 'svg')
          const drawer = new SmilesDrawer.SvgDrawer({ width: 360, height: 240, padding: 20 })
          drawer.draw(tree, svg, 'light')
          resolve(diagramSvgUrl(new XMLSerializer().serializeToString(svg)))
        } catch (error) {
          reject(error)
        }
      },
      reject
    )
  })
}

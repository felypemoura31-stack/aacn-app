import { describe, expect, it } from 'vitest'
import { CONQUISTAS } from './conquistas'
import { insigniaAnimada } from './insignia'

const svgs = import.meta.glob<string>('../assets/conquistas/*.svg', { query: '?raw', import: 'default', eager: true })

describe('insígnia animada', () => {
  // um ícone novo fora do formato ficaria sem animação (ou com o SVG quebrado) sem ninguém perceber
  it.each(CONQUISTAS.map((c) => c.id))('%s tem o desenho embrulhado e o reflexo por dentro', (id) => {
    const saida = insigniaAnimada(svgs[`../assets/conquistas/${id}.svg`])
    expect(saida).toMatch(/<g clip-path="[^"]*"><g class="miolo">/)
    expect(saida).toMatch(/<\/g><g transform="skewX\(-20\)"><rect class="reflexo"[^>]*\/><\/g><\/g>/)
    expect(saida.match(/<g[ >]/g)).toHaveLength(saida.match(/<\/g>/g)!.length)
  })
})

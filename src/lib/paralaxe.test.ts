import { describe, expect, it } from 'vitest'
import { desvio, inclinacaoDoAparelho } from './paralaxe'

describe('inclinacaoDoAparelho', () => {
  it.each([
    ['deitado na mesa', 0, 0, 0, 0],
    ['deitado, lado direito para baixo', 0, 20, 20, 0],
    ['na mão, a 45 graus', 45, 0, 0, 45],
    ['em pé', 90, 0, 0, 90],
    ['em pé, girado 30 graus para o lado', 60, 90, 30, 90],
  ])('%s', (_, beta, gamma, lado, frente) => {
    const r = inclinacaoDoAparelho(beta, gamma)
    expect(r.lado).toBeCloseTo(lado, 5)
    expect(r.frente).toBeCloseTo(frente, 5)
  })
})

describe('desvio', () => {
  it('é proporcional dentro do alcance', () => {
    expect(desvio(55, 45)).toBeCloseTo(0.5)
    expect(desvio(35, 45)).toBeCloseTo(-0.5)
  })
  it('para em -1 e 1', () => {
    expect(desvio(120, 45)).toBe(1)
    expect(desvio(-30, 45)).toBe(-1)
  })
  it('vai pelo caminho curto quando o ângulo vira de 180 para -180', () => {
    expect(desvio(-175, 175)).toBeCloseTo(0.5)
  })
})

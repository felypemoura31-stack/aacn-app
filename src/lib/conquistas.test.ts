import regras from '../../firestore.rules?raw'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../firebase', () => ({ db: {} }))

import { CONQUISTAS, DIAS_PARA_AVISAR, conquistasNovas, formatarRaridade } from './conquistas'
import type { ConquistaResgatada } from '../types'

const agora = Date.UTC(2026, 11, 14)
const ganha = (conquista: string, diasAtras: number | null) =>
  ({ conquista, criadoEm: diasAtras == null ? null : agora - diasAtras * 86_400_000 }) as unknown as ConquistaResgatada

describe('aviso de conquista nova', () => {
  it('avisa as recentes que a pessoa ainda não fechou', () => {
    const novas = conquistasNovas([ganha('a', 1), ganha('b', 2), ganha('c', null)], new Set(['b']), agora)
    expect(novas.map((d) => d.conquista)).toEqual(['a', 'c'])
  })
  it('não despeja conquistas antigas num aparelho novo', () => {
    expect(conquistasNovas([ganha('velha', DIAS_PARA_AVISAR + 1)], new Set(), agora)).toEqual([])
  })
})

describe('raridade', () => {
  it('mostra a parte dos associados com uma casa decimal', () => {
    expect(formatarRaridade(1, 8)).toBe('12,5%')
    expect(formatarRaridade(3, 3)).toBe('100%')
    expect(formatarRaridade(0, 50)).toBe('0%')
  })
  it('alguém tem, mas é menos de 0,1%', () => {
    expect(formatarRaridade(1, 5000)).toBe('<0,1%')
  })
  it('nunca passa de 100% e aguenta base vazia', () => {
    expect(formatarRaridade(12, 10)).toBe('100%')
    expect(formatarRaridade(0, 0)).toBe('—')
  })
})

describe('definições', () => {
  it('as duas concedidas pela diretoria nunca são resgatadas sozinhas e só aparecem para quem tem', () => {
    for (const id of ['maoamiga', 'cascavel11']) {
      const c = CONQUISTAS.find((x) => x.id === id)!
      expect(c.exclusiva).toBe(true)
      expect(c.ok({ jogos: 99, noturnos: 99, mensalidades: 99, sequencia: 99, timeAprovado: true, parceiro: true })).toBe(false)
    }
  })
  it('os bônus do app são os mesmos das regras do banco', () => {
    const bloco = regras.slice(regras.indexOf('function bonusConquista'), regras.indexOf('function metaJogos'))
    const noBanco = Object.fromEntries([...bloco.matchAll(/'(\w+)': (\d+)/g)].map((m) => [m[1], Number(m[2])]))
    expect(noBanco).toEqual(Object.fromEntries(CONQUISTAS.map((c) => [c.id, c.bonus])))
  })
})

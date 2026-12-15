import { useCallback, useEffect, useState } from 'react'

const RAD = Math.PI / 180

/**
 * Para onde o aparelho está inclinado, em graus. Passa pela direção da gravidade porque `gamma` sozinho
 * dá saltos quando o celular está em pé (beta perto de 90).
 */
export function inclinacaoDoAparelho(beta: number, gamma: number) {
  const b = beta * RAD
  const g = gamma * RAD
  return {
    lado: Math.asin(Math.cos(b) * Math.sin(g)) / RAD,
    frente: Math.atan2(Math.sin(b), Math.cos(b) * Math.cos(g)) / RAD,
  }
}

/** Diferença entre dois ângulos pelo caminho mais curto, de -180 a 180. */
const diferenca = (a: number, b: number) => ((a - b + 540) % 360) - 180

/** Quanto o aparelho saiu do ponto neutro, de -1 a 1 (`alcance` graus ou mais já é o máximo). */
export function desvio(atual: number, neutro: number, alcance = 20) {
  return Math.max(-1, Math.min(1, diferenca(atual, neutro) / alcance))
}

// existe no Safari do iPhone (que exige um toque para liberar o sensor) e no Chrome recente
type Sensor = { requestPermission?: () => Promise<string> }
const sensor = () => (typeof DeviceOrientationEvent === 'undefined' ? null : (DeviceOrientationEvent as unknown as Sensor))

/**
 * Paralaxe pelos sensores de movimento: enquanto `ativo`, o elemento que receber `ref` ganha `data-paralaxe` e as
 * variáveis CSS --px e --py (de -1 a 1). O desenho do efeito fica no index.css.
 * `ativar` só vem preenchido quando é preciso um toque da pessoa para liberar o sensor (iPhone).
 */
export function useParalaxe(ativo: boolean) {
  const [el, ref] = useState<HTMLElement | null>(null)
  const [estado, setEstado] = useState<'sem-botao' | 'pedir' | 'recusado'>('sem-botao')
  const ligado = ativo && !matchMedia('(prefers-reduced-motion: reduce)').matches

  // o pedido feito sem toque só é rejeitado quando o aparelho quer um toque da pessoa: aí aparece o botão
  useEffect(() => {
    if (!ligado) return
    sensor()?.requestPermission?.().catch(() => setEstado((e) => (e === 'sem-botao' ? 'pedir' : e)))
  }, [ligado])

  const ativar = useCallback(() => {
    sensor()?.requestPermission?.().then(
      (r) => setEstado(r === 'granted' ? 'sem-botao' : 'recusado'),
      () => setEstado('recusado'),
    )
  }, [])

  // escuta sempre: sem permissão simplesmente não chega evento
  useEffect(() => {
    if (!el || !ligado) return
    let neutro: { lado: number; frente: number } | null = null
    const mexer = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return // aparelho sem sensor manda um evento vazio
      const agora = inclinacaoDoAparelho(e.beta, e.gamma)
      neutro ??= { ...agora }
      el.style.setProperty('--px', desvio(agora.lado, neutro.lado).toFixed(3))
      el.style.setProperty('--py', desvio(agora.frente, neutro.frente).toFixed(3))
      el.dataset.paralaxe = ''
      // o ponto neutro acompanha devagar: se a pessoa muda o jeito de segurar, a carteirinha volta ao centro
      neutro.lado += diferenca(agora.lado, neutro.lado) * 0.005
      neutro.frente += diferenca(agora.frente, neutro.frente) * 0.005
    }
    window.addEventListener('deviceorientation', mexer)
    return () => {
      window.removeEventListener('deviceorientation', mexer)
      delete el.dataset.paralaxe
    }
  }, [el, ligado])

  return {
    ref,
    ativar: ligado && estado === 'pedir' ? ativar : null,
    recusado: ligado && estado === 'recusado',
  }
}

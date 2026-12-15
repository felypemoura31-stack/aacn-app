import { useEffect, useRef, useState } from 'react'

/** Faz o número correr do valor anterior até o novo (ex.: créditos que acabaram de cair). */
export function useContagem(valor: number, ms = 900) {
  const [mostrado, setMostrado] = useState(valor)
  const atual = useRef(valor)

  useEffect(() => {
    const de = atual.current
    // aba em segundo plano não roda requestAnimationFrame: o saldo não pode ficar parado no valor velho
    if (de === valor || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      atual.current = valor
      setMostrado(valor)
      return
    }
    const inicio = performance.now()
    let id = requestAnimationFrame(function passo(agora) {
      const t = Math.min(1, Math.max(0, (agora - inicio) / ms))
      atual.current = t < 1 ? Math.round(de + (valor - de) * (1 - (1 - t) ** 3)) : valor
      setMostrado(atual.current)
      if (t < 1) id = requestAnimationFrame(passo)
    })
    // se a aba for escondida no meio, garante o valor certo
    const fim = window.setTimeout(() => {
      cancelAnimationFrame(id)
      atual.current = valor
      setMostrado(valor)
    }, ms + 200)
    return () => {
      cancelAnimationFrame(id)
      window.clearTimeout(fim)
    }
  }, [valor, ms])

  return mostrado
}

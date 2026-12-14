import { useEffect, useState } from 'react'
import { collection, getCountFromServer, query, where } from 'firebase/firestore'
import { db } from '../firebase'
import { CONQUISTAS } from './conquistas'

/**
 * Raridade de cada conquista (como na Steam): quantos associados a têm, sobre o total de cadastrados. São contagens
 * feitas no servidor (custam 1 leitura a cada mil documentos), sem baixar os documentos. Mude `versao` para recontar.
 */
export function useRaridade(versao = 0) {
  const [r, setR] = useState<{ total: number; donos: Record<string, number> } | null>(null)

  useEffect(() => {
    let vivo = true
    Promise.all([
      getCountFromServer(collection(db, 'publicCards')),
      ...CONQUISTAS.map((c) => getCountFromServer(query(collection(db, 'conquistas'), where('conquista', '==', c.id)))),
    ])
      .then(([total, ...porConquista]) => {
        if (!vivo) return
        setR({ total: total.data().count, donos: Object.fromEntries(CONQUISTAS.map((c, i) => [c.id, porConquista[i].data().count])) })
      })
      .catch(() => {}) // sem internet, a raridade só não aparece
    return () => {
      vivo = false
    }
  }, [versao])

  return r
}

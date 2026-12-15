import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from './AuthContext'
import { CONQUISTAS, conquistasNovas, contextoDoJogador, reivindicarConquista, type ContextoConquistas, type DefConquista } from '../lib/conquistas'
import { IconeConquista } from '../components/IconeConquista'
import { formatarCreditos } from '../lib/credits'
import type { ConquistaResgatada, Estatisticas } from '../types'

export interface ConquistaDoJogador extends DefConquista {
  /** Atingiu a meta (mesmo que o bônus ainda esteja sendo creditado). */
  atingida: boolean
  /** Conquista do jogador (selo visível). */
  resgatada: boolean
  /** Aparece nas listas: as exclusivas só para quem a tem ou pode ter. */
  visivel: boolean
  /** Créditos que esta conquista pagou (0 se a diretoria concedeu sem bônus). */
  pago: number
}

interface ConquistasValue {
  carregando: boolean
  contexto: ContextoConquistas
  conquistas: ConquistaDoJogador[]
  bonusRecebido: number
}

const Ctx = createContext<ConquistasValue | undefined>(undefined)

// quais avisos de conquista a pessoa já fechou neste aparelho
const chaveVistas = (uid: string) => `conquistas-vistas-${uid}`
function lerVistas(uid: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(chaveVistas(uid)) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

/**
 * Acompanha as conquistas do jogador logado e, quando uma é atingida, resgata o bônus de
 * créditos sozinha (o banco confere a meta). Fica no topo do app para o bônus cair mesmo
 * que o jogador não abra a tela de histórico.
 */
export function ConquistasProvider({ children }: { children: ReactNode }) {
  const { player } = useAuth()
  const uid = player?.uid
  const [stats, setStats] = useState<Estatisticas | null | undefined>(undefined)
  const [resgatadas, setResgatadas] = useState<Record<string, ConquistaResgatada> | null>(null)
  const [sequencia, setSequencia] = useState(0)
  const [vistas, setVistas] = useState<Set<string>>(new Set())
  const ocupado = useRef(false)
  const falhou = useRef(new Set<string>())
  const tentativas = useRef(new Map<string, number>())
  const [rodada, setRodada] = useState(0)

  useEffect(() => {
    setStats(undefined)
    setResgatadas(null)
    setSequencia(0)
    setVistas(uid ? lerVistas(uid) : new Set())
    falhou.current.clear()
    tentativas.current.clear()
    if (!uid) return
    const unsubs = [
      onSnapshot(doc(db, 'stats', uid), (s) => setStats(s.exists() ? (s.data() as Estatisticas) : null), () => setStats(null)),
      onSnapshot(query(collection(db, 'conquistas'), where('uid', '==', uid)), (s) => {
        const m: Record<string, ConquistaResgatada> = {}
        s.docs.forEach((d) => (m[(d.data() as ConquistaResgatada).conquista] = d.data() as ConquistaResgatada))
        setResgatadas(m)
      }),
      // mensalidades pagas em sequência (a tesouraria atualiza a cada baixa): alimenta o "1 ano de AACN"
      onSnapshot(doc(db, 'sequencias', uid), (s) => setSequencia(s.exists() ? Number((s.data() as { meses?: number }).meses ?? 0) : 0), () => setSequencia(0)),
    ]
    return () => unsubs.forEach((u) => u())
  }, [uid])

  const contexto = useMemo(
    () => contextoDoJogador({ timeAprovado: !!player?.timeAprovado, role: player?.role ?? 'player', cargos: player?.cargos }, stats ?? null, sequencia),
    [player?.timeAprovado, player?.role, player?.cargos, stats, sequencia],
  )

  const conquistas = useMemo<ConquistaDoJogador[]>(
    () =>
      CONQUISTAS.map((c) => {
        const d = resgatadas?.[c.id]
        return { ...c, atingida: c.ok(contexto), resgatada: !!d, visivel: !c.exclusiva || !!d || c.ok(contexto), pago: d ? Number(d.creditos ?? 0) : 0 }
      }),
    [contexto, resgatadas],
  )

  // resgate automático, uma conquista por vez (cada uma soma na carteira)
  useEffect(() => {
    if (!player || stats === undefined || resgatadas === null || ocupado.current) return
    const pendentes = conquistas.filter((c) => c.atingida && !c.resgatada && !falhou.current.has(c.id))
    if (pendentes.length === 0) return
    ocupado.current = true
    ;(async () => {
      for (const c of pendentes) {
        try {
          await reivindicarConquista(player, c)
        } catch (e) {
          // tenta de novo em alguns segundos (conexão ruim, saldo desatualizado); depois de 3 falhas desiste até reabrir o app
          const n = (tentativas.current.get(c.id) ?? 0) + 1
          tentativas.current.set(c.id, n)
          falhou.current.add(c.id)
          console.warn('Não foi possível resgatar a conquista', c.id, e)
          if (n < 3) {
            setTimeout(() => {
              falhou.current.delete(c.id)
              setRodada((r) => r + 1)
            }, 8000 * n)
          }
        }
      }
    })().finally(() => {
      ocupado.current = false
      setRodada((r) => r + 1)
    })
  }, [player, stats, resgatadas, conquistas, rodada])

  const bonusRecebido = conquistas.reduce((s, c) => s + c.pago, 0)

  const novas = conquistasNovas(Object.values(resgatadas ?? {}), vistas).flatMap((d) => {
    const def = CONQUISTAS.find((c) => c.id === d.conquista)
    return def ? [{ def, creditos: Number(d.creditos ?? 0) }] : []
  })
  function fecharAviso() {
    const todas = new Set([...vistas, ...novas.map((n) => n.def.id)])
    setVistas(todas)
    try {
      if (uid) localStorage.setItem(chaveVistas(uid), JSON.stringify([...todas]))
    } catch {
      // sem armazenamento no aparelho o aviso volta na próxima abertura
    }
  }

  return (
    <Ctx.Provider value={{ carregando: stats === undefined || resgatadas === null, contexto, conquistas, bonusRecebido }}>
      {children}
      {novas.length > 0 && (
        <div role="status" className="no-print fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
          <div className="conquista-aviso chamfer panel max-h-[70vh] w-full max-w-sm overflow-y-auto border-gold/50 p-4 shadow-lg">
            <p className="text-xs font-bold uppercase tracking-widest text-gold">
              {novas.length === 1 ? 'Conquista desbloqueada' : 'Conquistas desbloqueadas'}
            </p>
            {novas.map(({ def, creditos }) => (
              <p key={def.id} className="mt-2 flex items-center gap-3 text-sm text-ink">
                <IconeConquista id={def.id} tamanho={40} className="conquista-icone shrink-0" />
                <span>
                  {def.titulo}
                  {creditos > 0 && <span className="block text-xs text-gold">+{formatarCreditos(creditos)} créditos</span>}
                </span>
              </p>
            ))}
            <button onClick={fecharAviso} className="btn-ghost mt-3 w-full">
              Ok
            </button>
          </div>
        </div>
      )}
    </Ctx.Provider>
  )
}

export function useConquistas() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useConquistas precisa do ConquistasProvider')
  return v
}

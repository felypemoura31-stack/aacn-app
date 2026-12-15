import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore'
import { db } from '../firebase'
import { paraMillis } from '../lib/status'
import type { Game, Participation, ParticipationStatus } from '../types'

const SITUACAO: Record<ParticipationStatus, string> = { ativa: 'Inscrito', presente: 'Presença confirmada', espera: 'Lista de espera', removida: 'Inscrição cancelada' }

function hojeIso() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const dia = (g: Game) => new Date(g.data + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })

/** Tela inicial: os próximos jogos, com "Novo" nos recém-criados, para a pessoa ver de cara e se inscrever. */
export function ProximosJogos({ uid }: { uid: string }) {
  const [jogos, setJogos] = useState<Game[]>([])
  const [minhas, setMinhas] = useState<Map<string, ParticipationStatus>>(new Map())

  useEffect(() => {
    const q = query(collection(db, 'games'), where('data', '>=', hojeIso()), orderBy('data'))
    return onSnapshot(q, (s) => setJogos(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Game)))
  }, [])

  useEffect(() => {
    const q = query(collection(db, 'participations'), where('uid', '==', uid))
    return onSnapshot(q, (s) =>
      setMinhas(new Map(s.docs.map((d) => [(d.data() as Participation).gameId, (d.data() as Participation).status]))),
    )
  }, [uid])

  // como na tela Jogos: os abertos, os cancelados (para ninguém ir ao campo à toa) e os em que a pessoa está inscrita
  const proximos = jogos.filter((g) => g.status !== 'encerrado' || minhas.has(g.id)).slice(0, 3)
  if (proximos.length === 0) return null

  return (
    <section className="no-print mb-6" aria-labelledby="proximos-jogos">
      <h2 id="proximos-jogos" className="mb-2 text-sm font-bold text-ink">
        Próximos jogos
      </h2>
      <ul className="escalonado space-y-2">
        {proximos.map((g) => {
          const minha = minhas.get(g.id)
          const cancelado = g.status === 'cancelado'
          const criado = paraMillis(g.criadoEm)
          const novo = !cancelado && criado != null && Date.now() - criado < 7 * 86_400_000
          return (
            <li key={g.id}>
              <Link to={`/jogos?jogo=${g.id}`} className={`panel flex flex-wrap items-center justify-between gap-x-3 gap-y-1 p-3 hover:bg-surface2 ${cancelado ? 'border-danger/50' : ''}`}>
                <span className="min-w-0 flex-1 basis-48">
                  <span className="block text-sm font-semibold text-ink">
                    {g.nome}
                    {novo && <span className="ml-2 rounded-full bg-gold px-2 py-0.5 text-[11px] font-bold text-bg">Novo</span>}
                  </span>
                  <span className="block text-xs text-mute">
                    {dia(g)}
                    {g.horario ? ` às ${g.horario}` : ''}
                    {g.local ? ` · ${g.local}` : ''}
                  </span>
                </span>
                <span className={`shrink-0 text-xs font-semibold ${cancelado ? 'text-danger' : minha ? 'text-ok' : 'text-accent-hi'}`}>
                  {cancelado ? 'Cancelado' : minha ? SITUACAO[minha] : 'Inscrever-se →'}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

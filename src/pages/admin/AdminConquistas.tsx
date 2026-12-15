import { useEffect, useRef, useState } from 'react'
import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { db } from '../../firebase'
import { useAuth } from '../../contexts/AuthContext'
import { IconeConquista } from '../../components/IconeConquista'
import { CONQUISTAS, concederConquista, formatarRaridade } from '../../lib/conquistas'
import { formatarCreditos } from '../../lib/credits'
import { useRaridade } from '../../lib/useRaridade'
import type { ConquistaResgatada, JogadorResumo } from '../../types'

type Filtro = 'todos' | 'tem' | 'naotem'

/** Admin: raridade de cada conquista, quem tem cada uma e concessão para várias pessoas de uma vez. */
export function AdminConquistas() {
  const { player: admin } = useAuth()
  const [associados, setAssociados] = useState<JogadorResumo[] | null>(null)
  const [escolhida, setEscolhida] = useState<string | null>(null)
  const [donos, setDonos] = useState<Set<string> | null>(null)
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [busca, setBusca] = useState('')
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [pagar, setPagar] = useState(true)
  const [ocupado, setOcupado] = useState(false)
  const [mensagem, setMensagem] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  const raridade = useRaridade(versao)
  const painel = useRef<HTMLElement>(null)

  useEffect(() => {
    return onSnapshot(collection(db, 'publicCards'), (s) =>
      setAssociados(
        s.docs
          .map((d) => ({ uid: d.id, ...d.data() }) as JogadorResumo)
          .sort((a, b) => a.nomeCompleto.localeCompare(b.nomeCompleto, 'pt-BR')),
      ),
    )
  }, [])

  useEffect(() => {
    setDonos(null)
    if (!escolhida) return
    return onSnapshot(query(collection(db, 'conquistas'), where('conquista', '==', escolhida)), (s) =>
      setDonos(new Set(s.docs.map((d) => (d.data() as ConquistaResgatada).uid))),
    )
  }, [escolhida])

  // no celular a lista de pessoas fica abaixo das conquistas: leva até ela
  useEffect(() => {
    if (escolhida) painel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [escolhida])

  const def = CONQUISTAS.find((c) => c.id === escolhida) ?? null
  const q = busca.trim().toLowerCase()
  const lista = (associados ?? []).filter((a) => {
    const tem = !!donos?.has(a.uid)
    if (filtro === 'tem' && !tem) return false
    if (filtro === 'naotem' && tem) return false
    return !q || a.nomeCompleto.toLowerCase().includes(q) || (a.timeNome ?? '').toLowerCase().includes(q)
  })
  const podemReceber = lista.filter((a) => !donos?.has(a.uid))
  const alvos = (associados ?? []).filter((a) => marcados.has(a.uid) && !donos?.has(a.uid))
  const quantosTem = (associados ?? []).filter((a) => donos?.has(a.uid)).length

  function escolher(id: string) {
    if (ocupado) return
    setEscolhida(id)
    setMarcados(new Set())
    setFiltro('todos')
    setBusca('')
    setPagar(true)
    setMensagem(null)
  }

  function marcar(uid: string, sim: boolean) {
    setMarcados((atual) => {
      const novo = new Set(atual)
      if (sim) novo.add(uid)
      else novo.delete(uid)
      return novo
    })
  }

  async function conceder() {
    if (!def || !admin || alvos.length === 0) return
    const creditos = pagar ? def.bonus * alvos.length : 0
    const pergunta = `Conceder "${def.titulo}" a ${alvos.length} associado(s)${creditos > 0 ? `, somando ${formatarCreditos(creditos)} créditos` : ''}?`
    if (!window.confirm(pergunta)) return
    setOcupado(true)
    const falhas: string[] = []
    // um por vez: cada concessão é um lote próprio (conquista, carteira, extrato e histórico)
    for (const [i, a] of alvos.entries()) {
      setMensagem(`Concedendo ${i + 1} de ${alvos.length}...`)
      try {
        await concederConquista({ uid: a.uid, nome: a.nomeCompleto }, def, pagar, { uid: admin.uid, nome: admin.nomeCompleto })
      } catch {
        falhas.push(a.nomeCompleto)
      }
    }
    setMarcados(new Set())
    setVersao((v) => v + 1)
    setOcupado(false)
    setMensagem(
      falhas.length === 0
        ? `Concedida a ${alvos.length} associado(s).`
        : `Concedida a ${alvos.length - falhas.length}. Não deu certo para: ${falhas.join(', ')}. Marque de novo para tentar.`,
    )
  }

  const filtros: [Filtro, string][] = [
    ['todos', `Todos (${associados?.length ?? 0})`],
    ['tem', `Têm (${donos ? quantosTem : '…'})`],
    ['naotem', `Não têm (${donos ? (associados?.length ?? 0) - quantosTem : '…'})`],
  ]

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <h1 className="text-xl font-bold text-ink">Conquistas</h1>
      <p className="mb-4 text-sm text-mute">
        A porcentagem é a parte dos associados que tem cada conquista. Toque numa para ver quem tem e conceder a várias pessoas de uma vez.
      </p>

      <ul className="escalonado mb-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {CONQUISTAS.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              aria-pressed={escolhida === c.id}
              onClick={() => escolher(c.id)}
              className={`panel flex w-full items-center gap-3 p-3 text-left hover:bg-surface2 ${escolhida === c.id ? 'ring-2 ring-accent-hi' : ''}`}
            >
              <IconeConquista id={c.id} tamanho={40} className="shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-ink">{c.titulo}</span>
                <span className="block text-xs text-mute">{c.bonus > 0 ? `+${formatarCreditos(c.bonus)} créditos` : 'sem créditos'}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-sm font-bold text-gold">{raridade ? formatarRaridade(raridade.donos[c.id] ?? 0, raridade.total) : '…'}</span>
                <span className="block text-[11px] text-mute">{raridade ? `${raridade.donos[c.id] ?? 0} de ${raridade.total}` : ''}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      {def && (
        <section ref={painel} className="panel scroll-mt-20 p-4" aria-labelledby="quem-tem">
          <h2 id="quem-tem" className="text-base font-bold text-ink">
            {def.titulo}
          </h2>
          <p className="text-xs text-mute">{def.desc}</p>

          <div className="mt-3 flex flex-wrap gap-2">
            {filtros.map(([id, rotulo]) => (
              <button
                key={id}
                type="button"
                aria-pressed={filtro === id}
                onClick={() => setFiltro(id)}
                className={`rounded-sm border px-3 py-1.5 text-sm font-medium ${filtro === id ? 'border-accent-hi bg-accent text-white' : 'border-line text-mute hover:text-ink'}`}
              >
                {rotulo}
              </button>
            ))}
          </div>

          <input
            type="search"
            aria-label="Buscar associado por nome ou time"
            placeholder="Buscar por nome ou time"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="input mt-3"
          />

          {filtro !== 'tem' && podemReceber.length > 0 && (
            <label className="mt-3 flex items-center gap-3 py-1 text-sm font-semibold text-ink">
              <input
                type="checkbox"
                checked={podemReceber.every((a) => marcados.has(a.uid))}
                onChange={(e) => podemReceber.forEach((a) => marcar(a.uid, e.target.checked))}
              />
              Marcar todos da lista ({podemReceber.length})
            </label>
          )}

          {(associados === null || donos === null) && <p className="mt-3 text-xs text-mute">Carregando...</p>}
          {associados && donos && lista.length === 0 && <p className="mt-3 text-sm text-mute">Ninguém neste filtro.</p>}
          {donos && (
            <ul className="mt-2 max-h-[55vh] divide-y divide-line overflow-y-auto border-y border-line">
              {lista.map((a) => {
                const tem = donos.has(a.uid)
                return (
                  <li key={a.uid}>
                    <label className="flex items-center gap-3 py-2.5">
                      <input type="checkbox" disabled={tem || ocupado} checked={tem || marcados.has(a.uid)} onChange={(e) => marcar(a.uid, e.target.checked)} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm text-ink">{a.nomeCompleto}</span>
                        <span className="block text-xs text-mute">{a.timeNome ?? 'Sem time'}</span>
                      </span>
                      {tem && <span className="shrink-0 text-xs font-semibold text-ok">já tem</span>}
                    </label>
                  </li>
                )
              })}
            </ul>
          )}

          {def.bonus > 0 ? (
            <label className="mt-3 flex items-center gap-3 text-sm text-mute">
              <input type="checkbox" checked={pagar} onChange={(e) => setPagar(e.target.checked)} />
              Pagar o bônus de +{formatarCreditos(def.bonus)} créditos a cada um
            </label>
          ) : (
            <p className="mt-3 text-sm text-mute">Esta conquista não dá créditos.</p>
          )}

          <button type="button" onClick={conceder} disabled={ocupado || alvos.length === 0} className="btn-primary mt-3 w-full">
            {alvos.length === 0 ? 'Marque quem vai receber' : `Conceder a ${alvos.length} associado(s)`}
          </button>
          {mensagem && (
            <p role="status" className="mt-2 text-sm text-ink">
              {mensagem}
            </p>
          )}
        </section>
      )}
    </div>
  )
}

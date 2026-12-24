import { useEffect, useState, type FormEvent } from 'react'
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore'
import { db } from '../../firebase'
import { useAuth } from '../../contexts/AuthContext'
import {
  adminAdicionarParticipante,
  adminRemoverParticipante,
  cancelarJogo,
  excluirJogo,
  formatarCreditos,
  promoverDaEspera,
  reais,
} from '../../lib/credits'
import { BotaoPixDoJogo } from '../../components/QrPixDoJogo'
import { baixarCsv } from '../../lib/csv'
import { ehFinanceiro } from '../../lib/roles'
import { linkEnviarWhatsapp, montarListaWhatsapp, ordemDeInscricao } from '../../lib/listaPresenca'
import { urlHttp } from '../../lib/redes'
import { formatarData, paraMillis } from '../../lib/status'
import type { Game, JogadorResumo, Participation } from '../../types'

interface FormJogo {
  nome: string
  data: string
  horario: string
  local: string
  localLink: string
  descricao: string
  valor: number
  custo: number
  vagas: string
}

const VAZIO: FormJogo = { nome: '', data: '', horario: '', local: '', localLink: '', descricao: '', valor: 10, custo: 10, vagas: '' }

function dadosDoJogo(f: FormJogo) {
  const link = f.localLink.trim()
  const url = link ? urlHttp(link) : null
  if (link && !url) throw new Error('O link do mapa não é um endereço http/https válido.')
  const vagas = f.vagas.trim() === '' ? null : Number(f.vagas)
  if (vagas !== null && (!Number.isInteger(vagas) || vagas < 0)) throw new Error('As vagas devem ser um número inteiro (ou vazio, para sem limite).')
  return {
    nome: f.nome.trim(),
    data: f.data,
    horario: f.horario || null,
    local: f.local.trim() || null,
    localLink: url,
    descricao: f.descricao.trim() || null,
    valor: f.valor,
    custoCreditos: f.custo,
    vagas,
  }
}

function Campos({ f, set, editando }: { f: FormJogo; set: (f: FormJogo) => void; editando?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <input required placeholder="Nome do jogo" value={f.nome} onChange={(e) => set({ ...f, nome: e.target.value })} className="input" />
      <div className="grid grid-cols-2 gap-2">
        <input required type="date" value={f.data} onChange={(e) => set({ ...f, data: e.target.value })} className="input" />
        <input type="time" value={f.horario} onChange={(e) => set({ ...f, horario: e.target.value })} className="input" />
      </div>
      <input maxLength={120} placeholder="Local (campo, endereço)" value={f.local} onChange={(e) => set({ ...f, local: e.target.value })} className="input" />
      <input maxLength={300} placeholder="Link do mapa (Google Maps)" value={f.localLink} onChange={(e) => set({ ...f, localLink: e.target.value })} className="input" />
      <textarea
        maxLength={1000}
        rows={3}
        placeholder="Descrição (regras do jogo, o que levar, horários...)"
        value={f.descricao}
        onChange={(e) => set({ ...f, descricao: e.target.value })}
        className="input col-span-2"
      />
      <label className="text-xs text-mute">
        Valor em dinheiro (R$)
        <input
          required
          type="number"
          min="0"
          step="0.01"
          value={f.valor}
          onChange={(e) => {
            const v = Number(e.target.value)
            // por padrão o custo em créditos acompanha o valor, enquanto forem iguais
            set({ ...f, valor: v, custo: f.custo === f.valor || !editando ? v : f.custo })
          }}
          className="input mt-1"
        />
      </label>
      <label className="text-xs text-mute">
        Custo em créditos
        <input required type="number" min="0" step="0.01" value={f.custo} onChange={(e) => set({ ...f, custo: Number(e.target.value) })} className="input mt-1" />
      </label>
      <label className="col-span-2 text-xs text-mute">
        Vagas (deixe vazio para sem limite; passando disso entra lista de espera)
        <input type="number" min="0" step="1" value={f.vagas} onChange={(e) => set({ ...f, vagas: e.target.value })} className="input mt-1" />
      </label>
    </div>
  )
}

export function AdminGames() {
  const { player: admin } = useAuth()
  const [games, setGames] = useState<Game[]>([])
  const [partsRecentes, setPartsRecentes] = useState<Participation[]>([])
  const [partsAberto, setPartsAberto] = useState<Participation[]>([])
  const [players, setPlayers] = useState<JogadorResumo[]>([])
  const [aberto, setAberto] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const [novo, setNovo] = useState<FormJogo>(VAZIO)
  const [editando, setEditando] = useState<string | null>(null)
  const [edit, setEdit] = useState<FormJogo>(VAZIO)

  const [lista, setLista] = useState<{ nome: string; texto: string } | null>(null)
  const [copiado, setCopiado] = useState(false)

  const [cancelando, setCancelando] = useState<string | null>(null) // jogo com o painel "Cancelar jogo" aberto
  const [motivo, setMotivo] = useState('')

  const [novoUid, setNovoUid] = useState('')
  const [novoModo, setNovoModo] = useState<'creditos' | 'dinheiro'>('creditos')

  useEffect(() => {
    const unsubG = onSnapshot(query(collection(db, 'games'), orderBy('data', 'desc')), (snap) =>
      setGames(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Game)),
    )
    const unsubJ = onSnapshot(query(collection(db, 'publicCards'), orderBy('nomeCompleto')), (snap) =>
      setPlayers(snap.docs.map((d) => ({ uid: d.id, ...d.data() }) as JogadorResumo)),
    )
    return () => {
      unsubG()
      unsubJ()
    }
  }, [])

  // Inscrever/cancelar mexe em créditos e dinheiro: só admin e tesoureiro. O organizador só vê a lista.
  const gerenciaInscricoes = ehFinanceiro(admin)

  const autor = () => ({ uid: admin!.uid, nome: admin!.nomeCompleto })

  const d0 = new Date()
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const hojeIso = iso(d0)

  // Só as inscrições dos jogos dos últimos 45 dias (e dos futuros) ficam abertas; as de um jogo mais antigo só enquanto ele está
  // expandido. Ler todas as inscrições de sempre gasta a cota diária de leituras do banco.
  const corteIso = iso(new Date(d0.getTime() - 45 * 86_400_000))
  const recentes = games.filter((g) => g.data >= corteIso).slice(0, 30).map((g) => g.id).join(',')
  const abertoAntigo = aberto && !recentes.split(',').includes(aberto) ? aberto : null
  useEffect(() => {
    if (!recentes) return setPartsRecentes([])
    return onSnapshot(query(collection(db, 'participations'), where('gameId', 'in', recentes.split(','))), (snap) =>
      setPartsRecentes(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Participation)),
    )
  }, [recentes])
  useEffect(() => {
    if (!abertoAntigo) return setPartsAberto([])
    return onSnapshot(query(collection(db, 'participations'), where('gameId', '==', abertoAntigo)), (snap) =>
      setPartsAberto(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Participation)),
    )
  }, [abertoAntigo])
  const parts = [...partsRecentes, ...partsAberto]

  async function criar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    try {
      await addDoc(collection(db, 'games'), {
        ...dadosDoJogo(novo),
        inscritos: 0,
        espera: 0,
        status: 'aberto',
        criadoEm: serverTimestamp(),
      })
      setNovo(VAZIO)
    } catch (err) {
      setErro((err as Error).message || 'Não foi possível criar o jogo.')
    }
  }

  function abrirEdicao(g: Game) {
    if (editando === g.id) return setEditando(null)
    setEditando(g.id)
    setEdit({
      nome: g.nome,
      data: g.data,
      horario: g.horario ?? '',
      local: g.local ?? '',
      localLink: g.localLink ?? '',
      descricao: g.descricao ?? '',
      valor: g.valor,
      custo: g.custoCreditos,
      vagas: g.vagas == null ? '' : String(g.vagas),
    })
  }

  async function salvarEdicao(e: FormEvent, g: Game) {
    e.preventDefault()
    setErro(null)
    try {
      await updateDoc(doc(db, 'games', g.id), dadosDoJogo(edit))
      setEditando(null)
    } catch (err) {
      setErro((err as Error).message || 'Não foi possível salvar as alterações do jogo.')
    }
  }

  async function alternar(g: Game) {
    if (g.status === 'cancelado' && !window.confirm(`Reabrir o jogo "${g.nome}"? Ele deixa de aparecer como cancelado e volta a aceitar inscrições.`)) return
    await updateDoc(doc(db, 'games', g.id), { status: g.status === 'aberto' ? 'encerrado' : 'aberto', motivoCancelamento: null })
  }

  function abrirCancelamento(g: Game) {
    setErro(null)
    setMotivo('')
    setCancelando(cancelando === g.id ? null : g.id)
  }

  async function confirmarCancelamento(g: Game, presentes: number) {
    if (presentes > 0) return setErro('Este jogo já tem presenças confirmadas. Remova-as antes (Inscritos → Remover) para os créditos serem devolvidos.')
    setErro(null)
    try {
      await cancelarJogo(g, motivo, autor())
      setCancelando(null)
      setMotivo('')
    } catch (e) {
      setErro((e as Error).message || 'Não foi possível cancelar o jogo.')
    }
  }

  async function excluir(g: Game) {
    // lê as inscrições agora: o jogo pode ser antigo, e a tela só mantém abertas as dos jogos recentes
    const doJogo = (await getDocs(query(collection(db, 'participations'), where('gameId', '==', g.id)))).docs
      .map((d) => ({ id: d.id, ...d.data() }) as Participation)
      .filter((p) => p.status !== 'removida')
    const presentes = doJogo.filter((p) => p.status === 'presente')
    const estornos = presentes.reduce((s, p) => s + (p.creditosDebitados ?? 0), 0)
    const aviso =
      `Excluir o jogo "${g.nome}" de vez?\n\n` +
      `• ${doJogo.length} inscrição(ões)/presença(s) serão apagadas.\n` +
      (estornos > 0 ? `• ${formatarCreditos(estornos)} créditos serão devolvidos a quem já jogou (aparece no extrato como estorno).\n` : '') +
      (presentes.length > 0 ? '• A presença deles deixa de contar nos jogos jogados e nas conquistas (bônus já pagos ficam).\n' : '') +
      '\nNão dá para desfazer.'
    if (!window.confirm(aviso)) return
    setErro(null)
    try {
      await excluirJogo(g, autor())
      if (aberto === g.id) setAberto(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  async function adicionar(g: Game) {
    const jogador = players.find((p) => p.uid === novoUid)
    if (!jogador) return
    setErro(null)
    try {
      await adminAdicionarParticipante(g, jogador, novoModo, autor())
      setNovoUid('')
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  async function remover(p: Participation) {
    setErro(null)
    try {
      await adminRemoverParticipante(p, autor())
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  async function promover(p: Participation) {
    setErro(null)
    try {
      await promoverDaEspera(p)
    } catch {
      setErro('Não foi possível chamar essa pessoa da lista de espera.')
    }
  }

  function abrirLista(g: Game) {
    setCopiado(false)
    setLista({ nome: g.nome, texto: montarListaWhatsapp(
        g,
        parts.filter((p) => p.gameId === g.id && p.status !== 'removida'),
        new Map(players.map((j) => [j.uid, j.timeNome])),
      ) })
  }

  async function copiarLista() {
    if (!lista) return
    await navigator.clipboard.writeText(lista.texto)
    setCopiado(true)
    setTimeout(() => setCopiado(false), 2000)
  }

  function exportar(g: Game, lista: Participation[]) {
    baixarCsv(
      `inscritos-${g.nome.replace(/\W+/g, '-').toLowerCase()}-${g.data}.csv`,
      ['Jogador', 'Situação', 'Pagamento', 'Créditos debitados', 'Check-in em', 'Check-in por'],
      lista.map((p) => [
        p.convidado ? `${p.jogadorNome} (convidado)` : p.jogadorNome,
        p.status === 'presente' ? 'Presente' : p.status === 'espera' ? 'Lista de espera' : 'Inscrito',
        p.pagoCom === 'creditos' ? 'Créditos' : p.pagoCom === 'dinheiro' ? 'Dinheiro' : '',
        p.creditosDebitados,
        p.presenteEm ? formatarData(paraMillis(p.presenteEm)) : '',
        p.checkInPorNome ?? '',
      ]),
    )
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <h1 className="mb-4 text-xl font-bold text-ink">Jogos</h1>

      <details className="panel mb-6">
        <summary className="cursor-pointer select-none px-4 py-3 text-sm font-bold text-ink">+ Novo jogo</summary>
        <form onSubmit={criar} className="space-y-3 px-4 pb-4">
          <Campos f={novo} set={setNovo} />
          <button type="submit" className="btn-primary">
            Criar jogo
          </button>
        </form>
      </details>

      {erro && <p className="mb-4 text-sm text-danger">{erro}</p>}

      <div className="space-y-3">
        {games.length === 0 && <p className="text-sm text-mute/70">Nenhum jogo cadastrado.</p>}
        {games.map((g) => {
          const doJogo = parts.filter((p) => p.gameId === g.id && p.status !== 'removida')
          const lista = doJogo.filter((p) => p.status !== 'espera').sort(ordemDeInscricao)
          const espera = doJogo.filter((p) => p.status === 'espera').sort(ordemDeInscricao)
          const expandido = aberto === g.id
          const cancelado = g.status === 'cancelado'
          const presentes = lista.filter((x) => x.status === 'presente')
          const carregado = g.data >= corteIso || g.id === abertoAntigo
          return (
            <div key={g.id} className={`panel p-4 ${cancelado ? 'border-danger/50' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">
                    {g.nome}
                    {cancelado && <span className="ml-2 rounded-full border border-danger/50 bg-danger/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-danger">Cancelado</span>}
                  </p>
                  <p className="text-xs text-mute">
                    {new Date(g.data + 'T12:00').toLocaleDateString('pt-BR')}
                    {g.horario ? ` às ${g.horario}` : ''} · {reais(g.valor)} / {formatarCreditos(g.custoCreditos)} créditos ·{' '}
                    {carregado ? lista.length : (g.inscritos ?? 0)}
                    {g.vagas != null ? `/${g.vagas}` : ''} inscritos{carregado ? ` (${presentes.length} presentes)` : ''}
                    {(carregado ? espera.length : (g.espera ?? 0)) > 0 ? ` · ${carregado ? espera.length : g.espera} na espera` : ''} · {g.status === 'aberto' ? 'inscrições abertas' : cancelado ? 'jogo cancelado' : 'encerrado'}
                  </p>
                  {cancelado && g.motivoCancelamento && <p className="text-xs text-danger">Motivo: {g.motivoCancelamento}</p>}
                  {g.local && <p className="text-xs text-mute/80">{g.local}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => abrirEdicao(g)} className="btn-ghost">
                    {editando === g.id ? 'Cancelar edição' : 'Editar'}
                  </button>
                  <button onClick={() => alternar(g)} className="btn-ghost">
                    {g.status === 'aberto' ? 'Encerrar' : 'Reabrir'}
                  </button>
                  {!cancelado && g.data >= hojeIso && (
                    <button onClick={() => abrirCancelamento(g)} className="btn-ghost text-danger">
                      {cancelando === g.id ? 'Voltar' : 'Cancelar jogo'}
                    </button>
                  )}
                  <button onClick={() => setAberto(expandido ? null : g.id)} className="btn-ghost">
                    {expandido ? 'Fechar' : 'Inscritos'}
                  </button>
                  {gerenciaInscricoes && (
                    <button onClick={() => excluir(g)} className="btn-ghost text-danger">
                      Excluir
                    </button>
                  )}
                </div>
              </div>

              {cancelando === g.id && !cancelado && (
                <div className="mt-4 space-y-3 border-t border-line pt-3">
                  <p className="text-sm font-semibold text-ink">Cancelar o jogo “{g.nome}”?</p>
                  <ul className="list-disc space-y-1 pl-5 text-xs text-mute">
                    <li>Ninguém mais consegue se inscrever e o check-in fica bloqueado.</li>
                    <li>
                      Os jogadores veem o jogo como <b className="text-danger">cancelado</b>
                      {lista.length + espera.length > 0 ? ` (${lista.length + espera.length} inscrito(s) na lista ou na espera, nada é cobrado)` : ''}.
                    </li>
                    <li>Dá para desfazer em “Reabrir”.</li>
                  </ul>
                  {presentes.length > 0 && (
                    <p className="rounded-sm border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">
                      Há {presentes.length} presença(s) já confirmada(s). Antes de cancelar, {gerenciaInscricoes ? 'remova cada uma em' : 'peça a um admin ou tesoureiro para remover cada uma em'}{' '}
                      <b>Inscritos → Remover</b>: o app devolve os créditos. Quem pagou em dinheiro precisa receber de volta na mão.
                    </p>
                  )}
                  <label className="block text-xs text-mute">
                    Motivo (opcional, os jogadores leem)
                    <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Ex.: chuva forte, poucos inscritos..." className="input mt-1" />
                  </label>
                  <button onClick={() => confirmarCancelamento(g, presentes.length)} disabled={presentes.length > 0}
                    className="rounded-sm bg-danger px-4 py-2 text-sm font-semibold uppercase tracking-wider text-white hover:opacity-90 disabled:opacity-50"
                  >
                    Confirmar o cancelamento
                  </button>
                </div>
              )}

              {editando === g.id && (
                <form onSubmit={(e) => salvarEdicao(e, g)} className="mt-4 space-y-3 border-t border-line pt-3">
                  <Campos f={edit} set={setEdit} editando />
                  <p className="text-xs text-mute/70">
                    Quem já se inscreveu mantém o que foi cobrado; o novo valor vale para as próximas inscrições.
                  </p>
                  <button type="submit" className="btn-primary">
                    Salvar alterações
                  </button>
                </form>
              )}

              {expandido && (
                <div className="mt-4 space-y-2 border-t border-line pt-3">
                  {lista.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-mute">
                      <span className="text-ink">
                        {p.jogadorNome}
                        {p.convidado && <span className="ml-2 rounded-full border border-line px-1.5 py-0.5 text-[10px] font-semibold text-mute">convidado</span>}
                      </span>
                      <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                        {p.status === 'ativa' && !cancelado && <BotaoPixDoJogo game={g} nome={p.jogadorNome} uid={p.uid} />}
                        {p.status === 'ativa'
                          ? 'aguardando check-in'
                          : p.pagoCom === 'creditos'
                            ? `presente · ${formatarCreditos(p.creditosDebitados)} créditos`
                            : 'presente · dinheiro'}
                        {gerenciaInscricoes && (
                          <button onClick={() => remover(p)} className="text-xs text-danger hover:underline">
                            Remover
                          </button>
                        )}
                      </span>
                    </div>
                  ))}
                  {lista.length === 0 && <p className="text-xs text-mute/70">Ninguém inscrito ainda.</p>}

                  {espera.length > 0 && (
                    <div className="mt-3 border-t border-line pt-3">
                      <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-warn">Lista de espera</p>
                      {espera.map((p, i) => (
                        <div key={p.id} className="flex items-center justify-between text-sm text-mute">
                          <span className="text-ink">
                            {i + 1}. {p.jogadorNome}
                            {p.convidado && <span className="ml-2 rounded-full border border-line px-1.5 py-0.5 text-[10px] font-semibold text-mute">convidado</span>}
                          </span>
                          <span className="flex items-center gap-3">
                            <button onClick={() => promover(p)} className="text-xs text-accent-hi hover:underline">
                              Chamar para o jogo
                            </button>
                            {gerenciaInscricoes && (
                              <button onClick={() => remover(p)} className="text-xs text-danger hover:underline">
                                Remover
                              </button>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {gerenciaInscricoes && (
                    <div className="flex flex-wrap gap-2 pt-2">
                      <select value={novoUid} onChange={(e) => setNovoUid(e.target.value)} className="input min-w-0 flex-1 basis-56">
                        <option value="">Inscrever na hora (com check-in)...</option>
                        {players
                          .filter((p) => !lista.some((x) => x.uid === p.uid))
                          .map((p) => (
                            <option key={p.uid} value={p.uid}>
                              {p.nomeCompleto}
                            </option>
                          ))}
                      </select>
                      <select value={novoModo} onChange={(e) => setNovoModo(e.target.value as 'creditos' | 'dinheiro')} className="input w-auto">
                        <option value="creditos">Check-in debitando créditos</option>
                        <option value="dinheiro">Check-in pago em dinheiro</option>
                      </select>
                      <button disabled={!novoUid} onClick={() => adicionar(g)} className="btn-primary">
                        Adicionar
                      </button>
                    </div>
                  )}

                  <div className="mt-2 flex flex-wrap gap-2">
                    <button onClick={() => abrirLista(g)} className="btn-primary">
                      Lista para WhatsApp
                    </button>
                    <button onClick={() => exportar(g, [...lista, ...espera])} className="btn-ghost">
                      Exportar inscritos (CSV)
                    </button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {lista && (
        <div className="modal fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/85 p-4">
          <div className="panel my-4 w-full max-w-md space-y-3 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-ink">Lista para WhatsApp: {lista.nome}</h2>
              <button onClick={() => setLista(null)} aria-label="Fechar" className="px-2 text-lg leading-none text-mute hover:text-ink">
                ×
              </button>
            </div>
            <p className="text-xs text-mute">Confira e, se quiser, edite o texto antes de enviar. Ao enviar, o WhatsApp abre para você escolher o grupo.</p>
            <textarea
              value={lista.texto}
              onChange={(e) => setLista({ ...lista, texto: e.target.value })}
              rows={16}
              className="input font-mono text-xs"
            />
            <div className="flex flex-wrap justify-end gap-2">
              <button onClick={copiarLista} className="btn-ghost">
                {copiado ? 'Copiado!' : 'Copiar texto'}
              </button>
              <a href={linkEnviarWhatsapp(lista.texto)} target="_blank" rel="noopener noreferrer" className="btn-primary">
                Enviar no WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

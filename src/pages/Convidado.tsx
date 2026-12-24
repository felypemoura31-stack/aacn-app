import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase'
import { MAX_CONVIDADOS_LINK, inscreverPeloLink, reais } from '../lib/credits'
import type { Game } from '../types'

type Feita = Awaited<ReturnType<typeof inscreverPeloLink>>

// guardada no aparelho para a pessoa reabrir o link e ver que já está inscrita (sem conta, não dá para ler do banco)
const chave = (gameId: string) => `aacn-convidado-${gameId}`
function lerGuardada(gameId: string): Feita | null {
  try {
    return JSON.parse(localStorage.getItem(chave(gameId)) ?? 'null') as Feita | null
  } catch {
    return null
  }
}

/** O link do jogo aberto por quem não está logado: o associado entra na conta; quem não é se inscreve como convidado. */
export function Convidado({ gameId }: { gameId: string }) {
  const [game, setGame] = useState<Game | null | undefined>(undefined)
  const [feita, setFeita] = useState<Feita | null>(() => lerGuardada(gameId))
  const [nome, setNome] = useState('')
  const [aceito, setAceito] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(
    () =>
      onSnapshot(
        doc(db, 'games', gameId),
        (s) => setGame(s.exists() ? ({ id: s.id, ...s.data() } as Game) : null),
        () => setGame(null),
      ),
    [gameId],
  )

  async function inscrever(e: FormEvent) {
    e.preventDefault()
    if (!game) return
    setEnviando(true)
    setErro(null)
    try {
      const r = await inscreverPeloLink(game, nome)
      setFeita(r)
      try {
        localStorage.setItem(chave(gameId), JSON.stringify(r))
      } catch {
        // sem armazenamento: só não lembra ao reabrir
      }
    } catch {
      setErro('Não consegui inscrever agora. As vagas podem ter mudado neste instante; tente de novo.')
    } finally {
      setEnviando(false)
    }
  }

  if (game === undefined) return <p className="px-4 py-8 text-center text-sm text-mute">Carregando...</p>

  const entrar = (
    <div className="panel mt-6 space-y-3 p-4 text-center">
      <p className="text-sm text-mute">
        <b className="text-ink">É associado da AACN?</b> Entre para se inscrever pela sua conta e usar seus créditos.
      </p>
      <Link to="/login" state={{ from: `/jogos?jogo=${encodeURIComponent(gameId)}` }} className="btn-ghost block w-full">
        Entrar na minha conta
      </Link>
    </div>
  )

  if (game === null)
    return (
      <div className="mx-auto max-w-sm px-4 py-8">
        <p className="text-center text-sm text-mute">Não encontrei este jogo. Peça o link de novo a quem enviou para você.</p>
        {entrar}
      </div>
    )

  const h = new Date()
  const hojeIso = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`
  const fechado =
    game.status === 'cancelado'
      ? `Este jogo foi cancelado${game.motivoCancelamento ? `: ${game.motivoCancelamento}` : ''}.`
      : game.status !== 'aberto' || game.data < hojeIso
        ? 'As inscrições deste jogo estão encerradas.'
        : null
  const lotado = game.vagas != null && (game.inscritos ?? 0) >= game.vagas
  const limite = (game.convidadosLink ?? 0) >= MAX_CONVIDADOS_LINK

  return (
    <div className="mx-auto max-w-sm px-4 py-8">
      <p className="text-center text-xs text-mute">Associação de Airsoft de Caldas Novas</p>
      <h1 className="mt-1 text-center text-xl font-bold text-ink">{game.nome}</h1>
      <p className="mt-1 text-center text-sm text-mute">
        {new Date(game.data + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })}
        {game.horario ? ` às ${game.horario}` : ''} · {reais(game.valor)}
      </p>
      {(game.local || game.localLink) && (
        <p className="mt-1 text-center text-sm text-mute">
          {game.local}
          {game.localLink && (
            <>
              {game.local ? ' · ' : ''}
              <a href={game.localLink} target="_blank" rel="noopener noreferrer" className="text-accent-hi underline">
                Ver no mapa
              </a>
            </>
          )}
        </p>
      )}
      {game.descricao && <p className="mt-3 whitespace-pre-line text-sm text-mute">{game.descricao}</p>}

      {!feita && entrar}

      {fechado ? (
        <p className="panel mt-6 p-4 text-center text-sm text-warn">{fechado}</p>
      ) : feita ? (
        <div className="panel mt-6 space-y-4 p-4">
          <div role="status" className="text-center">
            <p className="font-semibold text-ok">{feita.status === 'espera' ? 'Você está na lista de espera' : 'Inscrição feita'}</p>
            <p className="text-sm text-ink">{feita.nome}</p>
          </div>
          {feita.status === 'espera' ? (
            <p className="text-center text-sm text-mute">As vagas acabaram. O app não guarda seu contato: combine com quem convidou você para saber se abriu uma vaga.</p>
          ) : (
            game.valor > 0 && (
              <p className="text-center text-sm text-mute">
                Você não paga nada agora. O valor de {reais(game.valor)} é pago no dia do jogo, no check-in, por Pix ou em dinheiro.
              </p>
            )
          )}
          <button
            type="button"
            onClick={() => {
              setFeita(null)
              setNome('')
              setAceito(false)
            }}
            className="w-full text-xs text-mute underline hover:text-ink"
          >
            Inscrever outra pessoa
          </button>
        </div>
      ) : limite ? (
        <p className="panel mt-6 p-4 text-center text-sm text-warn">O limite de convidados pelo link foi atingido. Fale com quem convidou você.</p>
      ) : (
        <form onSubmit={inscrever} className="panel mt-6 space-y-4 p-4">
          <div>
            <h2 className="font-semibold text-ink">Não é associado? Inscreva-se como convidado</h2>
            <p className="mt-1 text-sm text-mute">Não precisa de cadastro. O pagamento é no dia do jogo, no check-in. Seu nome aparece na lista de inscritos.</p>
          </div>
          <label className="block text-sm text-mute">
            Nome e sobrenome
            <input required minLength={2} maxLength={80} autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} className="input mt-1" />
          </label>
          <label className="flex items-start gap-3 text-sm text-mute">
            <input type="checkbox" required checked={aceito} onChange={(e) => setAceito(e.target.checked)} className="mt-1" />
            <span>
              Li e aceito o{' '}
              <Link to="/termos" target="_blank" className="text-accent-hi underline">
                termo de responsabilidade
              </Link>
              . Menores de 18 anos precisam de autorização do responsável.
            </span>
          </label>
          {lotado && <p className="text-xs text-warn">As vagas acabaram: você entra na lista de espera.</p>}
          {erro && <p className="text-sm text-danger">{erro}</p>}
          <button type="submit" disabled={enviando} className="btn-primary w-full">
            {enviando ? 'Inscrevendo...' : lotado ? 'Entrar na lista de espera' : 'Inscrever-se como convidado'}
          </button>
        </form>
      )}

      {feita && entrar}
    </div>
  )
}

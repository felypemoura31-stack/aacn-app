import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { CarteirinhaImpressao } from '../components/CarteirinhaImpressao'
import { CarteirinhaTelaCheia } from '../components/CarteirinhaTelaCheia'
import { ResumoConta } from '../components/ResumoConta'
import { SelosConquistas } from '../components/SelosConquistas'
import { AvisosPanel } from '../components/AvisosPanel'
import { AvisoMensalidade } from '../components/AvisoMensalidade'
import { DestaqueAniversario } from '../components/AvisoAniversario'
import { ProximosJogos } from '../components/ProximosJogos'
import { salvarDestaques } from '../lib/publicCard'
import { iniciarTelaCheia, useEhCelular } from '../lib/telaCheia'
import { useParalaxe } from '../lib/paralaxe'
import { useTeam } from '../lib/useTeam'
import { useConquistas } from '../contexts/ConquistasContext'

// com o mouse, a carteirinha inclina na direção do ponteiro (o CSS lê --rx e --ry)
function inclinar(e: React.PointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 10}deg`)
  e.currentTarget.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 12}deg`)
}
function endireitar(e: React.PointerEvent<HTMLElement>) {
  e.currentTarget.style.removeProperty('--rx')
  e.currentTarget.style.removeProperty('--ry')
}

/**
 * Tela inicial: a carteirinha de um lado e, ao lado dela (no computador), um resumo da conta, as
 * conquistas e os avisos. No celular tudo fica numa coluna só, com a carteirinha primeiro.
 */
export function Card() {
  const { currentUser, player } = useAuth()
  const time = useTeam(player?.timeAprovado ? player.timeId : null)
  const { conquistas, carregando } = useConquistas()
  const celular = useEhCelular()
  const [telaCheia, setTelaCheia] = useState(false)
  const paralaxe = useParalaxe(celular && !telaCheia)
  const desfazer = useRef<(() => void) | null>(null)

  // Celular: tocar na carteirinha abre em tela cheia, deitada, com a tela ligada (para o parceiro ler o QR code)
  const fechar = useCallback(() => {
    desfazer.current?.()
    desfazer.current = null
    setTelaCheia(false)
  }, [])
  function abrir() {
    if (telaCheia) return
    desfazer.current = iniciarTelaCheia(fechar) // dentro do toque, como o navegador exige
    setTelaCheia(true)
  }
  useEffect(() => () => desfazer.current?.(), [])

  if (!currentUser || !player) return null

  const verifyUrl = `${window.location.origin}/verificar/${player.uid}`
  // só vale como destaque a conquista que o jogador ainda tem (se o admin remover uma, ela sai da carteirinha)
  const destaques = (player.destaques ?? []).filter((id) => carregando || conquistas.some((c) => c.id === id && c.resgatada))

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <DestaqueAniversario />
      <AvisoMensalidade player={player} />
      <ProximosJogos uid={player.uid} />

      <div className="grid items-start gap-6 lg:grid-cols-[26rem_minmax(0,1fr)]">
        <div className="min-w-0">
          <div
            ref={paralaxe.ref}
            className={`cartao-vivo ${celular ? 'cursor-pointer' : ''}`}
            {...(celular
              ? {
                  role: 'button',
                  tabIndex: 0,
                  'aria-label': 'Abrir a carteirinha em tela cheia',
                  onClick: abrir,
                  onKeyDown: (e: React.KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && abrir(),
                }
              : { onPointerMove: inclinar, onPointerLeave: endireitar })}
          >
            <CarteirinhaImpressao
              player={player}
              verifyUrl={verifyUrl}
              timeNome={time?.nome ?? player.timeNome}
              timeLogoUrl={time?.logoUrl ?? null}
              destaques={destaques}
            />
          </div>
          {celular && <p className="no-print mt-2 text-center text-xs text-accent-hi">Toque na carteirinha para abrir em tela cheia e mostrar o QR code.</p>}
          {paralaxe.ativar && (
            <button type="button" onClick={paralaxe.ativar} className="btn-ghost no-print mx-auto mt-2 block">
              Ativar efeito 3D
            </button>
          )}
          {paralaxe.recusado && (
            <p className="no-print mt-2 text-center text-xs text-mute">O iPhone não liberou o sensor de movimento. Feche o app e abra de novo para tentar outra vez.</p>
          )}

          <div className="no-print mt-4 flex flex-wrap items-center justify-center gap-2">
            <button onClick={() => window.print()} className="btn-primary">
              Imprimir carteirinha
            </button>
            <Link to="/validar" className="btn-ghost">
              Validador de parceiros
            </Link>
          </div>
          <p className="no-print mt-2 text-center text-[11px] text-mute/70">Quem lê o QR vê a situação atual da mensalidade.</p>
        </div>

        <div className="no-print min-w-0 space-y-4">
          <ResumoConta player={player} />
          <SelosConquistas
            uid={player.uid}
            className=""
            escolhidas={destaques}
            onAlternar={(id) => salvarDestaques(player.uid, destaques.includes(id) ? destaques.filter((x) => x !== id) : [...destaques, id])}
          />
          <AvisosPanel />
        </div>
      </div>

      {telaCheia && (
        <CarteirinhaTelaCheia
          aoFechar={fechar}
          player={player}
          verifyUrl={verifyUrl}
          timeNome={time?.nome ?? player.timeNome}
          timeLogoUrl={time?.logoUrl ?? null}
          destaques={destaques}
        />
      )}
    </div>
  )
}

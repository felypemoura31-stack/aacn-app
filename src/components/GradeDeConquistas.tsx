import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { IconeConquista } from './IconeConquista'
import { CONQUISTAS, formatarRaridade, type DefConquista } from '../lib/conquistas'
import { formatarCreditos } from '../lib/credits'
import { insigniaAnimada } from '../lib/insignia'
import { useRaridade } from '../lib/useRaridade'

// o texto dos SVGs: dentro de um <img> o CSS não alcança o desenho para animar
const DESENHOS = import.meta.glob<string>('../assets/conquistas/*.svg', { query: '?raw', import: 'default', eager: true })

function PopupConquista({ conquista: c, porcentagem, fechar }: { conquista: DefConquista; porcentagem: string | null; fechar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  const svg = DESENHOS[`../assets/conquistas/${c.id}.svg`] ?? ''
  const cor = svg.match(/stroke="(#[0-9a-f]+)"/i)?.[1]

  // `fixed` também tira o pop-up da animação de entrada dos blocos da página
  return (
    <dialog
      ref={ref}
      onClose={fechar}
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      aria-labelledby="popup-conquista"
      className="popup-conquista panel fixed m-auto w-[min(20rem,calc(100%-2rem))] text-ink backdrop:bg-black/80"
    >
      <div className="px-6 pb-6 pt-8 text-center">
        <div className="insignia" style={{ '--cor': cor } as CSSProperties} aria-hidden="true" dangerouslySetInnerHTML={{ __html: insigniaAnimada(svg) }} />
        <h3 id="popup-conquista" className="mt-6 text-lg font-bold text-ink">
          {c.titulo}
        </h3>
        <p className="mt-1 text-sm text-mute">{c.desc}</p>
        <p className="mt-1 text-xs text-mute">{c.bonus > 0 ? `Vale +${formatarCreditos(c.bonus)} créditos` : 'Não dá créditos'}</p>
        {porcentagem && (
          <p className="mt-5 text-xs text-mute">
            <span className="block text-3xl font-bold text-gold">{porcentagem}</span>
            dos associados têm esta conquista
          </p>
        )}
        <form method="dialog" className="mt-6">
          <button className="btn-ghost w-full">Fechar</button>
        </form>
      </div>
    </dialog>
  )
}

/** Todas as conquistas com a parte dos associados que tem cada uma (só a porcentagem). Tocar abre o pop-up. */
export function GradeDeConquistas() {
  const raridade = useRaridade()
  const [aberta, setAberta] = useState<DefConquista | null>(null)
  const porcentagem = (c: DefConquista) => (raridade ? formatarRaridade(raridade.donos[c.id] ?? 0, raridade.total) : null)

  return (
    <>
      <section className="mt-8" aria-labelledby="ranking-conquistas">
        <h2 id="ranking-conquistas" className="text-sm font-bold text-ink">
          Conquistas
        </h2>
        <p className="mb-3 mt-1 text-xs text-mute">A porcentagem é a parte dos associados que tem cada conquista. Toque numa para ver os detalhes.</p>
        <ul className="escalonado grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {CONQUISTAS.map((c) => (
            <li key={c.id}>
              <button type="button" aria-haspopup="dialog" onClick={() => setAberta(c)} className="panel flex h-full w-full items-center gap-3 p-3 text-left hover:bg-surface2">
                <IconeConquista id={c.id} tamanho={40} className="shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">{c.titulo}</span>
                  <span className="block text-xs text-mute">{c.bonus > 0 ? `+${formatarCreditos(c.bonus)} créditos` : 'sem créditos'}</span>
                </span>
                <span className="shrink-0 text-sm font-bold text-gold">{porcentagem(c) ?? '…'}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {aberta && <PopupConquista conquista={aberta} porcentagem={porcentagem(aberta)} fechar={() => setAberta(null)} />}
    </>
  )
}

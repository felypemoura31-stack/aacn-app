import { useEffect, useRef, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import QRCode from 'react-qr-code'
import { db } from '../firebase'
import { reais } from '../lib/credits'
import { gerarPixCopiaECola, txidDoJogo } from '../lib/pix'
import type { Game, PixConfig } from '../types'

interface Props {
  game: Pick<Game, 'id' | 'nome' | 'valor'>
  /** Quem vai pagar. */
  nome: string
  uid: string
}

/** QR Code Pix com o valor do jogo. O app não confirma o pagamento sozinho: a organização confirma no check-in. */
function QrPixDoJogo({ game, uid }: Props) {
  const [cfg, setCfg] = useState<PixConfig | null | undefined>(undefined)
  const [copiado, setCopiado] = useState(false)

  useEffect(
    () =>
      onSnapshot(
        doc(db, 'config', 'pix'),
        (s) => setCfg(s.exists() ? (s.data() as PixConfig) : null),
        () => setCfg(null),
      ),
    [],
  )

  if (cfg === undefined) return <p className="text-center text-xs text-mute">Gerando o QR code...</p>
  if (!cfg?.chave) return <p className="text-center text-sm text-mute">O Pix ainda não está disponível. Pague {reais(game.valor)} em dinheiro.</p>

  const payload = gerarPixCopiaECola({ ...cfg, valor: game.valor }, txidDoJogo(game.id, uid))

  async function copiar() {
    await navigator.clipboard.writeText(payload)
    setCopiado(true)
    setTimeout(() => setCopiado(false), 2000)
  }

  return (
    <div className="space-y-3">
      <div className="mx-auto w-fit rounded-sm bg-[#ffffff] p-2">
        <QRCode value={payload} size={184} />
      </div>
      <p className="text-center text-sm text-ink">
        Pix de <b>{reais(game.valor)}</b>
      </p>
      <button type="button" onClick={copiar} className="btn-primary w-full">
        {copiado ? 'Copiado!' : 'Copiar Pix copia e cola'}
      </button>
    </div>
  )
}

/** Botão que abre o QR do jogo num pop-up (a organização mostra na tela, no check-in). */
export function BotaoPixDoJogo({ rotulo = 'QR Pix', className, ...qr }: Props & { rotulo?: string; className?: string }) {
  const [aberto, setAberto] = useState(false)
  if (!(qr.game.valor > 0)) return null
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setAberto(true)} className={className ?? 'text-xs font-semibold text-accent-hi hover:underline'}>
        {rotulo}
      </button>
      {aberto && <Janela {...qr} fechar={() => setAberto(false)} />}
    </>
  )
}

function Janela({ fechar, ...qr }: Props & { fechar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  return (
    <dialog
      ref={ref}
      onClose={fechar}
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      aria-label={`Pix do jogo para ${qr.nome}`}
      className="popup panel fixed m-auto w-[min(20rem,calc(100%-2rem))] text-ink backdrop:bg-black/80"
    >
      <div className="space-y-3 p-5 text-left">
        <div className="text-center">
          <p className="font-semibold text-ink">{qr.nome}</p>
          <p className="text-xs text-mute">{qr.game.nome}</p>
        </div>
        <QrPixDoJogo {...qr} />
        <form method="dialog">
          <button className="btn-ghost w-full">Fechar</button>
        </form>
      </div>
    </dialog>
  )
}

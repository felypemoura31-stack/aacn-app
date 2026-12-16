import { doc, getDoc, increment, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore'
import { db } from '../firebase'
import { auditar } from './auditoria'
import { lancar, lerCarteira } from './credits'
import { temCargo } from './roles'
import { MESES_PARA_UM_ANO } from './sequencia'
import { paraMillis } from './status'
import type { ConquistaResgatada, Estatisticas, Player } from '../types'

export interface ContextoConquistas {
  jogos: number
  noturnos: number
  mensalidades: number
  /** Mensalidades pagas em sequência, sem deixar vencer (sequencias/{uid}). */
  sequencia: number
  timeAprovado: boolean
  /** Tem o cargo de parceiro (lojista). */
  parceiro: boolean
}

export type GrupoConquista = 'jogos' | 'noturnas' | 'associacao'

export interface DefConquista {
  id: string
  titulo: string
  desc: string
  bonus: number // créditos
  grupo: GrupoConquista
  icone: string
  /** Exclusiva: só aparece para quem a conquistou ou pode conquistar (hoje, quem tem o cargo de parceiro). */
  exclusiva?: boolean
  /** Contador que alimenta a conquista (para mostrar o progresso). */
  campo?: 'jogos' | 'noturnos' | 'mensalidades' | 'sequencia'
  meta?: number
  ok: (c: ContextoConquistas) => boolean
}

const porJogos = (id: string, titulo: string, meta: number, bonus: number, desc: string): DefConquista => ({
  id, titulo, desc, bonus, grupo: 'jogos', icone: '★', campo: 'jogos', meta, ok: (c) => c.jogos >= meta,
})
const porNoites = (id: string, titulo: string, meta: number, bonus: number, desc: string): DefConquista => ({
  id, titulo, desc, bonus, grupo: 'noturnas', icone: '☾', campo: 'noturnos', meta, ok: (c) => c.noturnos >= meta,
})

/**
 * Os valores dos bônus (e as metas) também estão nas regras do banco (firestore.rules):
 * se mudar aqui, mude lá também.
 */
export const CONQUISTAS: DefConquista[] = [
  porJogos('primeiro', 'Primeiro jogo', 1, 5, 'Jogou o primeiro jogo'),
  porJogos('campo', 'Em campo', 5, 10, '5 jogos jogados'),
  porJogos('veterano', 'Veterano', 10, 15, '10 jogos jogados'),
  porJogos('lenda', 'Lenda', 25, 20, '25 jogos jogados'),
  porNoites('noturno1', 'Primeiro noturno', 1, 5, 'Jogou um jogo noturno (a partir das 18h)'),
  porNoites('penumbra', 'Na penumbra', 5, 5, '5 jogos noturnos'),
  porNoites('escuridao', 'Na escuridão', 10, 10, '10 jogos noturnos'),
  porNoites('sombras', 'Senhor das sombras', 25, 20, '25 jogos noturnos'),
  {
    id: 'emdia',
    titulo: 'Em dia',
    desc: '3 ou mais mensalidades pagas',
    bonus: 30,
    grupo: 'associacao',
    icone: '★',
    campo: 'mensalidades',
    meta: 3,
    ok: (c) => c.mensalidades >= 3,
  },
  {
    id: 'ano',
    titulo: '1 ano de AACN',
    desc: '12 mensalidades pagas em sequência, sem atraso',
    bonus: 100,
    grupo: 'associacao',
    icone: '★',
    campo: 'sequencia',
    meta: MESES_PARA_UM_ANO,
    ok: (c) => c.sequencia >= MESES_PARA_UM_ANO,
  },
  {
    id: 'parceiro',
    titulo: 'Lojista parceiro',
    desc: 'Cargo de parceiro da AACN (exclusiva)',
    bonus: 10,
    grupo: 'associacao',
    icone: '★',
    exclusiva: true,
    ok: (c) => c.parceiro,
  },
  {
    id: 'time',
    titulo: 'Parte de um time',
    desc: 'Membro aprovado de um time',
    bonus: 5,
    grupo: 'associacao',
    icone: '★',
    ok: (c) => c.timeAprovado,
  },
  // concedidas só pela diretoria (não há meta que o app confira); aparecem apenas para quem as tem
  { id: 'maoamiga', titulo: 'Mão amiga', desc: 'Ajudou na campanha da Vakinha', bonus: 30, grupo: 'associacao', icone: '★', exclusiva: true, ok: () => false },
  { id: 'cascavel11', titulo: 'Mercenários Cascavel 11', desc: 'Fez história na Cascavel 11', bonus: 0, grupo: 'associacao', icone: '★', exclusiva: true, ok: () => false },
]

/** "12,5%": parte dos associados que tem a conquista. Menos de 0,1% (mas alguém tem) aparece como "<0,1%". */
export function formatarRaridade(donos: number, total: number) {
  if (total <= 0) return '—'
  const pct = Math.min(100, (donos / total) * 100)
  if (pct > 0 && pct < 0.1) return '<0,1%'
  return `${pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
}

/**
 * Conquistas a avisar na tela: as que o jogador tem, ainda não viu neste aparelho e ganhou há pouco (sem o limite de dias,
 * um aparelho novo mostraria todas as antigas de uma vez).
 */
export const DIAS_PARA_AVISAR = 30
export function conquistasNovas(docs: ConquistaResgatada[], vistas: ReadonlySet<string>, agora = Date.now()) {
  return docs.filter((d) => {
    if (vistas.has(d.conquista)) return false
    const ms = paraMillis(d.criadoEm) // recém-gravada, ainda sem a hora do servidor: é nova
    return ms == null || agora - ms < DIAS_PARA_AVISAR * 86_400_000
  })
}

export const GRUPOS: { id: GrupoConquista; titulo: string }[] = [
  { id: 'jogos', titulo: 'Jogos' },
  { id: 'noturnas', titulo: 'Jogos noturnos' },
  { id: 'associacao', titulo: 'Associação' },
]

export function contextoDoJogador(
  player: Pick<Player, 'timeAprovado' | 'role' | 'cargos'>,
  stats: Estatisticas | null,
  sequencia: number,
): ContextoConquistas {
  return {
    jogos: stats?.jogos ?? 0,
    noturnos: stats?.noturnos ?? 0,
    mensalidades: stats?.mensalidades ?? 0,
    sequencia,
    timeAprovado: !!player.timeAprovado,
    parceiro: temCargo(player, 'parceiro'),
  }
}

/**
 * O jogador resgata o bônus de uma conquista. As regras do banco conferem se ele realmente a
 * atingiu (contadores, cadastro) e amarram, no mesmo lote: o documento da conquista (um por
 * jogador, não se repete), a soma exata do bônus na carteira e o lançamento no extrato.
 */
export async function reivindicarConquista(player: Pick<Player, 'uid' | 'nomeCompleto'>, c: DefConquista) {
  let carteira = await lerCarteira(player.uid)
  if (!carteira.existe) {
    await setDoc(doc(db, 'wallets', player.uid), { creditos: 0, ultimoJogoId: null, atualizadoEm: serverTimestamp() })
    carteira = await lerCarteira(player.uid)
  }
  const saldoApos = Math.round((carteira.saldo + c.bonus) * 100) / 100

  const batch = writeBatch(db)
  batch.update(doc(db, 'wallets', player.uid), {
    creditos: increment(c.bonus),
    ultimaConquistaId: c.id,
    atualizadoEm: serverTimestamp(),
  })
  batch.set(doc(db, 'conquistas', `${player.uid}_${c.id}`), {
    uid: player.uid,
    conquista: c.id,
    creditos: c.bonus,
    criadoEm: serverTimestamp(),
  })
  batch.set(doc(db, 'ledger', `bonus_${player.uid}_${c.id}`), {
    uid: player.uid,
    tipo: 'bonus',
    creditos: c.bonus,
    saldoApos,
    descricao: `Conquista: ${c.titulo}`,
    refId: c.id,
    porUid: player.uid,
    porNome: player.nomeCompleto,
    criadoEm: serverTimestamp(),
  })
  await batch.commit()
}

/**
 * Admin concede uma conquista a um jogador (sem conferir a meta). `creditar` soma o bônus na carteira e
 * lança no extrato, no mesmo lote.
 */
export async function concederConquista(
  alvo: { uid: string; nome: string },
  c: DefConquista,
  creditar: boolean,
  admin: { uid: string; nome: string },
) {
  const ref = doc(db, 'conquistas', `${alvo.uid}_${c.id}`)
  if ((await getDoc(ref)).exists()) throw new Error('Esta conquista já foi concedida.')

  const paga = creditar && c.bonus > 0
  const batch = writeBatch(db)
  batch.set(ref, {
    uid: alvo.uid,
    conquista: c.id,
    creditos: paga ? c.bonus : 0,
    criadoEm: serverTimestamp(),
    concedidaPor: admin.uid,
    concedidaPorNome: admin.nome,
  })
  if (paga) {
    const carteira = await lerCarteira(alvo.uid)
    lancar(batch, {
      uid: alvo.uid,
      saldoAntes: carteira.saldo,
      delta: c.bonus,
      tipo: 'bonus',
      descricao: `Conquista concedida pela diretoria: ${c.titulo}`,
      refId: c.id,
      autor: { uid: admin.uid, nome: admin.nome },
      existe: carteira.existe,
    })
  }
  auditar(batch, {
    acao: 'conquista_concedida',
    resumo: `Concedeu a conquista "${c.titulo}" a ${alvo.nome}${paga ? ` (+${c.bonus} créditos)` : ' (sem créditos)'}`,
    autor: { uid: admin.uid, nome: admin.nome },
    alvo: { uid: alvo.uid, nome: alvo.nome },
  })
  await batch.commit()
}

/** Se a conquista estava entre as 3 da carteirinha, sai de lá (cadastro e cartão público). */
export async function tirarDosDestaques(uid: string, conquistaId: string) {
  try {
    const jogador = await getDoc(doc(db, 'players', uid))
    const atuais = ((jogador.data() as { destaques?: string[] } | undefined)?.destaques ?? []) as string[]
    if (!atuais.includes(conquistaId)) return
    const novos = atuais.filter((x) => x !== conquistaId)
    await updateDoc(doc(db, 'players', uid), { destaques: novos, atualizadoEm: serverTimestamp() })
    await updateDoc(doc(db, 'publicCards', uid), { destaques: novos, atualizadoEm: serverTimestamp() })
  } catch (e) {
    // a tela da carteirinha também ignora insígnias de conquistas que o jogador não tem mais
    console.warn('Não consegui tirar a conquista da carteirinha', e)
  }
}

/**
 * Admin remove uma conquista: ela volta a ser uma conquista "a conquistar", como se nunca tivesse sido ganha.
 * `retirarCreditos` desconta do saldo o bônus que ela tinha pago. Se o jogador ainda cumpre a meta, o app
 * dele a concede de novo sozinho na próxima vez que abrir.
 */
export async function removerConquista(
  alvo: { uid: string; nome: string },
  c: DefConquista,
  retirarCreditos: boolean,
  admin: { uid: string; nome: string },
) {
  const ref = doc(db, 'conquistas', `${alvo.uid}_${c.id}`)
  const atual = await getDoc(ref)
  if (!atual.exists()) throw new Error('Esta conquista não está concedida.')
  const pago = Number((atual.data() as { creditos?: number }).creditos ?? 0)

  const batch = writeBatch(db)
  batch.delete(ref)
  if (retirarCreditos && pago > 0) {
    const carteira = await lerCarteira(alvo.uid)
    if (carteira.saldo < pago) {
      throw new Error(`O saldo (${carteira.saldo}) é menor que o bônus (${pago}). Remova sem retirar os créditos ou ajuste o saldo em Créditos.`)
    }
    lancar(batch, {
      uid: alvo.uid,
      saldoAntes: carteira.saldo,
      delta: -pago,
      tipo: 'ajuste',
      descricao: `Conquista removida pela diretoria: ${c.titulo}`,
      refId: c.id,
      autor: { uid: admin.uid, nome: admin.nome },
      existe: carteira.existe,
    })
  }
  auditar(batch, {
    acao: 'conquista_removida',
    resumo: `Removeu a conquista "${c.titulo}" de ${alvo.nome}${retirarCreditos && pago > 0 ? ` (retirou ${pago} créditos)` : ''}`,
    autor: { uid: admin.uid, nome: admin.nome },
    alvo: { uid: alvo.uid, nome: alvo.nome },
  })
  await batch.commit()
  await tirarDosDestaques(alvo.uid, c.id)
}

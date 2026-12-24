import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore'
import { db } from '../firebase'
import { auditar } from './auditoria'
import { VERSAO_TERMOS } from './termos'
import type {
  Game,
  LedgerEntry,
  LedgerTipo,
  Participation,
  Player,
  Wallet,
} from '../types'

export const CREDITOS_POR_REAL = 2

/** Jogo noturno: começa às 18:00 ou depois (o horário é "HH:MM"; sem horário, não é noturno). */
export const HORA_NOTURNO = '18:00'

export function ehNoturno(game: Pick<Game, 'horario'>) {
  return typeof game.horario === 'string' && game.horario >= HORA_NOTURNO
}

export interface Autor {
  uid: string
  nome: string
}

const arredondar = (n: number) => Math.round(n * 100) / 100

export function creditosDoPagamento(valorReais: number) {
  return arredondar(valorReais * CREDITOS_POR_REAL)
}

export function formatarCreditos(n: number) {
  return arredondar(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 })
}

export function reais(v: number) {
  return `R$ ${v.toFixed(2).replace('.', ',')}`
}

export function participationId(gameId: string, uid: string) {
  return `${gameId}_${uid}`
}

export function novoId() {
  return crypto.randomUUID().replace(/-/g, '')
}

export async function lerCarteira(uid: string) {
  const snap = await getDoc(doc(db, 'wallets', uid))
  return {
    existe: snap.exists(),
    saldo: snap.exists() ? (snap.data() as Wallet).creditos : 0,
    ultimoJogoId: snap.exists() ? (snap.data() as Wallet).ultimoJogoId : null,
  }
}

/**
 * Contadores que alimentam as conquistas (jogos jogados, jogos noturnos, mensalidades pagas).
 * Vão no mesmo lote do fato que contam (check-in, pagamento), para nunca ficarem fora de sincronia.
 */
export function contar(
  batch: WriteBatch,
  uid: string,
  d: { jogos?: number; noturnos?: number; mensalidades?: number; ultimoJogoId?: string },
) {
  const dados: Record<string, unknown> = { atualizadoEm: serverTimestamp() }
  if (d.jogos !== undefined) dados.jogos = increment(d.jogos)
  if (d.noturnos !== undefined) dados.noturnos = increment(d.noturnos)
  if (d.mensalidades !== undefined) dados.mensalidades = increment(d.mensalidades)
  if (d.ultimoJogoId !== undefined) dados.ultimoJogoId = d.ultimoJogoId
  batch.set(doc(db, 'stats', uid), dados, { merge: true })
}

/**
 * Tira jogos do contador (presença removida, jogo excluído). Lê o valor atual e grava o novo sem
 * deixar ficar negativo (as regras do banco não aceitam contador negativo).
 */
export async function descontar(batch: WriteBatch, uid: string, d: { jogos: number; noturnos: number }) {
  const atual = await getDoc(doc(db, 'stats', uid))
  const s = atual.exists() ? (atual.data() as { jogos?: number; noturnos?: number }) : {}
  batch.set(
    doc(db, 'stats', uid),
    {
      jogos: Math.max(0, (s.jogos ?? 0) - d.jogos),
      noturnos: Math.max(0, (s.noturnos ?? 0) - d.noturnos),
      atualizadoEm: serverTimestamp(),
    },
    { merge: true },
  )
}

/** Tira uma mensalidade do contador (baixa estornada), sem deixar ficar negativo. Sem contador, não há o que tirar. */
export async function descontarMensalidade(batch: WriteBatch, uid: string) {
  const atual = await getDoc(doc(db, 'stats', uid))
  if (!atual.exists()) return
  const m = (atual.data() as { mensalidades?: number }).mensalidades ?? 0
  batch.set(doc(db, 'stats', uid), { mensalidades: Math.max(0, m - 1), atualizadoEm: serverTimestamp() }, { merge: true })
}

/** Grava a mudança de saldo e o lançamento no extrato, sempre juntos no mesmo lote. */
export function lancar(
  batch: WriteBatch,
  p: {
    uid: string
    saldoAntes: number
    delta: number
    tipo: LedgerTipo
    descricao: string
    refId: string | null
    autor: Autor
    ledgerId?: string
    ultimoJogoId?: string | null
    existe?: boolean
  },
) {
  const saldoApos = arredondar(p.saldoAntes + p.delta)
  if (saldoApos < 0) throw new Error('O saldo não pode ficar negativo')

  // increment: o servidor soma sobre o saldo de agora, então um lançamento simultâneo (ex.: o bônus de uma conquista) não se perde.
  // O saldoApos do extrato sai da leitura; se ela já estava velha, as regras do banco recusam o lançamento do organizador e do jogador.
  const carteira: Record<string, unknown> = {
    creditos: increment(arredondar(p.delta)),
    atualizadoEm: serverTimestamp(),
  }
  if (p.ultimoJogoId !== undefined) carteira.ultimoJogoId = p.ultimoJogoId
  if (p.existe === false) {
    batch.set(doc(db, 'wallets', p.uid), { ultimoJogoId: null, ...carteira })
  } else {
    batch.update(doc(db, 'wallets', p.uid), carteira)
  }

  batch.set(doc(db, 'ledger', p.ledgerId ?? novoId()), {
    uid: p.uid,
    tipo: p.tipo,
    creditos: arredondar(p.delta),
    saldoApos,
    descricao: p.descricao,
    refId: p.refId,
    porUid: p.autor.uid,
    porNome: p.autor.nome,
    criadoEm: serverTimestamp(),
  })
}

/**
 * O jogador se inscreve no site. NÃO debita nada: o débito acontece no dia, no check-in por QR.
 * Se o jogo está lotado, entra na lista de espera. O contador de vagas do jogo é atualizado no
 * mesmo lote (as regras do banco exigem isso, para ninguém passar do limite).
 */
export async function inscreverNoJogo(player: Player, game: Game): Promise<'ativa' | 'espera'> {
  const lotado = game.vagas != null && (game.inscritos ?? 0) >= game.vagas
  const status = lotado ? 'espera' : 'ativa'
  const batch = writeBatch(db)
  batch.set(doc(db, 'participations', participationId(game.id, player.uid)), {
    gameId: game.id,
    gameNome: game.nome,
    uid: player.uid,
    jogadorNome: player.nomeCompleto,
    pagoCom: 'pendente',
    creditosDebitados: 0,
    status,
    criadoEm: serverTimestamp(),
  })
  batch.update(doc(db, 'games', game.id), lotado ? { espera: increment(1) } : { inscritos: increment(1) })
  await batch.commit()
  return status
}

/** O jogador desiste da inscrição (ou da espera) enquanto ainda não houve check-in. */
export async function cancelarMinhaInscricao(p: Participation) {
  const batch = writeBatch(db)
  batch.delete(doc(db, 'participations', p.id))
  batch.update(doc(db, 'games', p.gameId), p.status === 'espera' ? { espera: increment(-1) } : { inscritos: increment(-1) })
  await batch.commit()
}

/** Staff chama alguém da lista de espera: passa a inscrito e os contadores acompanham. */
export async function promoverDaEspera(p: Participation) {
  const batch = writeBatch(db)
  batch.update(doc(db, 'participations', p.id), { status: 'ativa' })
  batch.update(doc(db, 'games', p.gameId), { espera: increment(-1), inscritos: increment(1) })
  await batch.commit()
}

/**
 * Check-in no dia do jogo (admin, tesoureiro ou organizador): marca a presença e
 * cobra. Com créditos, o débito, o extrato e a presença vão no mesmo lote; em
 * dinheiro, só registra a presença e quem recebeu.
 */
export async function fazerCheckIn(
  game: Game,
  p: Participation,
  modo: 'creditos' | 'dinheiro',
  autor: Autor,
) {
  const batch = writeBatch(db)
  let debitado = 0
  if (modo === 'creditos') {
    const c = await lerCarteira(p.uid)
    if (c.saldo < game.custoCreditos) throw new Error('Saldo de créditos insuficiente')
    debitado = game.custoCreditos
    lancar(batch, {
      uid: p.uid,
      saldoAntes: c.saldo,
      delta: -debitado,
      tipo: 'jogo',
      descricao: `Check-in: ${game.nome}`,
      refId: game.id,
      autor,
      ledgerId: `checkin_${game.id}_${p.uid}`,
      ultimoJogoId: game.id,
      existe: c.existe,
    })
  }
  batch.update(doc(db, 'participations', p.id), {
    status: 'presente',
    pagoCom: modo,
    creditosDebitados: debitado,
    presenteEm: serverTimestamp(),
    checkInPor: autor.uid,
    checkInPorNome: autor.nome,
    ...(modo === 'dinheiro' ? { valorPago: game.valor } : {}),
  })
  // o convidado não tem cadastro: não conta jogos nem conquistas
  if (!p.convidado) contar(batch, p.uid, { jogos: 1, noturnos: ehNoturno(game) ? 1 : 0, ultimoJogoId: game.id })
  await batch.commit()
}

/** Admin/tesoureiro inscreve alguém na hora (sem inscrição prévia) já com check-in feito. */
export async function adminAdicionarParticipante(
  game: Game,
  jogador: Pick<Player, 'uid' | 'nomeCompleto'>,
  pagoCom: 'creditos' | 'dinheiro',
  admin: Autor,
) {
  const batch = writeBatch(db)
  const pid = participationId(game.id, jogador.uid)
  const atual = await getDoc(doc(db, 'participations', pid))
  const statusAtual = atual.exists() ? (atual.data() as Participation).status : null
  if (statusAtual === 'espera') batch.update(doc(db, 'games', game.id), { espera: increment(-1), inscritos: increment(1) })
  else if (statusAtual !== 'ativa' && statusAtual !== 'presente') batch.update(doc(db, 'games', game.id), { inscritos: increment(1) })
  let debitado = 0
  if (pagoCom === 'creditos') {
    const c = await lerCarteira(jogador.uid)
    if (c.saldo < game.custoCreditos) throw new Error('Saldo de créditos insuficiente')
    debitado = game.custoCreditos
    lancar(batch, {
      uid: jogador.uid,
      saldoAntes: c.saldo,
      delta: -debitado,
      tipo: 'jogo',
      descricao: `Inscrição e check-in (feitos pela diretoria): ${game.nome}`,
      refId: game.id,
      autor: admin,
      existe: c.existe,
    })
  }
  batch.set(doc(db, 'participations', participationId(game.id, jogador.uid)), {
    gameId: game.id,
    gameNome: game.nome,
    uid: jogador.uid,
    jogadorNome: jogador.nomeCompleto,
    pagoCom,
    creditosDebitados: debitado,
    status: 'presente',
    presenteEm: serverTimestamp(),
    checkInPor: admin.uid,
    checkInPorNome: admin.nome,
    criadoEm: serverTimestamp(),
    ...(pagoCom === 'dinheiro' ? { valorPago: game.valor } : {}),
  })
  // quem já estava presente (reinclusão) não conta de novo
  if (statusAtual !== 'presente') {
    contar(batch, jogador.uid, { jogos: 1, noturnos: ehNoturno(game) ? 1 : 0, ultimoJogoId: game.id })
  }
  await batch.commit()
}

/**
 * Convidado: quem não é associado (ou não tem cadastro) e joga só este jogo. Entra JÁ PRESENTE e paga em DINHEIRO, sempre
 * (não tem carteira nem créditos). Não gera contadores, conquistas nem ranking, mas conta como inscrito do jogo e o valor
 * entra sozinho no caixa ("Jogos pagos em dinheiro"). Vale para admin, tesoureiro e organizador.
 */
export async function inscreverConvidado(game: Game, nome: string, autor: Autor) {
  const limpo = nome.trim().replace(/\s+/g, ' ')
  if (limpo.length < 2) throw new Error('Informe o nome do convidado.')
  const uid = `convidado_${novoId().slice(0, 12)}`
  const batch = writeBatch(db)
  batch.update(doc(db, 'games', game.id), { inscritos: increment(1) })
  batch.set(doc(db, 'participations', participationId(game.id, uid)), {
    gameId: game.id,
    gameNome: game.nome,
    uid,
    jogadorNome: limpo.slice(0, 80),
    pagoCom: 'dinheiro',
    creditosDebitados: 0,
    status: 'presente',
    presenteEm: serverTimestamp(),
    checkInPor: autor.uid,
    checkInPorNome: autor.nome,
    criadoEm: serverTimestamp(),
    convidado: true,
    valorPago: game.valor,
  })
  auditar(batch, { acao: 'convidado', resumo: `Inscreveu o convidado ${limpo} no jogo "${game.nome}" (pagou ${reais(game.valor)} em dinheiro)`, autor })
  await batch.commit()
}

/** Quantos convidados podem se inscrever pelo link em cada jogo (o mesmo número está nas regras do banco). */
export const MAX_CONVIDADOS_LINK = 40

/**
 * Convidado se inscreve sozinho pelo link do jogo, sem conta: só o nome e o aceite do termo. Fica "inscrito" (ou na espera,
 * se lotou), sem pagamento; a organização confirma o dinheiro no check-in.
 */
export async function inscreverPeloLink(game: Game, nome: string) {
  const limpo = nome.trim().replace(/\s+/g, ' ').slice(0, 80)
  if (limpo.length < 2) throw new Error('Informe o seu nome.')
  const uid = `convidado_${novoId().slice(0, 12)}`
  const lotado = game.vagas != null && (game.inscritos ?? 0) >= game.vagas
  const status: 'ativa' | 'espera' = lotado ? 'espera' : 'ativa'
  const batch = writeBatch(db)
  batch.set(doc(db, 'participations', participationId(game.id, uid)), {
    gameId: game.id,
    gameNome: game.nome,
    uid,
    jogadorNome: limpo,
    pagoCom: 'pendente',
    creditosDebitados: 0,
    status,
    criadoEm: serverTimestamp(),
    convidado: true,
    termoVersao: VERSAO_TERMOS,
  })
  batch.update(doc(db, 'games', game.id), {
    ...(lotado ? { espera: increment(1) } : { inscritos: increment(1) }),
    convidadosLink: increment(1),
    ultimoConvidado: uid,
  })
  await batch.commit()
  return { uid, nome: limpo, status }
}

/**
 * Tira um convidado do jogo (apaga a inscrição e devolve a vaga). O organizador desfaz os que ele mesmo lançou e os que
 * se inscreveram pelo link e ainda não pagaram.
 */
export async function removerConvidado(p: Participation, autor: Autor) {
  const batch = writeBatch(db)
  batch.delete(doc(db, 'participations', p.id))
  batch.update(doc(db, 'games', p.gameId), p.status === 'espera' ? { espera: increment(-1) } : { inscritos: increment(-1) })
  auditar(batch, { acao: 'convidado', resumo: `Retirou o convidado ${p.jogadorNome} do jogo "${p.gameNome}"`, autor })
  await batch.commit()
}

/** Admin/tesoureiro cancela a inscrição (fica no histórico como "removida") e estorna o que foi debitado. */
export async function adminRemoverParticipante(p: Participation, admin: Autor) {
  // o convidado não tem carteira nem estatísticas: a inscrição simplesmente some (a vaga volta e o dinheiro sai do caixa)
  if (p.convidado) return removerConvidado(p, admin)
  const batch = writeBatch(db)
  if (p.status === 'presente') {
    // a presença deixa de contar (os bônus já resgatados continuam com o jogador)
    const jogo = await getDoc(doc(db, 'games', p.gameId))
    await descontar(batch, p.uid, { jogos: 1, noturnos: jogo.exists() && ehNoturno(jogo.data() as Game) ? 1 : 0 })
  }
  if (p.creditosDebitados > 0) {
    const c = await lerCarteira(p.uid)
    lancar(batch, {
      uid: p.uid,
      saldoAntes: c.saldo,
      delta: p.creditosDebitados,
      tipo: 'estorno',
      descricao: `Estorno: inscrição cancelada em ${p.gameNome}`,
      refId: p.gameId,
      autor: admin,
      existe: c.existe,
    })
  }
  batch.update(doc(db, 'participations', p.id), {
    status: 'removida',
    removidaEm: serverTimestamp(),
  })
  if (p.status === 'espera') batch.update(doc(db, 'games', p.gameId), { espera: increment(-1) })
  else if (p.status === 'ativa' || p.status === 'presente') batch.update(doc(db, 'games', p.gameId), { inscritos: increment(-1) })
  auditar(batch, {
    acao: 'inscricao_removida',
    resumo: `Removeu ${p.jogadorNome} do jogo ${p.gameNome} (${p.status === 'presente' ? 'tinha presença' : p.status === 'espera' ? 'estava na lista de espera' : 'estava inscrito'}${p.creditosDebitados > 0 ? `; devolveu ${formatarCreditos(p.creditosDebitados)} créditos` : ''})`,
    autor: admin,
    alvo: { uid: p.uid, nome: p.jogadorNome },
  })
  await batch.commit()
}

/**
 * Cancela o jogo (chuva, pouca gente...): ninguém mais se inscreve e os jogadores veem "Jogo cancelado", com o motivo.
 * Não mexe em créditos: quem já fez check-in é removido antes (Inscritos → Remover), que estorna o que foi debitado.
 * "Reabrir" volta o jogo para inscrições abertas, com as inscrições como estavam.
 */
export async function cancelarJogo(game: Game, motivo: string, autor: Autor) {
  const limpo = motivo.trim().replace(/s+/g, ' ').slice(0, 200)
  const batch = writeBatch(db)
  batch.update(doc(db, 'games', game.id), { status: 'cancelado', motivoCancelamento: limpo || null })
  auditar(batch, {
    acao: 'jogo_cancelado',
    resumo: `Cancelou o jogo "${game.nome}" de ${game.data.split('-').reverse().join('/')}${limpo ? ` (motivo: ${limpo})` : ''}`.slice(0, 400),
    autor,
  })
  await batch.commit()
}

/** Ajuste manual do admin (positivo ou negativo), sempre com motivo registrado no extrato. */
export async function adminAjustarSaldo(
  jogador: Pick<Player, 'uid' | 'nomeCompleto'>,
  delta: number,
  motivo: string,
  admin: Autor,
) {
  if (!delta) throw new Error('Informe um valor diferente de zero')
  if (!motivo.trim()) throw new Error('Informe o motivo do ajuste')
  const c = await lerCarteira(jogador.uid)
  const batch = writeBatch(db)
  lancar(batch, {
    uid: jogador.uid,
    saldoAntes: c.saldo,
    delta,
    tipo: 'ajuste',
    descricao: motivo.trim(),
    refId: null,
    autor: admin,
    existe: c.existe,
  })
  auditar(batch, {
    acao: 'credito_ajuste',
    resumo: `Ajustou os créditos de ${jogador.nomeCompleto}: ${delta > 0 ? '+' : '−'}${formatarCreditos(Math.abs(delta))} (${motivo.trim()})`,
    autor: admin,
    alvo: { uid: jogador.uid, nome: jogador.nomeCompleto },
  })
  await batch.commit()
}

/**
 * Desfaz um ajuste manual com um lançamento contrário: o extrato nunca é apagado nem editado, então o ajuste
 * errado e o que o desfez ficam os dois registrados. Só ajustes manuais (sem origem) e só uma vez cada: o
 * lançamento contrário tem id próprio ("desfazer_<id>"), então um segundo clique é recusado pelo banco.
 */
export async function desfazerAjuste(e: LedgerEntry, admin: Autor) {
  if (e.tipo !== 'ajuste' || e.refId != null) throw new Error('Só dá para desfazer ajustes manuais.')
  const id = 'desfazer_' + e.id
  if ((await getDoc(doc(db, 'ledger', id))).exists()) throw new Error('Este ajuste já foi desfeito.')
  const c = await lerCarteira(e.uid)
  const nome = ((await getDoc(doc(db, 'publicCards', e.uid))).data() as { nomeCompleto?: string } | undefined)?.nomeCompleto ?? 'jogador'
  const batch = writeBatch(db)
  lancar(batch, {
    uid: e.uid,
    saldoAntes: c.saldo,
    delta: -e.creditos,
    tipo: 'ajuste',
    descricao: `Ajuste desfeito: ${e.descricao}`,
    refId: e.id,
    autor: admin,
    ledgerId: id,
    existe: c.existe,
  })
  auditar(batch, {
    acao: 'credito_ajuste_desfeito',
    resumo: `Desfez o ajuste "${e.descricao}" (${e.creditos >= 0 ? '+' : '−'}${formatarCreditos(Math.abs(e.creditos))} créditos) de ${nome}`,
    autor: admin,
    alvo: { uid: e.uid, nome },
  })
  await batch.commit()
}

/**
 * Admin/tesoureiro exclui um jogo de vez. Cada inscrição vai embora no seu próprio lote: quem já
 * jogou e pagou com créditos recebe o estorno no extrato, e a presença sai dos contadores
 * (jogos jogados e noturnos). O jogo em si é apagado por último; se algo falhar no meio, dá para
 * tentar de novo (o que já foi estornado não é estornado outra vez, porque a inscrição já sumiu).
 */
export async function excluirJogo(game: Game, admin: Autor) {
  const inscricoes = await getDocs(query(collection(db, 'participations'), where('gameId', '==', game.id)))
  for (const d of inscricoes.docs) {
    const p = { id: d.id, ...d.data() } as Participation
    const batch = writeBatch(db)
    if (p.status === 'presente') {
      if (p.creditosDebitados > 0) {
        const c = await lerCarteira(p.uid)
        lancar(batch, {
          uid: p.uid,
          saldoAntes: c.saldo,
          delta: p.creditosDebitados,
          tipo: 'estorno',
          descricao: `Estorno: jogo excluído (${game.nome})`,
          refId: game.id,
          autor: admin,
          existe: c.existe,
        })
      }
      if (!p.convidado) await descontar(batch, p.uid, { jogos: 1, noturnos: ehNoturno(game) ? 1 : 0 })
    }
    batch.delete(d.ref)
    await batch.commit()
  }
  const fim = writeBatch(db)
  fim.delete(doc(db, 'games', game.id))
  auditar(fim, {
    acao: 'jogo_excluido',
    resumo: `Excluiu o jogo "${game.nome}" de ${game.data.split('-').reverse().join('/')} (${inscricoes.size} inscrição(ões)/presença(s) apagada(s))`,
    autor: admin,
  })
  await fim.commit()
}

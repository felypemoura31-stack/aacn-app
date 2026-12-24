# AACN — Carteirinha do Associado

App web (PWA, instalável em Android e iPhone) para a Associação de Airsoft de
Caldas Novas. Permite que jogadores se cadastrem, completem seus dados,
solicitem entrada em um time (sujeito à aprovação do representante do time) e
gerem sua carteirinha digital/impressa com QR code. Administradores gerenciam
jogadores, times e status de pagamento.

## Stack

- React + Vite + TypeScript + Tailwind CSS
- Firebase Auth (e-mail/senha) e Firestore (banco de dados)
- `vite-plugin-pwa` para instalação no celular
- `react-qr-code` para gerar o QR code da carteirinha (e `jsqr` para ler o QR no check-in)
- `vitest` para os testes das funções do app (`npm test`)

> **Foto 3x4 sem Firebase Storage.** O Storage exige o plano pago Blaze, então o jogador enquadra
> o rosto (arrasta e dá zoom, com um oval de guia), e a foto é reduzida para 240x320 (JPEG, ~20 KB)
> no próprio navegador e guardada como
> texto no Firestore (campo `fotoUrl`). Fica no plano gratuito. Se um dia migrarem para o
> Blaze, dá para trocar para o Storage mudando só `src/components/PhotoUploader.tsx`.

> **A foto pública fica fora do cartão público.** O cartão público (`publicCards/{uid}`, lido pela página do QR, pelo validador de parceiros e por
> várias listas) tem só nome, time, situação, vencimento e insígnias (`temFoto` diz se há foto). A foto pública vai para `publicFotos/{uid}`:
> quem precisa dela lê **uma de cada vez** (`lerCartaoPublico`, `useFotoPublica`); só admin e tesoureiro listam todas (tela de **Carteirinhas**).
> Antes, as telas **Times** e "Ver lista de inscritos" baixavam as fotos de todos os associados (uns 20 KB cada) só para contar membros ou ler o nome do time.
> Cartões antigos (com a foto dentro) são migrados sozinhos: quando o dono abre o app e quando um admin abre o **Painel**
> (`migrarFotosDosCartoes`, migração única). Excluir o cadastro ou a conta apaga também a foto pública.

## 1. Criar o projeto no Firebase

1. Acesse https://console.firebase.google.com e crie um projeto novo.
2. Em **Build > Authentication > Sign-in method**, ative o provedor
   **E-mail/senha**.
3. Em **Build > Firestore Database**, crie o banco (modo produção).
4. Em **Configurações do projeto > Geral**, adicione um app da Web e copie as
   credenciais (`apiKey`, `authDomain`, etc).

## 2. Configurar variáveis de ambiente

Copie `.env.example` para `.env.local` e preencha com as credenciais do passo
anterior:

```bash
cp .env.example .env.local
```

## 3. Instalar dependências e rodar localmente

```bash
npm install
npm run dev
```

## 4. Publicar as regras de segurança e índices

Instale a CLI do Firebase, faça login e associe o projeto:

```bash
npm install -g firebase-tools
firebase login
firebase use --add
```

Depois, publique as regras e os índices já configurados neste repositório
(`firestore.rules`, `firestore.indexes.json`):

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

## 5. Aviso de pedido de entrada no time (sem e-mail)

O representante é avisado **dentro do app** (faixa "quer entrar no time", aviso no aparelho e a tela **Solicitações do time**).
O app **não envia e-mail**: a coleção `mail` e a extensão "Trigger Email" foram retiradas (sem a extensão nada era enviado, e a coleção
deixava qualquer logado gravar um e-mail com o destinatário e o texto que quisesse, em nome da associação). O e-mail do representante também
deixou de ser guardado em `teams` (todo associado conseguia ler); os times antigos são limpos sozinhos quando o admin abre **Admin: Times**.

## 6. Administradores e cargos

- **Administrador:** só é definido direto no Firebase (o app nunca cria nem remove admin, e as
  regras do banco também impedem). Cadastre-se normalmente pelo app, abra o Firestore no console,
  encontre o documento em `players/{uid}` dessa pessoa e mude o campo `role` de `"player"`
  para `"admin"`. Para remover um admin, o caminho é o mesmo (volte para `"player"`).
- **Demais cargos (ex: tesoureiro):** o admin delega pelo app, em **Gestão → Cargos**, escolhendo o
  cargo de cada jogador. Fica registrado quem definiu. O admin não altera o cargo de outro admin.
- **Criar um cargo novo:** adicione o valor em `UserRole` (`src/types.ts`), uma linha em
  `CARGOS_DELEGAVEIS` (`src/lib/roles.ts`) e as permissões dele em `firestore.rules`. Ele
  passa a aparecer sozinho em Admin: Cargos.

## 7. Publicar o app (hosting)

Qualquer hospedagem de site estático funciona (Firebase Hosting, Vercel,
Netlify). Para usar o Firebase Hosting, já incluído em `firebase.json`:

```bash
npm run build
firebase deploy --only hosting
```

**Endereço do app: https://aacn.web.app** (site `aacn` do Firebase Hosting). O endereço antigo
(`aacn-app.web.app`) só redireciona para o novo, mantendo o caminho; assim as carteirinhas já impressas, cujo QR
apontava para o endereço antigo, continuam funcionando. O `firebase.json` tem os dois sites; o antigo serve a pasta
`redirect/`. Quem instalou o app pelo endereço antigo deve instalar de novo pelo novo (e entrar de novo). O ID do
projeto (`aacn-app`) não muda: o Firebase não permite renomear o projeto.

## 8. Instalar como app no celular

Depois de publicado (precisa ser HTTPS — hospedagens acima já servem em
HTTPS), basta abrir a URL do app:

- **Android (Chrome):** menu ⋮ → "Adicionar à tela inicial" / "Instalar app".
- **iPhone (Safari):** botão de compartilhar → "Adicionar à Tela de Início".

## Como funciona a aprovação de time

1. Um admin cadastra o time em **Admin: Times** e define o representante
   (precisa ser alguém já cadastrado como jogador).
2. Um jogador escolhe o time em **Meus dados**. Isso cria uma solicitação
   pendente e avisa o representante dentro do app.
3. O representante acessa **Solicitações do time** e aprova ou recusa. Só
   depois de aprovado o time aparece na carteirinha do jogador.

## Carteirinha e QR code para parceiros

Cada jogador vê sua carteirinha em **Minha carteirinha**, com botão para
imprimir. O QR code aponta para uma página pública (`/verificar/:uid`, sem
necessidade de login) que mostra nome, foto, time e status de pagamento —
essa é a página que o comerciante parceiro abre ao escanear o código para
validar se o associado está em dia e pode receber desconto.

**Validador do parceiro (`/validar`, sem login):** na tela inicial (login) há o botão
**"Sou parceiro: validar carteirinha"**. Ele abre a câmera, lê o QR da carteirinha do cliente e mostra na hora
foto, nome, time e se está **adimplente** (ou inadimplente/inativo) e o vencimento. Há também um campo para colar
o link/código caso a câmera não abra. A consulta usa só o cartão público (`publicCards`), sem dados pessoais.

## Mensalidade por Pix

- O admin cadastra a chave Pix, o nome/cidade do recebedor e o valor (ex: R$ 5,00)
  em **Admin: Pagamentos**.
- **A chave é normalizada** antes de ir para o código (os bancos exigem o formato exato): e-mail em **minúsculas** e sem espaços (`Fulano@Gmail.com` vira `fulano@gmail.com`; era a causa de um "copia e cola" recusado), CPF/CNPJ só com números, telefone como `+55DDDNÚMERO`, chave aleatória em minúsculas, e caracteres invisíveis (de colar do WhatsApp) removidos. Nome e cidade saem sem acento, em maiúsculas e sem espaço sobrando no corte. Em **Admin: Pagamentos** o admin vê a chave que o app envia e tem o painel **"Testar o Pix copia e cola"**: copia o código e cola no app do próprio banco para conferir antes dos jogadores usarem.
- **Botão "Pagar mensalidade"** (antes "Gerar Pix de R$ ..."): gera a cobrança e mostra o QR e o copia e cola.
- **Comprovante pelo WhatsApp:** com o Pix gerado, aparece **"Enviar comprovante no WhatsApp"**, que abre a conversa com o **WhatsApp do tesoureiro** já com o texto pronto (nome, valor e o código de identificação do Pix); o jogador só anexa o print do comprovante e envia. O número é cadastrado pelo admin em **Admin → Pagamentos → Chave Pix e valor → WhatsApp do tesoureiro**; sem número cadastrado, o botão não aparece. (Antes existia um envio de comprovante dentro do app; foi removido.) A confirmação do pagamento continua manual, em Admin → Pagamentos.
- **Cancelar uma cobrança que não será paga:** o jogador tem o botão **"Cancelar este Pix"** logo abaixo do QR, e o admin/tesoureiro têm **Cancelar cobrança** em cada cobrança de "Aguardando confirmação" (Admin: Pagamentos). Nada é creditado e o jogador pode gerar outro Pix depois. Só cobranças **pendentes** podem ser canceladas; um pagamento já confirmado (que já mexeu em vencimento e créditos) só o admin apaga, pelo reset da ficha do jogador. As regras do banco impõem isso.
- **Desfazer um ajuste de créditos errado (Admin: Créditos → Extrato):** cada ajuste manual (os feitos em "Ajustar") tem o botão **Desfazer** (admin e tesoureiro). Ele não apaga nem edita nada: lança um ajuste **contrário** ("Ajuste desfeito: …") e o original fica marcado como "desfeito". Só ajustes manuais, e só uma vez cada (o lançamento contrário tem id próprio, `desfazer_<id>`, e o extrato não aceita edição). Se desfazer deixaria o saldo negativo (um ajuste positivo cujos créditos o jogador já gastou), o app recusa e explica. Lançamentos de pagamento, jogo, bônus e conquista não têm esse botão: o Pix se desfaz em Pagamentos → Estornar baixa.
- **Baixas com log, filtros e estorno (Admin: Pagamentos → "Baixas"):**
  - **Quem deu a baixa, o dia e a hora:** ao tocar em **Dar baixa**, a cobrança guarda quem confirmou (`confirmadoPor`, `confirmadoPorNome`) e a hora do servidor (`confirmadoEm`). Cada item do histórico mostra "Baixa dada por *Fulano* em 07/10/2026 às 14:32". As regras do banco exigem que a baixa seja **assinada por quem a faz** e com a hora do servidor, então ninguém assina em nome de outra pessoa nem reescreve o log. As 15 baixas antigas (de antes do log) tiveram o autor recuperado do extrato de créditos, que já guardava quem confirmou.
  - **Filtros:** busca **por nome** (ignora acento e maiúsculas; também acha o código do Pix), **mês** (lista só os meses que têm baixa; vale o mês em que o dinheiro entrou, a data do pagamento, que é a que bate com o extrato do banco) e **situação** (todas, confirmadas, estornadas). Mostra a quantidade e o **total em reais** do que está filtrado (estornadas não entram na soma) e carrega 20 por vez ("Mostrar mais"). O CSV de pagamentos (Painel e relatórios) ganhou as colunas de quem deu a baixa, quando, e quem estornou, quando e o motivo.
  - **Estornar baixa:** se uma baixa foi dada por engano (jogador errado, Pix que não caiu), o botão **Estornar baixa** mostra antes o que vai mudar e pede o **motivo** (obrigatório). Ao confirmar, no mesmo lote: a cobrança vira **"Estornada"** (fica no histórico com quem estornou, quando e o motivo, e não volta a ser confirmada nem editada); o **vencimento volta** ao que era antes da baixa (se o jogador teve baixas depois dela, ou a baixa é antiga e não guardou o "antes", refaz a conta com as baixas que sobraram, sem nunca avançar a data); o jogador volta a **inadimplente** se o vencimento restaurado já passou (inativo continua inativo); os **créditos que a baixa gerou saem da carteira** (se o jogador já usou parte, retira só o que ele ainda tem, nunca deixa o saldo negativo, e o aviso aparece antes de confirmar e no extrato); entra uma linha **"Pix estornado"** no extrato; e a mensalidade sai do contador. A carteirinha pública também volta ao status certo. **Conquistas que a mensalidade já tenha rendido não são retiradas sozinhas** (o admin remove em Jogadores, se quiser).
  - **Quem pode:** admin e tesoureiro. As regras do banco só deixam o tesoureiro **recuar o vencimento de um jogador no mesmo lote em que uma baixa dele é estornada** (`ultimoEstornoId` amarra os dois), e só para trás; fora disso o tesoureiro continua só podendo avançar o vencimento.
- O jogador vê **Mensalidade** na tela da carteirinha, toca em "Gerar Pix" e recebe um
  QR code + "copia e cola" com o valor fixo.
- Quando o dinheiro cair na conta, o admin confirma em **Admin: Pagamentos** (informando
  a data do pagamento). O sistema define o vencimento para **30 dias depois do pagamento**
  (se pagou adiantado, conta a partir do vencimento atual, sem perder dias).
- O status é calculado pelo vencimento: passou da data = **inadimplente** automaticamente
  (não precisa de rotina agendada). **Inativo** é decisão manual do admin.
- A página pública do QR (`/verificar/:uid`) mostra o status e o vencimento.

**Limitação atual:** o app não detecta o pagamento sozinho, o admin confirma manualmente.
A confirmação automática exige um provedor de Pix (Mercado Pago, Efí etc.) e um servidor
para receber o aviso de pagamento.

## Créditos de jogo

- Cada pagamento Pix confirmado gera créditos: **R$ 1,00 = 2 créditos** (constante
  `CREDITOS_POR_REAL` em `src/lib/credits.ts`). Mensalidade de R$ 10 = 20 créditos.
- O admin cria jogos em **Admin: Jogos** com o valor em dinheiro (ex: R$ 10) e o custo em
  créditos (padrão: o mesmo número, ex: 10 créditos). Assim, R$ 10 pagos na mensalidade
  (20 créditos) valem 2 jogos.
- **Inscrição e cobrança em dois momentos.** O jogador se inscreve em **Jogos** sem pagar nada
  (e pode cancelar enquanto não houver check-in). O débito só acontece **no dia do jogo**,
  quando a organização lê o QR da carteirinha dele (veja "Check-in por QR" abaixo). Se o saldo
  não cobre o jogo, o app avisa quanto falta e que o valor é pago no dia, no check-in, por Pix ou em dinheiro.
- Admin/tesoureiro também podem inscrever alguém na hora (já com check-in) em **Gerenciar
  jogos → Inscritos**, e cancelar inscrições; ao cancelar uma presença paga com créditos, eles
  voltam (estorno) e a inscrição fica no histórico como "cancelada" (o jogador não consegue se
  reinscrever sozinho nesse jogo).
- **Extrato detalhado:** todo movimento de saldo (pagamento, inscrição, estorno, ajuste) vira
  uma linha com data, descrição, quem fez, valor e saldo após. O jogador vê o dele em **Jogos**;
  o admin vê o de qualquer um em **Admin: Créditos**. Nenhuma linha do extrato é editada (nem pelo admin) e cada uma é gravada no mesmo lote do saldo, então os
  dois nunca divergem. A única forma de apagar linhas é o **reset de dados de teste** (abaixo), só para o admin.
- **Ajuste manual:** em **Admin: Créditos**, o admin soma ou subtrai créditos de um jogador
  informando obrigatoriamente o motivo, que fica no extrato. Não deixa o saldo ficar negativo.
- Pagamento confirmado, crédito e mudança de vencimento são gravados juntos; confirmar duas
  vezes o mesmo pagamento é bloqueado.
- Segurança (`firestore.rules`): o jogador não altera o próprio saldo nem o extrato. Só
  admin e tesoureiro creditam/ajustam. O organizador só consegue debitar, no check-in: o saldo
  cai exatamente o custo do jogo e, no mesmo lote, a inscrição passa a "presente".
- Créditos não expiram.

## Vários cargos por pessoa e o cargo de parceiro (lojista)

- **Mais de um cargo:** em **Admin → Cargos** cada pessoa tem caixas de marcar (**Tesoureiro**, **Organizador**, **Parceiro (lojista)**) e pode ter qualquer combinação, por exemplo organizador e parceiro, mas não tesoureiro. Os cargos delegados ficam em `players/{uid}.cargos`; o campo `role` continua sendo o cargo principal (`player` ou `admin`, este só definido no console). Cadastros antigos com um cargo único em `role` continuam valendo e, ao serem editados na tela de Cargos, passam para a lista. O menu de gestão mostra os grupos de quem tem **qualquer** um dos cargos (o organizador+parceiro vê Jogos e Comunicação, sem Tesouraria), e as regras do banco aplicam cada cargo separadamente (`temCargo` em `firestore.rules`). Só o admin altera cargos (o jogador não consegue se dar um).
- **Parceiro (lojista):** o admin vincula a pessoa à loja em **Admin → Parceiros → Editar → Lojista responsável** (a pessoa também precisa do cargo de parceiro em Admin → Cargos). Na aba **Parceiros** o lojista vê o painel **Minha loja** (mesmo se a parceria estiver inativa) com **Editar promoções e dados**: ele altera o benefício/desconto, a descrição e as condições, o endereço, o telefone/WhatsApp, o link (Instagram/site), a logo e a categoria da **própria** loja. Ele **não** muda o nome, o status ativo/inativo nem o responsável, não cria nem apaga lojas e não tem acesso a mais nada (as regras do banco impõem tudo isso).
- **Conquista exclusiva:** **Lojista parceiro** (+10 créditos, ícone de loja em `src/assets/conquistas/parceiro.svg`). É concedida **na hora**: ao marcar o cargo de parceiro em Admin → Cargos, o app já cria a conquista e soma os +10 créditos ao saldo (com lançamento no extrato), sem esperar a pessoa abrir o app. Quem ficar sem (por exemplo, o cargo foi dado por outro meio) a recebe sozinho na próxima vez que abrir o app, ou pelo "Conferir conquistas pendentes" em Admin → Jogadores. Não paga duas vezes e só aparece na lista de conquistas de quem tem o cargo ou já a ganhou. Se o cargo for retirado depois, a conquista já ganha continua.

## Cargo de tesoureiro

O admin delega o cargo em **Gestão → Cargos** (ver seção 6).

- **Vê e faz:** Pagamentos (confirmar Pix recebido), Jogos (criar jogos, inscrever e cancelar)
  e Créditos (extrato e ajuste de saldo). Confirmar pagamento, ajustar créditos e inscrever
  ficam registrados no extrato com o nome de quem fez.
- **Não vê:** a lista completa de jogadores, endereço, contato de emergência, condições médicas,
  times e cargos. Para escolher um jogador ele usa só o cartão público (nome, time e status,
  os mesmos dados do QR).
- **Não faz:** alterar a chave Pix e o valor da mensalidade (só o admin, para ninguém desviar
  os pagamentos), promover cargos, nem reativar um jogador inativo.
- Tudo isso é imposto nas regras do Firestore (`firestore.rules`), não só escondido na tela.
 

## Carteirinha impressa

- Em **Minha carteirinha**, o botão "Imprimir carteirinha" gera uma folha A4 com frente e verso lado
  a lado, cada um com **85,6 x 54 mm** (tamanho de cartão de crédito). Imprima em **tamanho real
  (100%)**, sem "ajustar à página", recorte na linha tracejada externa, dobre na linha do meio e
  plastifique. Na tela só a **frente** aparece; as instruções e o **verso** só aparecem na impressão.
- **Frente:** logo da AACN, foto 3x4, nome, nascimento, **membro desde** (data do cadastro, que é a
  data de emissão), time (com a logo do time, se houver) e o QR Code. Não há validade na carteirinha, e
  a situação da mensalidade **não** é impressa (muda com o tempo); quem lê o QR vê a situação atual.
- **Verso:** "Base legal: airsoft (armas de pressão)", para esclarecimento em caso de abordagem, com a
  norma e o artigo de cada ponto, e abaixo a conduta do associado. O texto está em
  `src/lib/regulamento.ts` e foi conferido em 10/2026 contra:
  - Portaria nº 02-COLOG/2010 (Comando Logístico do Exército), art. 2º, II e parágrafo único
    (airsoft é arma de pressão), art. 13, §§2º e 3º (comprovante de origem; não conduzir
    ostensivamente) e art. 18 (ponta do cano laranja/vermelha);
  - Decreto nº 11.615/2023, art. 11, §1º, na redação do Decreto nº 12.345/2024 (uso permitido de armas
    de pressão até 6,35 mm). Texto oficial:
    https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2024/decreto/d12345.htm;
  - Portaria nº 56-COLOG/2017, art. 2º (pessoa física dispensada de registro para usar armas de
    pressão). Texto no site do Exército (SGEx):
    http://www.sgex.eb.mil.br/sg8/006_outras_publicacoes/07_publicacoes_diversas/06_comando_logistico/port_n_056_colog_05jun2017.html.
  **Cuidados:** a Portaria 02/2010 foi lida em bases de legislação (não no Diário Oficial) e cita o
  R-105, que já foi substituído; não consegui abrir a página do Exército (DFPC) para confirmar se
  segue integralmente vigente. A carteirinha é um esclarecimento, **não** substitui documento oficial
  nem garante a liberação numa abordagem. A diretoria deve confirmar com advogado ou com o Exército
  (DFPC) antes de imprimir e revisar quando houver norma nova. O texto precisa caber no cartão
  (a ~5 pt, 5 pontos legais e 6 regras curtas).

## Cadastro obrigatório

Para usar a carteirinha, os jogos e a área do time, o jogador precisa preencher: nome completo,
**CPF**, foto 3x4, endereço (rua e número), **bairro**, **CEP**, data de nascimento, **celular** (com DDD), nome e telefone do contato de
emergência. Enquanto faltar algo, o app leva para **Meus dados** e lista o que falta. Condições
médicas continuam opcionais. A regra é aplicada na tela e, para a **foto**, também nas regras do banco no que importa: **sem foto 3x4 não existe carteirinha** (a tela principal e os jogos levam para Meus dados, que mostra um aviso vermelho no bloco da foto) e **o banco recusa a inscrição em jogo (e a lista de espera)** de quem não tem foto. **A foto é pedida já no cadastro:** a tela **Criar conta** abre com o bloco **"Foto 3x4 (obrigatória)"** (escolher o arquivo e enquadrar o rosto); sem foto a conta **não é criada**. A foto vai junto na criação do cadastro e do cartão público. As regras do banco exigem, na criação do cadastro, uma **imagem de verdade** (JPEG, PNG ou WebP em base64, com algum tamanho: um texto qualquer ou um arquivo que não é imagem é recusado), e quem já tem foto **não consegue apagá-la** (só trocar por outra); cadastros antigos sem foto continuam editando os demais dados e enviam a foto quando quiserem. Quem foi excluído e volta pela tela **"Cadastro excluído"** também envia a foto para recriar o cadastro. Para a diretoria: a lista de jogadores e a grade de Carteirinhas marcam **"sem foto"**, o botão de **imprimir** a carteirinha fica desativado até a pessoa enviar a foto, e a **verificação pelo QR** (e o validador de parceiros) avisa em vermelho que a carteirinha está sem foto e que é preciso conferir o documento.

**CPF:** é pedido já na tela **Criar conta** e também em **Meus dados** (e o admin edita na ficha do jogador). O app
confere os dois dígitos verificadores (não aceita CPF inventado nem números repetidos) e guarda só os 11 dígitos;
as regras do banco só aceitam esse formato. Ele fica no cadastro, que só o próprio jogador e o admin leem: **não** vai
para o cartão público, para a cópia da tesouraria nem para a carteirinha impressa; sai na planilha de associados
(admin). **CPF repetido é bloqueado**: cada CPF vira um documento `cpfs/<11 dígitos>` (o id único impede o segundo cadastro). O documento é criado/trocado no mesmo lote do cadastro (as regras amarram: só vale se o cadastro passa a ter aquele CPF, e o antigo é liberado); só o dono e o admin leem o próprio documento (ninguém consegue "sondar" quais CPFs existem). Ao criar a conta com CPF já usado, a conta de acesso recém-criada é desfeita e o app avisa; em Meus dados e na ficha do admin aparece o aviso de CPF em uso. Excluir o jogador ou a própria conta libera o CPF. Limite: o aviso de "CPF em uso" vem da recusa do banco (não dá para consultar antes sem expor a lista). Jogadores antigos, sem CPF,
são levados a Meus dados para informar. A versão do termo foi para `2026-10-v2` (o CPF entrou na lista de dados
coletados), então todos aceitam o termo de novo.

## Recuperar senha

Na tela de login, "Esqueci minha senha" envia o link de redefinição pelo Firebase Auth (e-mail em
português, `auth.languageCode = 'pt-BR'`). A mensagem de confirmação é a mesma exista ou não a
conta. O texto/remetente do e-mail pode ser personalizado em Authentication → Templates no console.

## Termo de responsabilidade e LGPD

- No cadastro é obrigatório aceitar o **termo de responsabilidade** e a **política de privacidade**
  (página pública `/termos`). O aceite grava a versão (`VERSAO_TERMOS`, em `src/lib/termos.ts`) e a
  data do servidor (as regras do banco impedem datar para trás). O admin vê o aceite no cadastro do
  jogador.
- Se o texto mudar, altere `VERSAO_TERMOS`: todos precisam aceitar de novo (o app bloqueia a
  carteirinha, os jogos e o time até aceitarem).
- **Menores de 18 anos:** o cadastro pede nome e telefone do responsável legal e a autorização dele
  (marcada por quem cadastra).
- **Os textos são um modelo geral.** A diretoria deve revisar com um advogado antes de usar. O aceite
  eletrônico de menores pode não bastar juridicamente; considere também um termo impresso assinado
  pelo responsável.

## Carteirinha sem internet

O app guarda um cache dos dados no aparelho (cache persistente do Firestore) e o service worker
guarda o próprio app. Depois de abrir a carteirinha com internet pelo menos uma vez, ela e o QR abrem
sem sinal (aparece um aviso "Sem conexão"). Alterações feitas offline são enviadas quando a internet
volta. O check-in da organização e a leitura do QR por parceiros continuam precisando de internet.
Não foi possível testar o modo offline de ponta a ponta no ambiente de desenvolvimento; teste no
celular (abra a carteirinha, ative o modo avião e abra de novo).

## Jogos completos: local, horário, vagas e lista de espera

- **Próximos jogos na tela inicial:** logo acima da carteirinha aparecem os **3 próximos jogos** (abertos, cancelados e os em que a pessoa está inscrita), com a etiqueta **Novo** nos criados há menos de 7 dias e a situação (Inscrito, Lista de espera, Inscrever-se ou Cancelado). Tocar no jogo abre a tela **Jogos** nele. Um jogo novo aparece sozinho, sem precisar atualizar.

- Ao criar/editar um jogo (**Gestão → Gerenciar jogos**) dá para informar horário, local, link do mapa
  (só http/https), descrição e **vagas** (vazio = sem limite). O jogador vê tudo em **Jogos**, com
  "Ver no mapa" e "12/20 vagas preenchidas".
- **Limite de vagas sem servidor:** o jogo guarda contadores (`inscritos`, `espera`) que o jogador só
  consegue mexer de um em um, junto com a própria inscrição, e nunca acima do limite (regras do banco,
  conferidas por teste). Se o jogo lota, o botão vira **Entrar na lista de espera**.
- Quem desiste (ou sai da espera) devolve a vaga. **Chamar da lista de espera** é manual: em
  Gerenciar jogos → Inscritos, "Chamar para o jogo" (admin, tesoureiro ou organizador). O check-in só vale
  para inscritos, não para quem está na espera.
- **Lista para WhatsApp** (Gestão → Gerenciar jogos → Inscritos, para admin, tesoureiro e organizador): gera o texto
  com nome, local, data, "chegada às", valor em dinheiro, valor em créditos e a "Lista de operadores" numerada na
  ordem das inscrições (nome primeiro e time depois: "Nome - Time", para quem tem time aprovado) (a lista de espera vem separada, se houver). No fim vai "Se inscreva pelo link:" com o endereço do jogo (`/jogos?jogo=<id>`): quem abre já cai na tela de Jogos, rolada até aquele jogo e destacada. Quem não está logado vê a página do jogo e escolhe: **entrar na conta** (e volta para o jogo) ou **se inscrever como convidado**, sem cadastro; se as inscrições já fecharam, aparece um aviso. O texto pode ser editado; "Copiar texto" ou
  "Enviar no WhatsApp" (abre o WhatsApp para escolher o grupo; o WhatsApp não permite escolher o grupo por link).
- **Exportar inscritos (CSV)** por jogo: jogador, situação, forma de pagamento, créditos, quando e por quem
  fez o check-in (abre no Excel/Sheets).
- Se uma disputa de última vaga acontecer ao mesmo tempo, quem perde recebe um aviso e pode entrar na espera.
- **Cancelar um jogo** (Gestão → Gerenciar jogos → botão **"Cancelar jogo"**, para admin, tesoureiro e organizador): abre um
  painel com o **motivo** (opcional, até 200 caracteres, que os jogadores leem) e o botão "Confirmar o cancelamento". O jogo passa a
  ter a situação **cancelado** (etiqueta vermelha "CANCELADO" na gestão e em **Jogos**). Efeitos: ninguém mais consegue se inscrever
  (as regras do banco só aceitam inscrição em jogo aberto), o **check-in fica bloqueado** (painel de check-in e convidado) e, na aba
  **Jogos**, todos veem o card "Este jogo foi cancelado", com o motivo e "Nada será cobrado", sem botões de inscrição, lista de
  inscritos nem calendário. Para quem não estava inscrito o card aparece até a data do jogo passar; para quem estava, continua
  aparecendo. Nada é cobrado nem estornado no cancelamento: as inscrições ficam como estavam.
  **"Reabrir"** desfaz o cancelamento (o jogo volta com inscrições abertas e o motivo some). O cancelamento fica no **Histórico de ações**
  ("Jogo cancelado"). **Jogo com presença já confirmada não pode ser cancelado pelo botão**: o painel avisa e trava o botão até a
  diretoria remover as presenças em Inscritos → Remover (que devolve os créditos e tira a presença das estatísticas; quem pagou em
  dinheiro recebe de volta na mão). Jogo que já foi jogado (data passada, com presenças) nem mostra o botão. Os valores aceitos
  para a situação do jogo (aberto, encerrado, cancelado) e o tamanho do motivo são conferidos pelas regras do banco.

## Painel e relatórios

**Gestão → Painel e relatórios** (admin e tesoureiro): total de associados, em dia, inadimplentes (e % dos
ativos), receita do mês, receita dos últimos 6 meses, presença nos últimos jogos e membros por time.
**Exportar planilhas (CSV)** (abrem no Excel/Planilhas): pagamentos, presença por jogo e, só para o admin,
associados (nome, e-mail, celular, nascimento, time, situação, vencimento; pede confirmação por conter
dados pessoais, não inclui endereço nem dados de saúde). As planilhas neutralizam fórmulas para evitar
injeção quando abertas no Excel.

## Parceiros com desconto

- **Gestão → Parceiros** (admin): cadastra estabelecimentos com logo, categoria, benefício (ex: "10% em
  BBs"), condições, endereço, telefone/WhatsApp, link (Instagram/site, só http/https) e se a parceria
  está ativa.
- **Aba Parceiros** (todos os logados): lista com busca e filtro por categoria e aviso se a mensalidade do
  associado está em dia (benefício vale para quem está em dia; o parceiro confere lendo o QR).

## Resetar dados de um jogador (testes)

Na **ficha do jogador** (Admin: Jogadores > clicar no jogador), no fim da página, o painel **Resetar dados (testes)**
deixa o **admin** apagar, parte por parte, os dados que sobraram de testes. Cada parte vem com uma caixa para marcar
(e há "Marcar tudo"); antes de apagar o app pede confirmação, e não dá para desfazer:

- **Extrato e saldo de créditos:** apaga todos os lançamentos (inclusive bônus) e zera o saldo.
- **Conquistas (selos):** apaga os selos. Se as metas ainda forem atingidas, o jogador resgata de novo (e recebe o
  bônus de novo) ao abrir o app. Para recomeçar do zero, marque também o extrato e os jogos/mensalidades.
- **Inscrições e presenças em jogos:** apaga as inscrições/check-ins, ajusta as vagas dos jogos e zera os
  contadores de jogos e de jogos noturnos.
- **Pagamentos e mensalidade:** apaga os pagamentos Pix, volta para inadimplente (sem vencimento) e zera o
  contador de mensalidades.

Cadastro, foto, cargo e time **não** são tocados. As regras do banco só deixam o admin apagar extrato, conquistas e
pagamentos (tesoureiro, organizador e jogador não).

## Ver e imprimir a carteirinha de outros jogadores

**Nome na carteirinha, sempre em uma linha:** se o nome inteiro não cabe nem com a letra um pouco menor (de 12,5 pt até 10 pt), o app **abrevia os nomes do meio**, um de cada vez, da esquerda para a direita, até caber: "Ryan Pablo Borges Soares de Oliveira" vira "Ryan P. B. Soares de Oliveira" e "Sérgio Henrique Almeida de Moraes" vira "Sérgio H. Almeida de Moraes". O primeiro nome e o último sobrenome nunca são abreviados, e "de", "da", "do", "dos", "das" e "e" ficam como estão. A medida usa a mesma fonte do cartão (`src/lib/nomeCarteirinha.ts`), então vale igual na tela, na prévia e na impressão; passar o mouse no nome mostra o nome completo. O cadastro do jogador continua com o nome inteiro: a abreviação é só da frente da carteirinha.

**Admin e tesoureiro** têm o item **Carteirinhas** (menu de gestão, em Tesouraria): a tela mostra a **prévia da frente da carteirinha de todos os jogadores em grade de 4 colunas** (2 no celular), em ordem alfabética, com o status (adimplente, inadimplente ou inativo) embaixo de cada uma, e busca por nome ou time. A prévia é a mesma frente da impressão, só reduzida para caber na coluna. Tocar numa carteirinha a abre ampliada no topo da página, com **Imprimir** e **Fechar**. No admin também há o atalho **"Ver e imprimir a
carteirinha"** na ficha do jogador. O tesoureiro não lê o cadastro, então o **nascimento** e o **membro desde**
vêm de uma cópia (`contatos/{uid}`, a mesma do celular de cobrança), que o jogador atualiza ao abrir o app e que o
admin repõe sozinho ao abrir as telas Cobranças ou Carteirinhas. Se a cópia ainda não existe, o tesoureiro vê um
aviso para o jogador abrir o app uma vez. As regras exigem que a cópia seja igual ao cadastro (ninguém inventa a
data de nascimento ou o "membro desde").

## Aviso de pedido de entrada no time (para o representante)

Quando um jogador pede para entrar no time, o **representante** é avisado assim:

- **Dentro do app:** uma faixa dourada em qualquer tela ("Fulano quer entrar no Umbra" / "2 pedidos para entrar no seu time") com o botão **Ver pedidos**, o número ao lado de **Solicitações do time** no menu e uma bolinha no botão Menu do celular. Atualiza em tempo real, sem recarregar.
- **Notificação do aparelho:** a faixa tem **"Avisar neste aparelho"**, que pede a permissão do navegador. Com ela, cada pedido novo que chega enquanto o app está aberto (ou em segundo plano) gera uma notificação. O que já estava pendente ao abrir o app não gera notificação.
- **Limite importante:** com o app **fechado** o celular não recebe nada. Notificação com o app fechado (push) exige um servidor que envie a mensagem (Cloud Functions do Firebase, que só existe no plano pago Blaze). O envio de e-mail ao representante (`mail`, extensão Trigger Email) está no código, mas também depende do Blaze e da extensão instalada, então hoje **não** sai. Alternativa grátis que já existe: se o time tem WhatsApp no perfil, o jogador vê **"Avisar o time pelo WhatsApp"** depois de pedir.

## Remover membros do time

O **representante** tira do time quem já não faz parte, em **Solicitações do time → Membros do time** (botão **Remover**, com confirmação) ou, no perfil do time, em **Remover do time** (o admin também vê esse botão). O jogador fica **sem time** (cadastro e cartão público mudam juntos, no mesmo lote) e os pedidos aprovados dele nesse time passam a **"removido"** no histórico. Para voltar, ele pede de novo e o representante aprova. O representante não remove a si mesmo (se for o caso, o admin troca o representante). As regras do banco só deixam o representante **limpar** o time do jogador do próprio time: ele não troca o jogador de time nem mexe em outro campo do cadastro. A reconciliação automática de aprovações antigas passou a considerar só o pedido mais recente de cada jogador, para não refazer uma aprovação de quem foi removido.

## Consistência: ficha do admin e aprovação de time

- A **ficha do jogador** (admin) grava **só os campos que foram alterados** (dados pessoais, situação e vencimento) e nunca regrava cargo, time ou o resto do cadastro. Antes ela regravava o cadastro inteiro a partir da cópia da tela: uma ficha aberta antes de o representante aprovar o jogador, e salva depois, **desfazia a aprovação** (o jogador voltava a "pendente" no time e sumia da lista de membros). Depois de salvar, o cartão público é refeito a partir do cadastro atual.
- A aprovação de um jogador pelo representante (pedido, cadastro e cartão público), a recusa e o pedido de entrada vão **num lote só**: ou grava tudo ou nada (antes eram escritas separadas, e uma falha no meio deixava o pedido "aprovado" sem o jogador aprovado). A tela **Solicitações do time** ainda refaz sozinha, ao abrir, a aprovação de quem ficou assim antes dessa mudança.

## Excluir jogador, excluir a própria conta e excluir jogo

**Admin exclui um jogador** (ficha do jogador, painel "Excluir jogador", confirmando com o nome): apaga cadastro,
cartão público, contato, carteira, contadores, conquistas, inscrições/presenças (as vagas dos jogos voltam) e pedidos
de time; se era representante, o time fica sem representante. Há a opção **"Manter registros financeiros"**
(marcada por padrão): pagamentos Pix e extrato ficam guardados. Admins (cargo definido no console) não são excluídos
pelo app. **Limite:** o app não consegue apagar o e-mail/senha do jogador no Firebase Authentication (isso exige
servidor ou o console). Se ele entrar de novo, vê a tela **"Cadastro excluído"**, que oferece criar o cadastro do
zero; para bloquear de vez, apague o usuário em Authentication no console do Firebase.

**Voltar depois de excluído:** a conta de acesso (e-mail/senha) do jogador excluído pelo admin continua existindo, então a tela **Criar conta** dizia "e-mail já em uso". Agora, se o e-mail já tem conta de acesso mas **não tem cadastro** e a senha digitada confere, o app refaz o cadastro (com o CPF e o nome informados). Se a senha não confere, aparece "Este e-mail já tem uma conta" com os caminhos: entrar, ou o botão **"Enviar e-mail para criar nova senha"** (manda o link de redefinição para o e-mail digitado, sem sair da tela) e depois entrar (a tela "Cadastro excluído" oferece recriar). Quem tem cadastro vivo continua precisando entrar pelo login. Para apagar de vez a conta de acesso, só no console do Firebase (Authentication).

**O jogador exclui a própria conta** (Meus dados, no fim da página): pede a senha de novo e uma confirmação. Cancela
as inscrições ainda sem check-in, apaga cadastro, foto, contato e cartão público e, por fim, a conta de acesso.
Pagamentos, extrato e presenças em jogos já realizados ficam com a associação (registro financeiro/histórico).
Quem é representante de time precisa pedir ao admin para trocar o representante antes. Admin não exclui a própria
conta pelo app.

**Excluir jogo** (Admin: Jogos, botão "Excluir", só admin e tesoureiro; o organizador não vê): apaga o jogo e todas as
inscrições; quem já jogou e pagou com créditos recebe o **estorno** no extrato e a presença sai dos contadores
(jogos e jogos noturnos). Os bônus de conquista já pagos não são retirados.

## Visual mais limpo (computador)

- Os painéis perderam a linha azul no topo (agora só o painel principal a mantém) e o texto explicativo foi encurtado ou movido para dicas.
- **Minha carteirinha:** duas colunas no computador (carteirinha à esquerda; à direita um resumo com créditos e mensalidade lado a lado e o botão de pagar, as conquistas e os avisos, só os 2 mais recentes, com "Ver todos"). Cabe numa tela, sem rolar. O link "Validar carteirinha" saiu do menu (continua em um botão nessa tela e na tela de entrada).
- **Jogos:** título e saldo na mesma linha, jogos em duas colunas, "Minhas inscrições" removido (repetia o status de cada jogo) e o extrato de créditos abre e fecha.
- **Histórico:** conquistas em lista compacta ao lado dos jogos jogados.
- **Meus dados:** formulário em duas colunas; o bloco de conquistas saiu (fica na carteirinha e no histórico).
- **Ficha do jogador (admin):** dados em duas colunas, situação/time/cargo/termo num resumo ao lado; as conquistas e a "zona de risco" (resetar e excluir) ficam recolhidas.
- **Pagamentos (admin):** pendentes e histórico à esquerda; a chave Pix e o painel de teste ficam recolhidos à direita (abrem sozinhos se a chave ainda não foi cadastrada). **Jogos (admin):** "+ Novo jogo" abre sob demanda.

## Insígnias das conquistas e conquistas na carteirinha

- **Ícones táticos** (os 12 arquivos SVG fornecidos pela associação, em `src/assets/conquistas/`, um por conquista, com o id da conquista no nome: `primeiro.svg`, `campo.svg`, `veterano.svg`, `lenda.svg`, `noturno1.svg`, `penumbra.svg`, `escuridao.svg`, `sombras.svg`, `emdia.svg`, `ano.svg`, `time.svg`). Para trocar um ícone, basta substituir o arquivo (mantendo o nome). O componente `IconeConquista` os carrega como imagem, então os identificadores internos de um SVG não se misturam com os de outro. Aparecem no histórico, no painel de conquistas, na ficha do admin e na carteirinha.
- **Na carteirinha:** na faixa livre **abaixo da foto** (10,5 mm de lado cada ícone, alinhados à esquerda, sem encostar no time nem no QR) o jogador coloca **até 3 conquistas à escolha dele**. Em **Minha carteirinha**, no painel **Conquistas**, ele toca nas insígnias para escolher (a ordem da escolha é a ordem na carteirinha; tocar de novo tira; o quarto avisa que não cabe). As insígnias saem na impressão (admin e tesoureiro imprimindo a carteirinha de outro jogador também as veem). As regras do banco só deixam escolher conquistas que o jogador de fato tem (máximo 3). Se o admin **remove** uma conquista ou faz o reset de conquistas, ela sai da carteirinha também.

## Conceder e remover conquistas (admin)

Na **ficha do jogador** (Admin → Jogadores → o jogador), o painel **Conquistas** (recolhido, mostra "n/12"; são 14 conquistas; a de lojista, a Mão amiga e a Mercenários Cascavel 11 são exclusivas) traz duas linhas de etiquetas: **Conquistadas** e **Ainda pode conquistar** (cada uma com o bônus em créditos). Clicar numa etiqueta abre a ação logo abaixo: **Conceder conquista** (com a opção de pagar o bônus, que entra no extrato) ou **Remover conquista** (com a opção de retirar do saldo os créditos que ela pagou). **Remover** apaga a conquista de vez: ela volta a ficar igual às outras, "a conquistar", sem nenhuma marca de removida. Se o jogador ainda cumpre a meta, o app dele a concede de novo sozinho na próxima vez que abrir. Em **Admin → Jogadores**, o link **Conferir conquistas pendentes** procura quem já atingiu uma conquista e não recebeu e concede todas de uma vez (o **Assíduo** fica de fora, pois depende de faltas). Só o admin concede/remove, e o bônus é sempre o da conquista (ou zero).

**Por que alguém pode ficar sem a conquista automática:** o resgate é feito pelo app do próprio jogador, quando ele abre o app depois de atingir a meta. Se o aparelho dele está com uma versão antiga do app, ou nunca abriu depois da aprovação no time, o resgate não acontece. O app agora tenta de novo se a primeira tentativa falhar, e a conferência do admin cobre os casos que ficaram para trás.

## Ordenar a lista de jogadores

Em **Admin → Jogadores**, cada coluna (Nome, E-mail, Time, Status, Vencimento, **Cadastro**) tem uma setinha: clicar ordena de A→Z (▲) e clicar de novo inverte (▼). Quem não tem time (ou vencimento) fica sempre no fim. A coluna **Cadastro** é o **dia em que a pessoa criou a conta** (passar o mouse mostra também a hora); no primeiro clique ela ordena do mais recente para o mais antigo, para ver logo quem acabou de entrar. No celular a data aparece em cada cartão ("Conta criada em ...") e há o seletor **Ordenar por** com o botão ▲ A→Z / ▼ Z→A (nas datas, ▲ Mais antigos / ▼ Mais recentes).

## Endereço antigo: instalações que não atualizavam

Quem instalou o app pelo endereço antigo (`aacn-app.web.app`) ficava preso na última versão, porque o arquivo de atualização (`/sw.js`) era redirecionado e o navegador não aceita isso. O endereço antigo agora serve um `sw.js` que limpa o cache, se desinstala e recarrega a aba, que cai no endereço novo. Todo o resto do endereço antigo continua redirecionando para o novo.

### Conquistas dadas pela diretoria

- **Mão amiga** (ícone "Lar de pé", **30 créditos**) e **Mercenários Cascavel 11** (**sem créditos**) não têm meta que o app confira: só o **admin** concede, na ficha do jogador. Elas aparecem apenas para quem as tem. Na concessão da Mão amiga dá para desmarcar o pagamento dos 30 créditos.
- **Aviso na tela:** sempre que o jogador ganha uma conquista (automática ou concedida pela diretoria), aparece a janela "Conquista desbloqueada" com o ícone e os créditos, até ele tocar em **Ok**. O "já vi" fica guardado **no aparelho**: em outro celular o aviso das conquistas dos últimos 30 dias aparece de novo, e quem passa mais de 30 dias sem abrir o app não vê o aviso das antigas.

### Conquistas em lote e raridade (Gestão → Conquistas, só admin)

- A tela lista as conquistas com a **raridade**: a porcentagem (e a contagem, "3 de 40") dos associados que têm cada uma. Cada associado vê a mesma porcentagem nas próprias conquistas, em **Histórico**.
- Tocar numa conquista mostra os associados, com o filtro **Todos / Têm / Não têm** e a busca por nome ou time. Quem já tem aparece marcado e travado.
- **Conceder em lote:** marcar as pessoas (ou **Marcar todos da lista**, que respeita o filtro e a busca), decidir se paga o bônus e confirmar. A confirmação diz quantas pessoas e quantos créditos. Cada concessão é gravada no seu próprio lote (conquista, carteira, extrato e histórico); se alguma falhar, o nome aparece no resultado e é só marcar de novo. Cada pessoa recebe o aviso na tela quando abrir o app.
- **Remover** continua só na ficha do jogador.
- **Custo e precisão:** a raridade usa contagens no servidor (não baixa os documentos). O total são os cartões de associados cadastrados (inclusive inativos). Contas que o próprio dono excluiu mantêm os selos no banco, então a porcentagem pode ficar um pouco acima da real (nunca passa de 100%).

## Meu histórico e conquistas

**Histórico** (todos): jogos jogados, frequência (presenças ÷ presenças + faltas em jogos já passados),
mensalidades pagas e total, créditos recebidos/usados e as **conquistas**. Ranking entre associados não foi
feito (precisaria de contadores públicos de presença).

**Conquistas com bônus de créditos.** Cada conquista paga um bônus **único** em créditos de jogo, que cai sozinho
na carteira (e aparece no extrato como "Bônus") assim que ela é atingida:

| Conquista | Meta | Bônus |
| --- | --- | --- |
| Primeiro jogo | 1 jogo | 5 |
| Em campo | 5 jogos | 10 |
| Veterano | 10 jogos | 15 |
| Lenda | 25 jogos | 20 |
| Em dia | 3 mensalidades pagas | 30 |
| 1 ano de AACN | **12 mensalidades pagas em sequência**, sem atraso | 100 |
| Parte de um time | membro aprovado de um time | 5 |
| Primeiro noturno | 1 jogo noturno | 5 |
| Na penumbra | 5 jogos noturnos | 5 |
| Na escuridão | 10 jogos noturnos | 10 |
| Senhor das sombras | 25 jogos noturnos | 20 |

Jogo **noturno** = jogo com horário de início **às 18:00 ou depois** (jogo sem horário não conta como noturno).
Conta como "jogo jogado" quem teve o **check-in** feito.

Os selos das conquistas aparecem em **Minha carteirinha**, em **Meus dados** e na ficha do jogador (admin).

Como é seguro sem servidor: o app só soma os bônus se as regras do banco confirmarem. Os contadores
(`stats/{uid}`: jogos, noturnos, mensalidades) só são incrementados pela organização/tesouraria, no mesmo lote do
check-in e da confirmação de mensalidade (o organizador só pode somar 1 jogo por check-in, com a presença
passando de "ativa" para "presente"). O resgate cria o documento `conquistas/{uid}_{id}` (um por jogador e conquista,
nunca editado nem apagado), soma exatamente o bônus na carteira e lança no extrato, tudo em um lote que as regras
amarram. Os valores e metas estão em `src/lib/conquistas.ts` **e** em `firestore.rules` (mude nos dois).
Se a diretoria remover uma presença, o contador desce, mas bônus já pagos continuam com o jogador.
**Conquista "Assíduo" removida:** ela dependia de contar faltas, que o banco não consegue conferir, e foi retirada (do app, das regras e do ícone). Ninguém a tinha recebido; se alguém a tivesse, o bônus que já foi pago continuaria com o jogador.

**"1 ano de AACN" = 12 mensalidades seguidas.** Antes bastava ter a conta há um ano; agora é preciso ter **pago 12 mensalidades consecutivas**. "Consecutivas" quer dizer que **nunca ficou inadimplente entre um pagamento e o outro**: cada baixa conta como um mês e só entra na sequência se o Pix foi pago **até o vencimento** que o pagamento anterior deixou (pagar adiantado vale; deixar vencer e pagar depois **zera a conta e recomeça de 1**). É a mesma regra de vencimento de 30 dias da baixa. A sequência fica em `sequencias/{uid}` (`meses`), gravada **só pela tesouraria no mesmo lote de cada baixa e de cada estorno** (o estorno refaz a conta com as baixas que sobraram; o reset de mensalidades zera; excluir o jogador ou a própria conta apaga). As regras do banco liberam a conquista só com `meses ≥ 12`; o jogador vê o progresso ("5/12") no Histórico. Os jogadores que já tinham pagamentos receberam a sequência calculada a partir deles (hoje todos começam em 1 ou 2). Para uma exceção (por exemplo, quem pagou 12 meses mas atrasou alguns dias), o admin concede a conquista na mão, na ficha do jogador.

## Barra de navegação

A aba **Solicitações do time** só aparece para quem é representante de algum time.

## Cobrança pelo WhatsApp

- Em **Gestão → Cobranças** (admin e tesoureiro) aparecem os associados com a mensalidade vencida
  ou que vence em até 7 dias (filtros Todos/Vencidos/Vencendo). O botão **Cobrar no WhatsApp** abre
  a conversa com a mensagem pronta (nome, valor, data e o caminho para pagar) e registra a
  "última cobrança" (data e quem cobrou).
- Para isso a tesouraria enxerga o **celular** dos associados em uma coleção separada (`contatos`),
  que é um espelho do celular do cadastro, gravado só pelo próprio jogador. Endereço, saúde e
  contato de emergência continuam fora do alcance da tesouraria.
- No perfil do jogador, se o time tem WhatsApp cadastrado, aparece **Avisar o time pelo WhatsApp**
  enquanto o pedido de entrada está pendente (não depende do e-mail automático, que exige o Blaze).

## Atalho da logo

Na barra de cima, a **logo da AACN** (e o nome "AACN", no celular) leva para **Minha carteirinha**, a tela principal, de qualquer página.

## Avisos com botão "Lido"

Os avisos que o jogador ainda **não leu** aparecem **logo abaixo do menu, acima de qualquer tela** (não só na carteirinha), com o botão **Lido** (e "Marcar todos como lidos" quando passam de 3). O que ele já leu vai para **Avisos anteriores**, recolhido na tela da carteirinha. A leitura fica guardada por jogador (`leituras/{uid}`), então vale em todos os aparelhos. Um aviso que já existia antes de a conta ser criada conta como lido, exceto os fixados.

**Quem leu cada aviso (controle da diretoria):** ao tocar em **Lido**, o app também grava um registro em `avisoLeituras/<aviso>_<uid>` com o **nome do jogador e a hora do servidor**. Em **Gestão → Avisos** (admin, tesoureiro e organizador), cada aviso mostra **"Lido por N de M associados"** (contagem barata, feita pelo servidor) e o link **Ver quem leu**, que abre duas listas: **Leram** (nome, dia e hora) e **Ainda não leram**, com o botão **Copiar nomes** para cobrar pelo WhatsApp. Quem entrou **depois** de um aviso comum não o recebe (só os fixados aparecem para quem entra depois), então sai de "ainda não leram" e vira uma observação ("N pessoas entraram depois deste aviso") quando a tela sabe a data da conta (admin e tesoureiro; a organização não lê esse dado). Os avisos que já tinham sido lidos antes de o registro existir foram preenchidos a partir da lista de cada jogador e aparecem como "antes do registro" (sem hora). As regras do banco só deixam o jogador gravar a leitura **dele mesmo**, com o nome do cadastro e a hora do servidor, e só de um aviso que existe; só a diretoria lê; **apagar um aviso apaga o registro de leituras dele**.

## Mural de avisos e lembrete de mensalidade

- **Gestão → Avisos** (admin, tesoureiro e organizador): publica avisos (título, texto, fixar no
  topo) e apaga. Todos os logados veem os avisos no topo de **Minha carteirinha** (fixados primeiro).
- A carteirinha mostra um lembrete quando a mensalidade venceu ou vence em até 7 dias, com o botão
  "Pagar agora".

## Times: perfil, logo e membros

- **Aba "Times"** (barra de cima, para todos os logados): mostra os times com logo, cidade e número
  de membros. Ao clicar, abre o **perfil do time**: logo, cidade, data de criação (com há quantos
  anos), responsável, redes sociais (botões que abrem o perfil) e a lista de membros com foto.
- **Botão "Editar time":** no perfil do time, em **Gestão → Times** (admin) e em **Solicitações do
  time** (representante). Campos: logo, data de criação, cidade, nome do responsável e redes sociais.
  Nas redes, o time marca só as que tem (Instagram, Facebook, YouTube, TikTok, WhatsApp, X, Discord,
  site) e informa o @usuário, o número (WhatsApp) ou o link; só aparecem no perfil as marcadas.
- **Responsável:** o campo sugere os jogadores cadastrados (digite para escolher; também aceita texto
  livre). Se o time não tem responsável, entra automaticamente o representante; ao definir um
  representante em Gestão → Times, ele já vira o responsável se o campo estiver vazio.
- **Representante vale na hora:** quando o admin escolhe o representante em Gestão → Times, ele passa a ter acesso
  imediato (aba Solicitações do time, aprovar/recusar, Editar time), sem aceitar nada e mesmo com o cadastro
  incompleto ou o termo pendente (isso só bloqueia a carteirinha, os jogos e o time dele como jogador). Quem
  deixa de ser representante perde o acesso na hora. **O representante também vira membro do time que lidera**
  (aprovado automaticamente, e o pedido pendente dele, se houver, é aprovado), a menos que já seja membro de
  outro time; nesse caso ele continua no outro time, mas aparece no perfil do time que lidera com a etiqueta
  "Representante" e conta na lista de membros.
- **Quem edita:** o admin edita tudo (inclusive o nome do time); o representante edita só o perfil do
  próprio time. A logo é **recortada** (quadrado) e reduzida (até 192 px, ~10–40 KB) e guardada no Firestore. Ao escolher o arquivo abre a janela de **recorte**: com o zoom no mínimo aparece a imagem inteira (as sobras ficam transparentes) e, aumentando o zoom e arrastando, recorta só a parte que interessa. O PNG com fundo transparente continua transparente. O mesmo recorte vale para a **logo/foto da loja parceira** (admin e lojista).
- **Links seguros:** só são aceitos endereços http/https (ou @usuário/número); `javascript:`, `data:`
  e similares são recusados.
- **Membros** são os jogadores com o time aprovado pelo representante. A lista vem do cartão público
  (nome e foto), que agora guarda o `timeId` do time aprovado. Quem já era membro antes desta versão
  aparece na lista no próximo login. **Mudança de privacidade:** listar todos os cartões públicos agora
  exige estar logado; abrir **um** cartão pelo QR continua sem login.

## Check-in por QR (dia do jogo)

Disponível em **Gestão → Check-in por QR** para admin, tesoureiro e organizador.

1. Escolha o jogo (por padrão vem o mais próximo de hoje).
2. Toque em "Ligar câmera e ler QR" e aponte para o QR da carteirinha do jogador (no celular
   dele ou impressa). Se a câmera não funcionar, cole o link/código no campo ao lado ou use
   "Fazer check-in" na lista de inscritos.
3. Aparecem foto, nome, situação da mensalidade e saldo. Confira a foto e o nome com a pessoa e
   toque em **Debitar X créditos e confirmar presença** (ou **Recebi em dinheiro**, quando o saldo
   não cobre). O débito, o extrato e a presença são gravados juntos, uma única vez por jogador.
4. A lista de inscritos (a do check-in e a da gestão de jogos também) fica **na ordem de inscrição**, não em ordem alfabética, e mostra quem já está presente e como pagou.
5. **Convidado (quem não é associado ou não tem cadastro):** o botão **"Inscrever convidado (não é associado)"**, logo abaixo da leitura do QR,
   serve para quem vai jogar **só aquele jogo**. Basta digitar o **nome** e tocar em **"Recebi R$ X em dinheiro e confirmar presença"**: o valor
   é o do jogo e o pagamento é **obrigatoriamente em dinheiro** (o convidado não tem carteira, então não existe a opção de créditos). Vale
   para admin, tesoureiro **e organizador**.
   - **O que o convidado é:** uma inscrição **já com presença confirmada** (id `<jogo>_convidado_<código>`, com `convidado: true`). **Não** cria
     conta, carteirinha, carteira, créditos, conquistas nem ranking. **Conta** como inscrito do jogo (ocupa uma vaga; se o jogo já estiver
     lotado o app avisa e inscreve mesmo assim), entra na **lista do WhatsApp** ("Fulano - convidado"), na **lista de inscritos** da aba Jogos
     (marcado "convidado"), no **sorteio de times** (peso 1; dá para desmarcar) e no **caixa** como "Jogos pagos em dinheiro".
   - **Errou?** Na lista do check-in aparece **"retirar"** ao lado do convidado: a inscrição some, a vaga volta e o dinheiro sai do caixa. O
     organizador só retira o convidado que **ele mesmo** lançou; admin e tesoureiro retiram qualquer um. Cada inscrição e cada retirada ficam no
     **Histórico de ações** (ação "Convidado").
   - **Regras do banco:** o organizador só cria a inscrição se ela vier **presente, paga em dinheiro, sem créditos, com `convidado: true`, id
     de convidado e a hora do servidor**, assinada por ele, e **no mesmo lote em que o contador de inscritos do jogo sobe 1**; não consegue
     editar o convidado depois, nem apagar a presença de um associado. O app **não guarda telefone** do convidado de propósito: as presenças
     são legíveis por todos os associados e o número vazaria.
   - **Limite:** o convidado lançado pela organização não passa pelo termo de responsabilidade; confirme com o jogador no campo, como já é
     feito com quem joga por convite. O convidado que se inscreve pelo link marca o aceite do termo na própria página.
6. **Convidado se inscreve sozinho, sem cadastro:** usa o **mesmo link do jogo** (`/jogos?jogo=<id>`). Aberto **com login**, ele leva à inscrição
   de associado; **sem login**, mostra "Entrar na minha conta" e, abaixo, a inscrição de convidado. O link sai na **lista do WhatsApp**, no
   botão **"Enviar o link para o convidado se inscrever"** (check-in) e em **"Convidar alguém que não é associado"** (aba Jogos). A pessoa
   informa o nome e aceita o termo de responsabilidade. **Não paga na inscrição:** a página avisa que o pagamento é no dia, no check-in, para
   não haver reembolso se o jogo for cancelado.
   - Ela entra como **inscrita** (ou na lista de espera, se lotou). No campo, a organização mostra o **"QR Pix"** (ou recebe em dinheiro) e toca
     em **"Recebi R$ X"** na lista do check-in, o que confirma a presença e lança no caixa; **"retirar"** tira quem não apareceu. Convidado **na lista de espera** é
     chamado (ou retirado) por admin/tesoureiro em Gestão → Jogos, e precisa ser avisado por quem o convidou.
   - **Sem conta nem telefone:** fica só o nome. O aparelho lembra que a pessoa já se inscreveu; em outro aparelho não dá para consultar.
   - **Contra abuso:** as regras só deixam criar inscrição pendente, em jogo aberto, junto com o contador, com no máximo **40 convidados
     pelo link por jogo** (retirar um não libera a cota). Não há CAPTCHA: se alguém encher a lista com nomes falsos, retire-os pelo
     check-in; o Firebase App Check é o próximo passo se isso acontecer.

### QR Pix do jogo

**Ninguém paga antes do dia do jogo**, nem associado nem convidado: se o jogo for cancelado, não há reembolso a fazer. No check-in, a organização
toca em **"QR Pix"** ao lado do nome (também em Gestão → Jogos) e mostra na tela o QR Code com o **valor do jogo**. Usa a chave configurada em
**Mensalidade por Pix**. O app **não confirma o Pix sozinho**: a organização confere o comprovante e confirma no check-in.

O QR da carteirinha é público (é o mesmo link de verificação dos parceiros). Por isso o app
mostra a foto e o nome para conferência visual antes de cobrar. A câmera exige HTTPS (o site
publicado já é).

## Cargo de organizador

O admin delega em **Gestão → Cargos**.

- **Faz:** criar jogos, editar nome/data e os valores cobrados (em dinheiro e em créditos),
  abrir/encerrar inscrições, ver quem está inscrito e fazer o **check-in por QR** no dia do jogo
  (marca presença e debita os créditos, ou registra que recebeu em dinheiro). Vê o saldo da pessoa
  no momento do check-in.
- **Não faz:** inscrever ou cancelar associados (só inscreve, confirma e retira o **convidado**, veja "Check-in por QR"), ajustar saldo, confirmar pagamentos Pix, ver o
  extrato, alterar a chave Pix, ver dados pessoais, apagar jogos nem alterar cargos.
- Alterar o valor de um jogo vale para as próximas inscrições; quem já se inscreveu mantém o que
  foi cobrado.

## Histórico de ações da diretoria (Admin → Histórico de ações)

Tela só do **admin** com o que a diretoria fez pelo app: **quem fez, o quê e quando**. Cada registro tem a ação (Baixa de Pix, Baixa estornada, Cobrança cancelada, Chave Pix, Ajuste de créditos, Ajuste desfeito, Caixa, Prestação de contas, Jogador excluído, Conta excluída, Dados resetados, Ficha editada, Cargo, Conquista concedida/removida, Representante de time, Jogo excluído, Jogo cancelado, Inscrição removida, Convidado), uma frase pronta ("Deu baixa no Pix de R$ 15,00 de Fulano (pago em 06/10/2026; +30 créditos)"), o autor e, quando há, o jogador atingido.

- **Filtros:** por grupo (Dinheiro, Pessoas, Jogos), por quem fez, por mês e busca por nome ou texto. Mostra os 100 mais recentes e carrega mais sob demanda.
- **Quando o registro é gravado:** nas ações que já são um lote (baixa, estorno, ajuste, desfazer, conquista, remover inscrição, excluir jogo, excluir jogador, excluir a própria conta, caixa) o registro vai **no mesmo lote**: não existe a ação sem o registro. Nas demais (cancelar cobrança, mudar a chave Pix, cargos, editar ficha, resetar dados, representante de time) ele é gravado logo depois.
- **Regras do banco:** só o admin lê; admin e tesoureiro gravam, cada um **só em seu nome** e com a **hora do servidor**; o jogador só grava o registro da própria conta excluída; **ninguém edita nem apaga** um registro.
- **Limite honesto:** é o histórico do que o **app** faz. Quem mexer direto no console do Firebase (ou com um script) não aparece aqui.
- A mudança da **chave Pix** guarda a chave antiga e a nova, para rastrear qualquer troca.

## Caixa da associação e prestação de contas (Admin → Caixa)

> **Dinheiro dos jogos:** o valor pago em dinheiro fica gravado na inscrição (`valorPago`), no check-in e no convidado, e é esse valor que entra no caixa. Mudar o preço do jogo depois **não reescreve** o que já foi recebido (inscrições antigas, sem `valorPago`, valem o preço atual do jogo). O valor digitado entende `1.250` como mil duzentos e cinquenta e recusa sinal de menos.

Para **admin e tesoureiro**. Mostra, por mês (ou todo o período): **entradas, saídas, saldo do mês e saldo do caixa**, o movimento, os totais **por categoria** e os últimos meses. Dá para **exportar em CSV**.

- **Entram sozinhas** (não se lançam à mão, e não podem ser lançadas de novo por engano): as **mensalidades por Pix** (baixas confirmadas, já sem as estornadas, pelo dia do pagamento) e o que foi **pago em dinheiro no check-in dos jogos** (valor do jogo × presença em dinheiro).
- **Lançamentos à mão:** entradas (saldo inicial, doação, patrocínio, venda...) e saídas (campo, material, premiação, alimentação, manutenção, taxas...), com valor, data, categoria (ou uma nova, digitada) e descrição opcional. O valor aceita "1.250,00" ou "1250.5". Cada lançamento guarda quem o criou e, se mudou, quem editou. **Editar e excluir** ficam registrados no Histórico de ações com o valor antigo e o novo.
- **Saldo inicial:** lance como uma **entrada** da categoria "Saldo inicial", na data em que o caixa começa a valer.
- **Prestação de contas aos associados:** o botão **"Publicar <mês>"** grava só os **totais do mês e por categoria** (nunca os lançamentos um a um) e o associado vê no fim da página **Histórico** (seção "Prestação de contas da associação"; antes ficava numa aba do Ranking). "Atualizar com os números de agora" refaz a publicação; "Retirar" tira da vista. Só vai ao ar o que a diretoria publica.
- **Regras do banco:** a coleção `caixa` só é lida e gravada por admin e tesoureiro (valor positivo e limitado, data no formato certo, categoria e descrição com tamanho máximo, autor e hora do servidor); `prestacaoContas` é lida por todos os logados e gravada por admin e tesoureiro (um documento por mês, só totais).

## Ranking de presença e estatísticas (menu Ranking)

Para **todos os associados**:

- **Jogadores:** ranking de presenças no período, com **Jogos** ou **Noturnos**; os 3 primeiros ganham ouro, prata e bronze; quem empata fica na mesma posição; "Você está em Nº lugar" destaca a pessoa.
- **Períodos:** todo o período, um ano ou um mês (só aparecem os que têm jogos). Começa no ano atual.
- **Estatísticas:** jogos realizados, presenças, média de presentes por jogo, jogos noturnos e o mais assíduo.
- **Times:** soma das presenças dos jogadores de cada time (pelo time de hoje de cada um).
- **Presença por jogo:** barras com os últimos jogos do período.
- **Conquistas:** grade com todas as conquistas e a porcentagem de associados que tem cada uma (sem o número de pessoas). Tocar numa abre um pop-up com a insígnia animada, a descrição e a porcentagem. A animação conta com o formato dos ícones (desenho dentro de um único `<g clip-path>`), conferido em `lib/insignia.test.ts`.
- **Como funciona (e o custo):** o ranking é **um único documento** (`ranking/presencas`), montado por quem pode ler as presenças (admin, tesoureiro e organizador) a partir dos check-ins; o associado lê **só esse documento** (uma leitura), em vez de todas as presenças de todo mundo, o que protege a cota gratuita do Firebase. Só entram jogadores que ainda têm cadastro. Ele se atualiza sozinho **quando a equipe abre o Ranking** (se tem mais de 30 minutos) e **90 segundos depois do último check-in** (ou ao sair da tela de check-in); há também o botão **"Atualizar agora"** para a equipe. Os associados veem a hora da última atualização. Se a cota um dia apertar (milhares de presenças), a montagem pode passar a ser incremental.
- Aparecem **nome, time e contagem de jogos**; nada de pagamento.
- **Custo de leituras:** cada montagem relê só as presenças dos **2 últimos meses** e aproveita o resto do documento já salvo (meses fechados não mudam); sem isso, cada rodada de check-ins leria todas as presenças da história e, depois de uns 2 ou 3 anos, estouraria a cota gratuita de 50 mil leituras por dia. O botão **Atualizar** do Ranking relê tudo (para acertar um jogo antigo editado ou apagado).

## Adicionar o jogo ao calendário

Em **Jogos**, cada jogo que ainda não passou tem **"Lembrete no calendário"** com dois atalhos: **Google Agenda** (abre o evento já preenchido) e **iPhone / Outlook (.ics)** (baixa o arquivo; no iPhone e no Android o sistema oferece adicionar ao calendário). O evento leva nome, data, horário, local, valor, o mapa e o **link de volta para o jogo no app**. O lembrete é do próprio calendário do celular, então **funciona com o app fechado**: o .ics já traz avisos **1 dia** e **2 horas** antes (jogo sem horário vira evento de dia inteiro, com aviso na manhã do dia anterior). Duração presumida: 4 horas. O horário é o de Brasília (UTC−3; o Brasil não tem horário de verão desde 2019).

## Carteirinha em tela cheia (celular)

No celular, **tocar na carteirinha** da tela principal abre a frente dela **ocupando a tela toda, deitada**, para o parceiro ler o QR code. No computador o clique não faz nada.

- **Android (Chrome):** pede ao navegador a **tela cheia** e a **trava em paisagem** (a trava só vale em tela cheia). O gesto "voltar" e a tecla Esc saem da tela cheia e fecham a carteirinha.
- **iPhone (Safari):** o navegador não oferece tela cheia para páginas nem trava de rotação, então a carteirinha cobre a tela do app e, **se o celular está em pé, é girada 90°** por CSS (basta virar o aparelho para ler); se o celular já está deitado, aparece normal. Ela acompanha a rotação do aparelho.
- **Fundo branco e o maior tamanho possível** (a frente é reduzida ou ampliada para caber, com uma pequena margem), o que deixa o QR code com cerca de **2 vezes** o tamanho que tem na tela principal.
- **Tela ligada:** enquanto a carteirinha está aberta, o app usa o "wake lock" para a tela não apagar (onde o aparelho suporta).
- **Brilho:** **um site não consegue mudar o brilho do aparelho** (nenhum navegador permite isso). Por isso o app só **lembra** o usuário, no rodapé da tela cheia ("Aumente o brilho do celular para o leitor ler o QR code melhor"). Mexer no brilho de verdade só seria possível com um aplicativo nativo (por exemplo, empacotando o app com Capacitor).
- Botão **Fechar** no canto da tela (fora da parte girada). O código está em `src/components/CarteirinhaTelaCheia.tsx` e `src/lib/telaCheia.ts`.

## Sorteio de times com peso (Gestão → Sorteio de times)

Para **admin, tesoureiro e organizador**. Sorteia os jogadores **presentes** num jogo (quem fez check-in) em **times equilibrados pelo peso** de cada um:

- **Peso:** escala de **10 níveis, de 0 a 9**: **0 = Highlander** (abaixo do novato), **1 = novato**, 2 = iniciante, 3 = intermediário, 4 = experiente, **5 = veterano** e, **acima do veterano, só 4 níveis: 6, 7, 8 e 9**. Sem peso definido, vale 1. (A escala chegou a ir de 1 a 10; ao criar o Highlander ela passou para 0 a 9, e os pesos 10 que já existiam viraram 9.) **Só o admin define** (em **Administração → Pesos do sorteio**, ou direto na lista do sorteio): o banco recusa a gravação de qualquer outro cargo, o jogador não vê nem o próprio peso, e cada mudança vai para o Histórico de ações ("de 1 (Novato) para 5 (Veterano)").
- **Equilíbrio:** o sorteio faz centenas de divisões ao acaso, mantém o **número de jogadores de cada time com diferença de no máximo 1** e escolhe, entre as mais equilibradas (diferença de soma de pesos até 1 ponto acima da melhor), uma **ao acaso**: justo, mas imprevisível; "Sortear de novo" dá outro resultado. Testado com vários cenários (22 jogadores, veteranos × novatos, um craque entre novatos...): a diferença de pesos fica no mínimo possível.
- **Opções:** de 2 a 8 times, **nomes editáveis** (padrão Azul, Vermelho, Verde...), e dá para **tirar do sorteio** quem está presente mas não joga (árbitro, convidado).
- **Resultado:** cada time mostra os jogadores com o peso, o total e a **diferença entre o time mais forte e o mais fraco**. Fica gravado por jogo (`sorteios/<jogo>`, **sem os pesos**) como **rascunho** que só a diretoria vê.
- **Publicar:** o botão **"Publicar aos jogadores"** mostra o resultado na página **Jogos** ("Times sorteados" e **"Você está no time X"**, só nomes, nunca pesos); dá para retirar da vista. Sortear de novo depois de publicado pede confirmação e tira o resultado da vista até publicar o novo.
- **Compartilhar:** **Copiar texto** e **Enviar no WhatsApp** (lista dos times, sem pesos).
- No **Check-in**, quando há 2 ou mais presentes aparece o atalho "Sortear os times dos N presentes".
- **Regras do banco:** `pesos/<jogador>` (lê quem conduz o sorteio; grava só o admin, peso inteiro de 0 a 9, assinado e com a hora do servidor) e `sorteios/<jogo>` (a diretoria lê e grava; os jogadores só leem depois de publicado; de 2 a 8 times; sem campos extras, como pesos). O organizador também registra o sorteio no histórico de ações.

## Check-in de jogos (Gestão → Check-in) e lista de inscritos

- **Check-in** (admin, tesoureiro e organizador), em **Gestão → Jogos → Check-in por QR**: escolher o jogo, **ler o QR** da carteirinha (câmera) ou colar o código, ou tocar em "Fazer check-in" na **lista de inscritos**, e então **debitar os créditos** (o app confere o saldo) ou registrar que recebeu em **dinheiro**. As regras do banco permitem que organizador, tesoureiro e admin façam o check-in com débito (no organizador, amarrado ao jogo, ao saldo exato e à presença no mesmo lote). Quem chegou **sem inscrição** (ou está na lista de espera) pode ser **inscrito e ter a presença confirmada na hora** por **admin e tesoureiro**, debitando créditos ou em dinheiro; o organizador só confirma os inscritos e é avisado de que precisa de um admin ou tesoureiro nesse caso. Cada check-in atualiza o ranking de presença. (O painel chegou a ficar na tela inicial, mas foi retirado: a tela inicial é a carteirinha. O painel é um componente reutilizável, `src/components/PainelCheckin.tsx`.)
- **Lista de inscritos na aba Jogos (todos os associados):** cada jogo tem o link **"Ver lista de inscritos (N)"**, que abre a lista **na ordem em que cada um se inscreveu** (quem entrou primeiro aparece primeiro, a mesma ordem da lista do WhatsApp; a numeração segue essa ordem) com o **time** de cada um, o selo **presente** de quem já fez check-in e o seu nome destacado ("você"); mostra também quantos estão na lista de espera, **sem os nomes** da espera. A lista só é lida quando a pessoa abre (poucas leituras), e o time vem do cartão público, baixado uma vez por visita. As regras do banco deixam qualquer jogador logado ler as inscrições **ativas** e as **presenças** (a consulta precisa filtrar por status); a **lista de espera e as inscrições removidas continuam privadas** (só a diretoria e o próprio jogador leem).
- **Enviar a lista no WhatsApp (quem se inscreve):** logo **depois de se inscrever** num jogo, o cartão do jogo mostra "Inscrição feita! Avise o pessoal no WhatsApp:" com o botão **Enviar a lista no WhatsApp**; quem já está inscrito continua vendo o link no cartão. Ele abre o WhatsApp com o **mesmo texto da lista que a diretoria envia** (nome do jogo, local, data, chegada, valores, "Lista de operadores" com **nome e time** na ordem de inscrição, e "Se inscreva pelo link" apontando direto para o jogo) e a pessoa escolhe o grupo. A lista é montada antes do toque (com os inscritos de agora), para o navegador não bloquear; a lista de espera não entra, porque os jogadores não a leem.

## Aniversário do associado: parabéns e 10 créditos

No **dia do aniversário** (data de nascimento do cadastro), o associado vê logo abaixo do menu, em qualquer tela, um **aviso em destaque** (borda dourada) com **"Feliz aniversário, <nome>!"** e uma mensagem de parabéns bem-humorada com tema de airsoft ("... ao contrário do seu hop-up, você continua bem calibrado", "hoje você tem imunidade total: ninguém pode gritar 'tá morto!'"...). São 12 mensagens; a do dia é fixa para a pessoa naquele ano (não muda a cada abertura) e muda de um ano para o outro. As mensagens estão em `src/lib/aniversario.ts`.

- **Os 10 créditos só entram se a pessoa tocar em "Lido"** no aviso. Antes disso nada é creditado; o aviso fica até ela tocar (em qualquer tela do app) ou até a virada do dia.
- **Depois do "Lido":** o aviso some do topo e a **tela inicial (a carteirinha)** passa a mostrar, até o fim do dia, o destaque "Feliz aniversário" com a mensagem e "✅ 10 créditos de presente já estão na sua carteira". O lançamento aparece no **extrato** como "Bônus — Feliz aniversário! Presente da AACN".
- **Uma vez por ano:** o recebimento fica em `aniversarios/{uid}_{ano}`. Quem toca em "Lido" de novo, ou abre o app em outro aparelho, não recebe duas vezes.
- **Fuso e dia:** vale o dia **em Brasília (UTC-3)**, não o relógio do aparelho. Quem nasceu em **29/02** comemora em **28/02** nos anos sem 29/02. Se a pessoa não abrir o app naquele dia, não há bônus (o dia passa).
- **Regras do banco (nada depende do app estar certo):** o jogador só cria o registro do ano se, pelo horário do servidor em Brasília, **hoje é o aniversário da data de nascimento do cadastro**, com o ano certo, o valor exato (10) e a hora do servidor; a carteira só soma os 10 no **mesmo lote** em que nasce esse registro (que não se repete), e o lançamento do extrato é amarrado a ele. O registro não se edita; só o admin apaga (o reset do extrato de um jogador e a exclusão do cadastro também apagam). Admin e tesoureiro leem; cada jogador lê só o seu.
- **Data de nascimento travada:** para o bônus não valer em qualquer dia (bastaria trocar a data), o jogador **só preenche a data de nascimento uma vez**. Depois de informada, o campo em "Meus dados" fica bloqueado ("Para corrigir a data de nascimento, fale com a diretoria") e quem corrige é o **admin**, na ficha do jogador. Cadastros antigos que estão sem data continuam podendo preencher. Isso também impede um menor de idade de trocar a data para fugir da autorização do responsável.
- **Conta com mais de 30 dias:** o bônus só vale para quem se cadastrou há mais de 30 dias (regra do banco `contaComMaisDe30Dias`); senão bastaria preencher a data de nascimento com o dia de hoje para ganhar 10 créditos no cadastro. O aviso nem aparece para conta nova.
- **Limite honesto:** o app não envia notificação (push) de aniversário; o aviso aparece quando a pessoa abre o app naquele dia.

## Animações

Ficam todas no bloco "Animações" de `src/index.css` (só CSS, sem biblioteca) e desligam na impressão e para quem ativou "reduzir movimento" no aparelho.

- Toda página entra com os blocos em sequência (`<main class="pagina">` no `App.tsx`). Numa lista ou grade nova, a classe `escalonado` faz os itens entrarem um por um.
- A carteirinha gira ao abrir a tela inicial, recebe um reflexo e, com mouse, inclina na direção do ponteiro. No celular ela faz paralaxe com os sensores de movimento (`src/lib/paralaxe.ts`); no iPhone aparece antes o botão **Ativar efeito 3D**, porque o Safari só libera o sensor depois de um toque. Na tela cheia o efeito fica desligado, para o QR ficar parado.
- Janelas usam a classe `modal`; avisos abaixo do menu, `desce`; barras de gráfico, `barra`.
- O saldo de créditos corre do valor antigo até o novo (`src/lib/useContagem.ts`).
- As entradas usam `animation-fill-mode: backwards` de propósito: um `transform` que sobrasse depois da animação prenderia os modais `fixed` dentro da página.

## Segurança e desempenho do site (revisão geral)

- **Cabeçalhos** no Hosting: `X-Frame-Options: DENY` (o app não abre dentro de quadro de outro site), `X-Content-Type-Options: nosniff` e `Referrer-Policy: strict-origin-when-cross-origin`.
- **Cobrança Pix:** as regras só aceitam a cobrança do jogador com o **valor da mensalidade** (`config/pix`) e só com os campos esperados; antes ele escolhia o valor, e a baixa gerava créditos e caixa a partir dele.
- **Hora da inscrição:** é a do servidor (a ordem da lista e da espera não se fura com uma data inventada).
- **Cartão público:** nome, time e insígnias precisam ser os do cadastro quando mudam (o admin acerta qualquer coisa).
- **Saldo de créditos:** os lançamentos somam com `increment` (o servidor soma sobre o saldo de agora): duas operações ao mesmo tempo, como a baixa de um Pix e o resgate de uma conquista, não perdem créditos.
- **Cadastro:** se a internet cair depois do cadastro criado, a conta **não** é apagada (antes a conta de acesso sumia e o CPF ficava preso); o cartão público é refeito quando o app abre.
- **Trocar a chave Pix** e o registro no histórico de ações vão no mesmo lote.
- **Leituras do banco:** as telas de admin leem só as inscrições dos jogos recentes (Gerenciar jogos: últimos 45 dias e futuros; Painel: os 6 últimos), o ranking relê só os últimos meses e os associados baixam só os 50 avisos mais recentes. Ainda leem a coleção inteira, por serem telas só da diretoria e de uso raro, os **pagamentos** (Painel, Pagamentos, Caixa) e os cadastros (Jogadores, Cargos).
- **Telas de admin** carregam sob demanda (`React.lazy`); o ganho no primeiro carregamento é pequeno (uns 30 KB comprimidos), porque o peso está no Firebase e no React.

## Testes das funções do app (npm test)

`npm test` roda o **vitest** sobre as contas que mexem com dinheiro, datas e sorteio, sem precisar de internet nem de login: Pix "copia e cola" (CRC e tamanho dos campos), vencimento da mensalidade, sequência de 12 meses, leitura de valores do caixa, entradas automáticas do caixa, aniversário (fuso e 29/02), ordem de inscrição, lista do WhatsApp, sorteio de times por peso, ranking, links de redes e CPF. Os testes ficam ao lado do código (`src/lib/*.test.ts`); quem importa o Firebase usa `vi.mock('../firebase')`. As regras do banco continuam com o teste abaixo (`npm run test:regras`).

## Testes das regras do Firestore

As regras são verificadas contra o Firebase com a API de testes de regras, caso a caso (o que organizador, tesoureiro, admin e
jogador podem e não podem fazer). O executor está **no repositório**: `npm run test:regras` (ou `node scripts/testar-regras.cjs`) (precisa do
`firebase-tools` global e de `firebase login`; não grava nada no banco). Hoje tem **332 casos**, cobrindo as regras criadas
a partir da baixa com log: baixa/estorno, desfazer ajuste, histórico de ações, caixa, prestação de contas, ranking, leitura de
avisos, foto obrigatória (cadastro e inscrição em jogo), pesos, sorteio de times, a lista de inscritos, a sequência de mensalidades, o fim do Assíduo, o convidado do check-in, o bônus de aniversário (inclusive o fuso de Brasília e o 29/02), o jogo cancelado, a cobrança Pix com o valor da mensalidade, a hora do servidor na inscrição, o cartão e a foto públicos e o valor pago em dinheiro. **Limite:** a API de testes não representa datas gravadas no banco, então a regra dos 30 dias de conta (que compara a data de criação) só é conferida na compilação das regras; os demais casos de data usam a hora da requisição. `RULES=outro.rules node scripts/testar-regras.cjs`
testa uma versão alterada das regras (serve para conferir que um teste realmente "pega" uma falha). **Observação:** a bateria
anterior (578 casos, que também cobria as regras mais antigas: organizador, check-in, CPF, times, parceiros, conquistas...) ficava
numa pasta temporária e foi perdida; os casos de regras antigas precisam ser recriados aqui aos poucos, e toda regra nova deve entrar
nesse arquivo.

## Ícones do app

Os ícones em `public/pwa-192x192.png`, `public/pwa-512x512.png`,
`public/apple-touch-icon.png` e `public/favicon.svg` são placeholders sólidos
gerados por `scripts/gen-icons.cjs`. Troque pelos arquivos da logo oficial da
AACN quando disponíveis (mesmos nomes de arquivo, mesmas dimensões).

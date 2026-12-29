# Dá e Sobra

Antes chamado de Assessor a Dois; o repositório, a stack e o endereço continuam os mesmos.

Assessor financeiro para casais no WhatsApp. O casal conta os gastos por texto, áudio ou foto; o sistema organiza, avisa, sugere e mostra tudo num painel.

Node 22 sem dependências, banco SQLite embutido, uma imagem só (amd64 e arm64). Mesmo padrão do WTA Forms.


## Método Riqueza a Dois

O material do produto está dentro do sistema, com as mesmas contas da planilha:

- **Reunião semanal** guiada no WhatsApp (mande `reunião`) e no painel: olhar para trás, planejar, fechar com nota de paz.
- **Limite da semana**: (renda − dízimo − contas fixas) ÷ semanas do mês − o que os sonhos pedem por semana. Contas fixas e parcelas não contam.
- **Combinados do Casal**, 109 perguntas, situações difíceis, mural dos sonhos com foto, 100 depósitos, mapa de dívidas, Nosso Ano e 7 dias.
- Textos em `server/conteudo.js`; contas em `server/metodo.js`.
- Em **/admin → Produto e e-mail**: links da aula ao vivo, da consultoria e do material, e se o conteúdo de fé começa ligado para casais novos.


## Conselho, planilha e convite de patrimônio

- **Conselho:** no dia da reunião, cada um recebe o relatório da semana comparado com a anterior, o que deu certo e um conselho com número. Quem responde `topo` transforma o conselho em meta, acompanhada a cada gasto.
- **Planilha:** `planilha` no WhatsApp ou **Relatório → Baixar planilha**. É montada na hora, com tudo o que já foi anotado.
- **Convite de patrimônio:** configure em **/admin → Interessados**. Sai no fechamento do mês, só com sobra e sem dívida com juros. O contato só é passado com autorização da pessoa.

## Rendas, moeda estrangeira e lembrete diário

- **Várias rendas:** cada fonte é uma renda separada e elas somam. Mesmo nome com outro valor nunca substitui sozinho: o assessor pergunta se é outra renda ou o novo valor.
- **Dólar e euro:** viram reais pela cotação do Banco Central (`olinda.bcb.gov.br`), atualizada sozinha. Sem cotação, o assessor pergunta quanto dá em reais.
- **Lembrete de todo dia:** 19h por padrão, para toda pessoa com acesso ativo. De manhã, às 8h, uma mensagem com as contas, quanto dá para gastar e uma dica. `parar lembretes` vale só para quem pediu. Em **/admin → Casais** há o horário do último aviso e o botão **Mandar lembrete agora**.
- **Editar:** `era 115`, `soma 15 no mercado`, `editar` no WhatsApp, ou o lápis no painel.

## Contatos, convite e entradas repetidas

- **Quem chama sem cadastro** recebe a apresentação, tira dúvidas (regras primeiro, IA depois) e é convidado a começar. Teste grátis, página de venda e resposta de preço em **/admin → Contatos**. No máximo 12 respostas por dia por número.
- **Novo usuário:** a primeira pergunta é com quem divide as contas. O número é conferido na Evolution (`/chat/whatsappNumbers`) e a pessoa recebe a explicação. Ela só entra na conta depois de responder sim. São até duas pessoas por conta.
- **Entradas:** "Ver de onde vem" no painel ou `entradas` no WhatsApp. O extrato liga a renda prevista e deixa de fora transferências entre os dois. O que parece repetido é perguntado, nunca apagado sozinho.

## Renda, dólar, saldos e ajuda

- **Renda é só o que a pessoa diz.** Do extrato entram apenas gastos. Entradas, pagamento de fatura e aplicação ficam de fora, com aviso. O que já tinha vindo de extrato foi para "Fora da conta" (coluna `fora`), visível em **Entradas** e reversível.
- **Dólar no extrato ou na fatura:** ficam guardados o valor em dólar, a cotação e o valor em reais. O que conta no mês é o valor em reais.
- **Saldos e investimentos:** `tenho 15 mil investidos no Nubank`. Ficam em **Relatório › O que vocês têm** e não somam na renda.
- **Sonhos:** o valor gravado tem de ser um dos que a pessoa disse; se não for, o assessor pergunta. Para mudar: `a viagem custa 5000`.
- **Dúvidas:** `server/duvidas.js` responde no WhatsApp e na tela **Ajuda**, e serve de manual para a IA.

## Ritmo dos avisos

- Quem escolhe 8h recebe entre 8h e 9h, num minuto sorteado por pessoa e por dia. Com muita gente no mesmo horário, a faixa cresce até 3 horas e nunca passa das 23h.
- Os avisos saem um de cada vez, com intervalo sorteado em torno de `aviso_intervalo` (40 s, em **/admin → WhatsApp**) e uma pausa maior a cada 12 a 20 mensagens. Respostas a quem conversa saem na hora.
- Três falhas seguidas param os avisos por 10 minutos e ficam registradas.
- Os textos giram por partes, por pessoa e por dia (`server/habito.js`). Quem está há 5 dias sem escrever vê como parar.
- Quem não escreve há 7 dias recebe a cada 3 dias; depois de 21 dias, a cada 7; de 45, a cada 15; de 90, a cada 30. Nesses dias a mensagem explica a mudança e pergunta: todo dia, uma vez por semana ou parar. Voltou a escrever, volta ao normal.
- `parar avisos` desliga todos os avisos daquela pessoa; `parar lembretes`, só os de todo dia; `uma vez por semana` e `voltar avisos` mudam a escolha. Avisos de contas a vencer continuam até a pessoa pedir para parar.

## Um anota, o outro fica sabendo

- `server/novidades.js`: 3 minutos depois da última anotação, a outra pessoa recebe uma mensagem com tudo o que veio seguido. Entre uma e outra, no mínimo 15 minutos; em dia cheio, uma por hora. Entre 22h e 8h, espera a manhã.
- Gasto particular nunca vira aviso. Corrigir ou desfazer antes de sair vale.
- Cada pessoa escolhe: na hora, uma vez por dia ou não receber (`novidades`, `novidades uma vez por dia`, `parar novidades`, ou **Ajustes**). `parar avisos` também desliga.

## Cartões, planejamento, Nós dois e documentos

- `server/cartoes.js`: a compra entra no cartão pela forma de pagamento (`lancamentos.forma` igual ao nome do cartão). A fatura é identificada pelo mês em que vence; compra no dia do fechamento cai na próxima. Pagar a fatura não lança gasto. Faturas que venceram antes do cadastro do cartão não viram cobrança.
- `server/planejar.js`: margem pelo mês e pelo saldo da conta, simulador de compra, próximos 12 meses, divisão e reserva. Tudo calculado, sem IA. O gasto do dia a dia é a média dos três últimos meses fechados.
- `server/nos.js`: 109 cartas, encontro do mês (celebrar, conversar, decidir, acompanhar) e recados. Resposta às cartas não é gravada.
- `server/conta.js`: pedidos com protocolo, convite por e-mail (o WhatsApp é confirmado por código) e revisão de extrato OFX/CSV.
- `server/termos.js`: termos, privacidade, cancelamento e uso de IA. Editados em **/admin → Termos e documentos**. Só aparecem ao público depois de publicados; cada publicação é uma versão, com aceite registrado. São modelos: peça a revisão de um advogado.
- `server/paginas.js` e `public/venda/`: página de venda em `/conhecer`, ligada em **/admin → Página de venda**. As telas são do próprio sistema com dados de exemplo.
- Fontes: Host Grotesk e Newsreader (SIL Open Font License).

## Sininho do painel

- `server/sino.js`, tabela `notificacoes`, tela **Avisos** e o sino no alto de toda tela, com o número de avisos não vistos. Não depende do WhatsApp nem de quem parou os avisos.
- Conta a vencer, limite, gasto do dia e lembrete da noite nascem quando a pessoa abre o painel e somem quando deixam de valer. O que o par anota aparece na hora; o texto é montado na leitura, então correção vale e o que é particular não aparece.
- O painel aberto confere a cada 10 segundos (`/api/versao`, campo `avisos`). Com o painel fechado não há aviso no celular (isso exigiria notificação push).

## 1. Domínio
Crie o registro DNS: tipo **A**, nome **adois**, valor **147.15.59.177**. No Cloudflare, nuvem cinza até o certificado sair.

## 2. GitHub
1. Crie o repositório **assessor-a-dois** em github.com/gilsonalvesgwta. **Deixe privado**, se quiser: só a imagem precisa ser pública.
2. Envie os arquivos desta pasta para a branch `main` (inclusive `.github`).
3. Em **Actions**, espere "Testes e imagem" ficar verde.
4. Na primeira vez: `github.com/users/gilsonalvesgwta/packages/container/assessor-a-dois/settings` → **Change visibility → Public**.

## 3. Portainer
**Stacks → Add stack**, nome **adois**, cole `deploy/stack-portainer.yml` e preencha:

| Variável | Valor |
|---|---|
| `SEGREDO_APP` | resultado de `openssl rand -hex 32` (guarde uma cópia) |
| `ADMIN_EMAIL` | seu e-mail de login |
| `ADMIN_SENHA` | sua senha, com 8 caracteres ou mais |

Para atualizar depois: **Update the stack** com **Re-pull image** marcado.

## 4. Configurar em https://adois.wtatech.com.br/admin
1. **Produto e e-mail**: número do WhatsApp do assessor e nome do produto.
2. **WhatsApp**: endereço e chave da Evolution → Salvar → **Gerar QR code** → ler com o celular do número do assessor. Use um número só para isso.
3. **Inteligência artificial**: chave da OpenAI → Salvar → **Testar a IA**.
4. **Casais → Novo casal**: cadastre você, com o seu número, e teste.
5. **Vendas**: copie o endereço para o webhook do produto na Greenn e informe o ID do produto.

### API oficial da Meta
Em **WhatsApp**, escolha "API oficial da Meta" e preencha ID do número, token permanente e chave secreta do app. Cole o endereço e o token de verificação no app da Meta e assine o campo `messages`. Para avisos depois de 24 horas sem conversa, aprove um modelo de **utilidade** em português chamado `aviso_assessor`:

> Oi, {{1}}! Aviso do seu organizador financeiro: {{2}} Responda por aqui para ver os detalhes.

O app da Meta tem um webhook só por número/conta. Se for usar o mesmo app do CRM, configure o endereço deste sistema como webhook alternativo da conta (WABA) ou do número, sem trocar o do CRM.

## O que o sistema faz
- **Anotar**: texto, áudio, foto de cupom, comprovante, extrato ou fatura (PDF, foto, OFX, CSV). Vários gastos na mesma mensagem, parcelas, datas, correção ("era 45") e desfazer.
- **Pixel do Meta** (`server/pixel.js`, `public/venda/medir.js`): só na página de venda e só depois do aceite de cookies. Navegador e servidor usam o mesmo `event_id`. A compra é enviada pela Greenn, não por aqui.
- **Dólar e euro**: o valor dito em outra moeda vira reais pela cotação do Banco Central e guarda o original. Se a moeda não estiver clara, pergunta antes de anotar. _era em dólar_ corrige o último.
- **Casal**: convite por link, quem pagou o quê, divisão pela renda ou metade, gasto particular (o par vê o valor, nunca o detalhe), aviso de gasto lançado pelos dois.
- **Contas fixas**: mensais, semanais e anuais, aviso antes, no dia e depois.
- **Quanto ainda dá para gastar**: entradas menos gastos, contas, parcelas e sonhos, com valor por dia.
- **Sonhos**, **limites**, **lembretes**, **sugestões** com número e **pauta semanal** de 10 minutos.
- **Relatórios**: domingo, dia 1º, painel, PDF, planilha e e-mail.
- **Administração**: casais, conexão, IA e custo por casal, Greenn, e-mail, registros e cópia de segurança. O administrador não vê os lançamentos na tela.

## Segurança e dados
- Chaves e senhas cifradas no banco (AES-256). Cópia diária em `/data/copias`, 7 dias; baixe também pela Visão geral.
- Fotos e áudios não são guardados. Textos da conversa ficam 90 dias.
- O casal baixa ou apaga tudo sozinho em Ajustes.

## Testar no computador
`npm test` roda os testes. `npm run demo` abre um casal de exemplo em http://localhost:3000 (o link de entrada aparece no terminal).

## Gastos por pessoa, relatório em PDF e agenda

- **De quem é o gasto:** `meus gastos`, `gastos da minha esposa` (ou o nome), `nossos gastos`, `detalhe outros`, `lista tudo`. "E da minha esposa?" continua a pergunta anterior. Quando a resposta é de uma pessoa só, ela diz isso e mostra o total dos dois à parte.
- **Outros:** `aldemir é mercado` tira de Outros e ensina o nome. Nome vindo do extrato perde data, hora e CNPJ.
- **PDF:** `pdf`, `pdf de novembro`, `pdf dos meus gastos`. Sai pela fila do WhatsApp (`/message/sendMedia` na Evolution, `/media` e `document` na Meta). Se o envio falhar duas vezes, vai o link do painel. Gasto particular aparece só com o valor. Feito em `server/pdf.js` e `server/relatorio.js`, sem biblioteca; as fontes (licença OFL) estão em `server/fontes`.
- **Agenda:** `consulta no pediatra dia 5 às 14h`, `remarca a consulta para sexta 10h`, `cancela a consulta`, `agenda da semana`. Depois de marcar ou mudar, sempre pergunta do lembrete. Compromisso da família avisa todos; o individual, só a pessoa. Quem mandou `parar avisos` não recebe lembrete marcado por outro, e vê no painel. Não há compromisso que se repete.

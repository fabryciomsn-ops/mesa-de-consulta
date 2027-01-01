# Mesa de consulta

Aplicativo particular, instalável no celular, no tablet e no computador. O conteúdo fica cifrado em `app.enc` (AES-256-GCM, chave derivada da senha com PBKDF2) e só abre com a senha. Quem perde a senha não consegue recuperar o conteúdo a partir deste repositório.

## Colocar no ar

**Settings → Pages → Deploy from a branch → `main` e `/ (root)` → Save.** O endereço aparece nessa mesma tela em alguns minutos.

## Instalar

- **Android e computador (Chrome ou Edge):** abra o endereço, digite a senha e toque em **Instalar aplicativo**.
- **iPhone e iPad (Safari):** Compartilhar → **Adicionar à Tela de Início**. Abra pelo ícone e digite a senha.

## Atualizar

Com o Node 18 ou mais novo:

1. `node cifrar.mjs abrir` cria a pasta `app/`, que o Git ignora.
2. Edite `app/index.html` (telas), `app/dados/` (base) ou `app/fontes/` (textos de origem).
3. `node cifrar.mjs fechar` gera o `app.enc` novo.
4. Envie o `app.enc` para `main`. O site se atualiza sozinho.

Para mudar a senha: `node cifrar.mjs trocar`. Versões antigas continuam no histórico do Git e abrem com a senha antiga.

**Nunca** envie a pasta `app/` nem escreva a senha em arquivo, commit ou issue.

## Assistente com IA

A aba **Assistente** chama a função `assistente` no Supabase (código em `servidor/index.ts`), que guarda a chave da IA e pesquisa só nos sites médicos da lista. O código de acesso à função fica dentro do pacote cifrado (`app/dados/ia.json`), então só funciona para quem abriu com a senha. A função não grava o conteúdo das perguntas, só quantas houve no dia.

- Chave: segredo `ANTHROPIC_API_KEY` da função, no painel do Supabase. Nunca coloque a chave neste repositório.
- **Perguntar no Claude** abre o claude.ai com o caso escrito e usa o plano de quem abre. Não passa pelo servidor nem gasta crédito.
- **Responder aqui** gasta o crédito da chave. Limites: US$ 10 por mês e 20 perguntas por dia; para mudar, crie os segredos `TETO_MES_USD` e `LIMITE_DIA`.

## Nuvem

Modelos, fichas, locais, cabeçalho e foto são cifrados no aparelho e enviados à função `nuvem` no Supabase (`servidor/nuvem.ts`, tabela em `servidor/nuvem.sql`). O servidor guarda só texto cifrado e não tem a chave. Vale a mudança mais nova de cada item. Sem internet, tudo fica no aparelho e vai depois. Dados de pacientes não são enviados.

## Avisos no celular

O aplicativo monta os avisos (plantão, pagamento, datas) e cifra o texto para cada aparelho autorizado. A função `avisos` (`servidor/avisos.ts`, tabelas em `servidor/avisos.sql`) guarda só a hora, o endereço de entrega e o texto cifrado, e entrega a cada 5 minutos pelo serviço do navegador. No iPhone, o aplicativo precisa estar na Tela de Início (iOS 16.4 ou mais novo).

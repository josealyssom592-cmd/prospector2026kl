# WORK-STATUS — Prospector SaaS

**Ambiente:** só local (Claude Code + Supabase; Vercel no futuro). Sem Lovable, sem deploy, sem push. Commit local da Fase 0 parte 1: `26cb436`. A parte 2 está registrada em commit local; o teste de login real continua pendente.

**Decisões vigentes:** somente Brasil (busca internacional desativada); TomTom segue como provedor (comparação com Google Places só com orçamento aprovado); gateway de pagamento NÃO escolhido; importação única localStorage → nuvem fica para a fase de persistência; WhatsApp v1 = `wa.me`; sem análise de site e sem CSV nas próximas fases; tradução Gemini desativada.

## Fase 0 — parte 1: contenção da busca (commit `26cb436`)
- Busca e detalhes TomTom exigem sessão Supabase verificada (`requireSupabaseAuth`) — `src/lib/tomtom-search.functions.ts`.
- Limite atômico por usuário no banco (`reserve_scoped_operation`): nova pesquisa = 1 unidade em `search`; páginas seguintes usam a janela `details` e não contam como pesquisa — `src/lib/operation-limit.server.ts`.
- Continuação com cursor HMAC assinado (usuário + critérios + offset + centro + expiração 6h) — `src/lib/search-cursor.server.ts`. Teto de offset 1900.
- Continuação automática limitada a 2 páginas; trava contra "carregar mais" duplicado.
- Deduplicação: ID da fonte OU nome + endereço completo; telefone/site não unem filiais — `establishment-identity.ts`.
- `.env` retirado do índice (`git rm --cached`; arquivo local preservado).
- Correção posterior (sem commit): variáveis de ambiente lidas por nome no cliente, sem objeto `env` exposto no bundle.

## Fase 0 — parte 2: autenticação independente (2026-12-03, commit local; login real pendente)
**Feito**
- Login próprio com Supabase Auth: `/entrar`, `/cadastro` (com tela "Confirme seu e-mail" e reenvio), `/recuperar-senha` (mesma resposta exista ou não a conta), `/redefinir-senha` (sessão de recuperação → `updateUser`). Arquivos em `src/routes/` e `src/features/auth/`, layout em `src/components/auth/AuthLayout.tsx`.
- `AuthProvider` com estado `loading | signed-in | signed-out`; sessão persistida e renovada pelo supabase-js (`persistSession`, `autoRefreshToken`, `detectSessionInUrl`). `previewAuthStorage` (armazenamento da prévia Lovable) removido.
- Toda rota fora das 4 públicas exige sessão: sem sessão → `/entrar?redirect=<destino>`; após login volta ao destino (`safeRedirect` bloqueia URLs externas, `//`, barras invertidas e caracteres de controle). Decisão de proteção pela rota efetivamente renderizada (evita flash de tela privada).
- Sair da conta: menu do usuário no cabeçalho e Configurações → Conta. Ao sair, cache do React Query é limpo.
- Mensagens de erro de autenticação em português, sem texto técnico; erro de sessão na busca mostra "Entrar novamente" (sem "Tentar novamente").
- Botão Lovable removido; Google só aparece com `VITE_AUTH_GOOGLE_ENABLED=true` e usa `supabase.auth.signInWithOAuth`. Removidos `src/integrations/lovable/index.ts` e `InternationalAccess.tsx`.
- Dados locais por conta: chaves privadas do localStorage ganham sufixo `:user:<id>`; dados antigos sem dono são assumidos uma vez pela primeira conta que entrar (cópia de segurança `:legacy` em conflito). Backup/restauração só da conta ativa.
- Deduplicação também entre páginas ao carregar mais (`mergeResultPage`), com contagem correta de duplicados/novos.
- Mapa sem chave pública: "Mapa desativado: chave pública do mapa não configurada."
- Servidor de desenvolvimento e preview ligados só em `127.0.0.1` (`vite.config.ts`).
- `.inputValidator` → `.validator` em preferences, site-audit, tomtom-search e translate.
- RLS revisada (`drizzle/migrations`, `docs/migrations`): todas as tabelas com RLS e políticas por `auth.uid()`; funções security definer com `search_path=''`. Nenhuma migração nova necessária.

**Testes (2026-12-03):** vitest 138 passaram, 4 ignorados (22 arquivos + 1 ignorado; base anterior 107+4). `tsc` (`--types vite/client`): 24 erros, idênticos à base pré-existente. ESLint: arquivos novos sem erros (1 aviso react-refresh); arquivos alterados sem piora. `vite build` OK. Varredura do bundle do cliente: sem segredos de servidor, sem JWT, sem auth Lovable. Porta 8080 só em 127.0.0.1 (IP da rede recusa). Navegador: redirecionamentos, validações, carregar mais/dedupe/mapa com dados simulados `[TESTE]` em origem isolada (repositório substituído no navegador, sem chamada TomTom), erro de sessão, saída da conta, desktop e mobile 375px sem overflow.

## Fase 1 — persistência na nuvem (2026-12-04, NÃO commitada; migração 0008 NÃO aplicada no remoto)
Implementado localmente: tabelas por usuário com RLS (`drizzle/migrations/0008_cloud_persistence.sql`), camada `src/features/cloud` (diff mínimo, rebase, importação única opcional, indicador de estado) e fallback para modo local quando o esquema não existe.

Correção dos riscos de perda de dados da revisão:
- **H1 (abas/cache):** base e estado atual gravados juntos numa única chave versionada (`prospector:cloud-state:v2:user:<id>`); par inconsistente ou formato antigo nunca serve de base; evento `storage` de outra aba força recarga+rebase antes do próximo envio; seleção fica fora do par.
- **H2 (sessão):** um `CloudSyncEngine` por usuário; `dispose()` cancela timers e tarefas; a sessão do Supabase é conferida antes/depois de cada requisição e antes de aplicar resultados.
- **H3 (linha recusada):** lote recusado é reenviado linha a linha; só as linhas recusadas ficam retidas (por versão) e o restante é salvo; conflito de duplicidade é mesclado no lead da conta (follow-ups/vendas religados); sessão expirada é tratada como offline, não como recusa; estado "Itens não sincronizados" na interface.

**Testes (2026-12-04):** vitest completo 169 passaram, 14 ignorados (24 arquivos + 2 ignorados); `sync-engine.test.ts` cobre os 6 cenários exigidos (duas abas, seleção, logout durante envio, retry antigo após troca de usuário, linha recusada, rebase). Testes RLS com PGlite (instalação temporária fora do repositório): 40 passaram antes do último teste H2 adicionado. Mutações: desligar o rebase ou o cancelamento faz testes falharem. `tsc`: 24 erros, idênticos à base. ESLint sem erros nos arquivos novos. `vite build` OK; bundle só contém o literal de verificação de prefixo `sb_secret_` da biblioteca supabase-js, sem valores. Sem validação em navegador e sem chamadas ao banco remoto.

**Revisão independente (2026-12-04):** H2 corrigido; H1 e H3 parciais. Dois achados altos, corrigidos em seguida:
- **A1 (ciclo entre abas):** o par local agora registra a assinatura da base (`baseHash`, independente da ordem) e quando o banco a confirmou (`baseAt`). A aba não regrava um par idêntico e só busca o banco quando outra aba conhece uma base diferente e não mais antiga; eventos repetidos ou antigos são ignorados.
- **A2 (restauração de backup na nuvem):** no modo nuvem o backup é mesclado na conta pelo fluxo da importação (prévia + confirmação, nada da conta é apagado); "Recuperar antes da restauração" usa o mesmo caminho; `restoreCompleteBackup` recusa gravar dados da conta no modo nuvem; o sucesso só aparece depois que a conta confirma o envio. O modo navegador continua como antes.

**Testes A1/A2 (2026-12-04):** 5 testes A1 com duas abas ligadas por `storage` real simulado (falhavam no código anterior: 48–176 consultas extras); 7 testes A2 (navegador, nuvem, recuperação, falha de conexão, falha de gravação, sucesso só ao concluir; a versão anterior de `backup.ts` falha o teste de modo nuvem). Suíte completa: 181 passaram, 14 ignorados. Testes da nuvem com PGlite: 53 passaram. `tsc`: idêntico à base (24 erros). ESLint OK nos arquivos LF alterados. `vite build` OK. Ainda sem navegador e sem Supabase real.

**M1/M2/M3 (2026-12-04, corrigidos localmente):**
- **M1:** cada par registra a aba (`tab`) e a ordem (`seq`). Ao receber o par de outra aba, esta aplica por rebase só o que a outra mudou desde a última gravação vista (inclusive alterações sem conexão); gravações antigas/repetidas são ignoradas. O par seguinte desta aba inclui as alterações da outra, então fechar uma aba offline não perde nada.
- **M2:** erros classificados em transitórios (rede, sessão, 429, 5xx/08/53/57 — retentativa sem limite), de linha (23505, 22/23xxx, RLS de linha, 413 de uma linha — retidos) e permanentes (403 sem permissão, PGRST1xx/4xx, desconhecido — 3 tentativas, depois aviso único pedindo ação). 413 em lote divide o lote em metades. Nada pendente é descartado.
- **M3:** o motor informa a leitura usada (`basis`); o hook reaplica por cima as edições ainda na fila do React (`reconcile.ts`).

**Testes M1–M3 (2026-12-04):** 3 testes M1 com duas abas e perda de conexão (2 falham com a adoção desligada); 3 testes M3 (um controle reproduz a perda sem reconciliação); 11 testes M2 (413, PGRST1xx, sem código, 401, 403, 429, 5xx, rede, linha individual). Suíte completa: 198 passaram, 14 ignorados. PGlite (nuvem): 70 passaram. `tsc` idêntico à base (24). ESLint OK nos arquivos LF; `repository.ts` só com erros Prettier/CRLF preexistentes. Build OK.

**Supabase isolado: BLOQUEADO (2026-12-04).** O app aponta para o projeto `dnsfzeqyvunmfuvzygsk` (config.toml e bundle público), que não aparece na conta Supabase conectada (provavelmente da organização da Lovable). Os projetos da conta (`prospecotr` e outro) estão pausados e não são o backend do app. Nenhuma branch criada, migração 0008 não aplicada, nenhum teste no navegador.

**Backend de teste `prospecotr` (`uwsnyfmzgjbbgizhimcd`, plano gratuito, 2026-12-04):** decisão do proprietário: sem branch e sem Pro; `dnsfzeqyvunmfuvzygsk` intocado. Migrações 0000–0008 aplicadas em ordem, uma vez cada. Conferido: 7 tabelas `prospector_*` com RLS e 4 políticas (`authenticated`, próprias linhas) cada; `anon` sem acesso a elas; funções com `search_path` fixo; gatilhos `*_touch`. App local: `.env.prospecotr.local` (ignorado pelo Git; só URL + chave `sb_publishable_`) + `.claude/dev-prospecotr.mjs` (`vite dev --mode prospecotr`, neutraliza service_role/TomTom/Gemini/cron). Confirmado no navegador: cliente aponta para `uwsnyfmzgjbbgizhimcd.supabase.co`.

**Validação real no navegador (2026-12-04, conta `3534…`, dados sintéticos "TESTE FASE1"):** leads criados pela função `saveLead` (a busca TomTom está desligada); edição/exclusão pela interface; queda de rede simulada bloqueando `fetch` ao Supabase na página. Cada resultado conferido por SQL no banco.
- APROVADOS: 1 sessão/login/logout; 2 criação; 3 recarga; 4 fechar/reabrir (inclusive sem cache local, dados vindos do banco); 7 edição (status, nota, follow-up); 8 exclusão (lead e histórico removidos); 9 duas abas (edições simultâneas no mesmo lead mescladas; 0 requisições e `seq` estável em 20 s ociosos); 10 offline (indicador "Sem conexão", nada enviado; ao reconectar tudo salvo); 11 sessão expirada (vai ao login sem mostrar dados, edição pendente guardada e enviada após novo login) e logout pela interface; 12 backup na nuvem (falha de rede → só erro, janela aberta; sucesso ~0,9 s após a confirmação do banco; lead apagado recuperado).
- BLOQUEADOS no navegador: 5 e 6 (isolamento entre contas) e a troca entre duas contas do 11. Evidência parcial só por SQL com `role authenticated`: a outra conta (`aa33…`) vê 0 leads/follow-ups/histórico; o dono vê 6.
- Observações: sessão expirada volta ao login sem aviso; texto "armazenado no seu navegador" em Meus leads está desatualizado; botões CSV ainda visíveis; o cache local da conta permanece no navegador após o logout (separado por usuário, não exibido).

## Fase 2 — busca real TomTom (2026-12-04, NÃO commitada)
- Segredos do servidor local em `.env.servidor.local` (ignorado pelo Git; não lido pelo Vite): `TOMTOM_API_KEY` (chave nova), `SUPABASE_SERVICE_ROLE_KEY` do `prospecotr` (necessária só no servidor para `reserve_scoped_operation`, o limite antiabuso) e `SEARCH_CURSOR_SECRET` (gerado; assina a continuação, antes usava a service_role). `.claude/dev-prospecotr.mjs` lê o arquivo, informa só "configurada/ausente" e, com chave TomTom, desliga a demonstração.
- Busca: com o centro da cidade geocodificado, a consulta envia só termo/categoria + `lat/lon/radius=20000`, `countrySet=BR`, `language=pt-BR` (antes a cidade ia no texto e limitava a ~40 POIs com o nome da cidade). Validado no navegador com a chave real: "barbearia/Campinas-SP" 40 → 100 resultados; "Pet shop/Campinas" 100 resultados reais com telefone/site/bairro. O TomTom informa no máximo 100 resultados por busca de raio (a página seguinte volta vazia); a continuação segue a `totalResults` oficial.
- Fluxo comprovado no navegador: busca real → cards (avaliação/horário mostrados como ausentes, pois o TomTom não os fornece) → "Salvar lead" (lead real `9TV7b…` no banco, histórico "salvo a partir do TomTom") → nova busca exclui o salvo (`savedLeadsRemoved: 1`) → aparece em Meus leads após recarregar. Nenhuma requisição ao tomtom.com sai do navegador.
- Modo demonstração (`demo-search.ts`): só `vite dev` + `VITE_SEARCH_DEMO=true`, empresas "[DEMO]" sem telefone; desligado automaticamente quando há chave TomTom.
- Testes: 203 passaram, 14 ignorados; tsc sem erros novos (só o `google.maps` de configuração).
- **Destinos de prospecção (decisão definitiva do proprietário, 2026-12-04):** somente 7 países — BR (padrão), PT, IE, FR, IT, MX, ES (`SEARCH_COUNTRIES` em `src/data/countries.ts`); a lista mundial anterior foi removida. Servidor valida o país (`z.enum`, padrão BR, sempre envia `countrySet`), usa idioma do destino (pt-BR, pt-PT, en-GB, fr-FR, it-IT, es-419, es-ES), geocodifica só cidade/estado com `countrySet` (o cursor assinado inclui o país: não reaproveita coordenadas de outro destino), converte nomes de cidades em português (ex.: "Cidade do México" → "Ciudad de México", antes caía em Tlaxcala) e descarta resultados de outro país (`otherCountryDiscarded`). País gravado em `business.country`; carteira mostra bandeira + país, filtro por país, WhatsApp/telefone com DDI do destino.
- **Validação real nos 7 países (navegador, chave TomTom real, 2026-12-04):** BR barbearia/Campinas 100 · PT barbearia/Lisboa 100 (Grande Lisboa) · IE restaurant/Dublin 100 · FR restaurant/Paris 98 · IT ristorante/Roma 100 · MX restaurante/Ciudad de México 100 (e "Cidade do México" após a correção) · ES restaurante/Madrid 100; todos só com `country` do destino, 0 descartados de outro país. Um lead real salvo por país; no banco `prospector_leads.business->>country` = BR/PT/IE/FR/IT/MX/ES, telefone e site preservados; aparecem em Meus leads após recarregar. Links wa.me com DDI do destino (ex.: 351…, 39…).
- **Gestão de leads (2ª entrega, validada no navegador em leads PT e IT):** status, notas, registro de contato, follow-up (criar e concluir) e histórico persistem no Supabase após recarregar. Bug corrigido: o painel mostrava a cópia aberta (`openedBusiness`) e não o lead vivo, então status/notas pareciam voltar ao valor antigo (`findById` agora prioriza o lead salvo). Reescolher o mesmo status não gera histórico duplicado. Carteira: país na localização, filtro por país (quando há mais de um), telefone/WhatsApp com DDI, aviso TomTom com o país do lead; botões de CSV removidos da tela (decisão do proprietário; módulo `csv.ts` mantido). Leads de teste (7 + notas/follow-ups "[TESTE]") removidos pelo próprio app a pedido do proprietário; banco confirmado sem eles. Restam 15 entradas antigas no feed `prospector_activities` citando esses nomes (o app não tem remoção de atividades).
- Testes: 209 passaram, 14 ignorados; tsc 9 erros, todos pré-existentes; `git diff --check` limpo.
- Pendências: categorias do TomTom chegam em inglês ("hairdressers barbers"); traduzir rótulos. `VITE_SUPABASE_PROJECT_ID` do `.env` antigo ainda é injetado no navegador (não usado pelo código).

## Fase 3 — prontidão comercial (2026-12-04, NÃO commitada; migrações 0011 e 0012 aplicadas só no Supabase de desenvolvimento `prospecotr`)
- Multiusuário: QA com 10 contas sintéticas — 23/23 PASS (isolamento de leitura 90 pares × 7 tabelas, escrita cruzada bloqueada, cota 10 + 24h a partir de `limit_reached_at`, retries descontam 1, falha do provedor devolve a unidade, exclusão em cascata). Contas removidas ao final.
- Capacidade (TomTom simulado): fila da guarda 2,5s→6s e cache de geocodificação em memória (6h) — 10 VUs passaram de 30% para 0% de erro; teto ~90 pesquisas/min por instância com 4 QPS. Detalhes em `docs/PRODUCTION-READINESS.md`.
- Empresas abordadas por conta: abrir WhatsApp/ligar só registra histórico; contato só com "Marcar como contatado". Marcas por id, telefone com DDI e nome+endereço (sem domínio). Excluir lead não remove a marca.
- Barra de seleção: só Ver / Enviar mensagens / Copiar e-mails (CSV removido também do EmailTools).
- Mensagens: templates locais revisados para pt-PT, en-IE, fr-FR, it-IT, es-MX, es-ES (5 estilos × 2 etapas); cliente Gemini removido; arquivos de servidor Gemini ficaram sem referência. Removidos padrões "Alysson/Apex SLS" (vazamento entre contas).
- Novas telas/funções: score explicável; painel de desempenho (hoje/7/30/90 dias/personalizado); metas por conta; histórico privado de pesquisas (`/historico`); fila de follow-ups (hoje/atrasados/próximos/concluídos, horário opcional, sugestão do próximo); onboarding salvo na conta e reabrível; modo rápido com Anterior e "Marcar como contatado".
- Segurança: cabeçalhos HTTP (CSP em Report-Only), limpeza de caches ao sair, exclusão de conta pelo usuário (servidor, frase de confirmação), preferências aceitam IE/MX (bug corrigido na 0012).
- Validação: vitest 232 passed / 14 skipped; tsc sem erros novos; build OK; varredura do bundle sem segredos (só o literal de prefixo `sb_secret_` do supabase-js); `git diff --check` limpo; ESLint sem erros fora do prettier (erro de `contacted.ts:92` corrigido).
- Dependências: `bun audit --prod` 16 → 4 com patches compatíveis (seroval, ws, vite 8.1.7, nanoid, source-map-js, zod aninhado, js-yaml + patches dev). Restam zod@3 direto (exige major) e lodash/uuid do SDK de mapas TomTom descontinuado. Detalhes e pendências bloqueantes em `docs/PRODUCTION-READINESS.md` §12–13. **Não está pronto para produção** enquanto §12 estiver aberto.
- Docs: `docs/PRODUCTION-READINESS.md`, `docs/LGPD-DRAFTS.md` (rascunho, não é parecer jurídico).

## Fase 3b — estabilização (2026-12-04, NÃO commitada; migração 0013 aplicada só no Supabase de desenvolvimento)
- Resultados em lotes de 30 (`src/features/prospector/result-batches.ts`, `src/routes/prospeccao.tsx`): rolagem infinita + botão "Carregar mais", fim explícito, erro com "Tentar novamente", ordem estável, sem pedidos paralelos; página real seguinte só quando os recebidos acabam, sem consumir cota. Navegador: 39 → 30+9 e 100 → 30/60/90/100 com fim; cota +1 só por pesquisa nova.
- Marca: só "Prospector" (Apex SLS/José Peixoto removidos de UI, metadados e manifest). Campo "Nome da minha empresa (opcional)" vazio por padrão + chave "Incluir o nome da minha empresa nas mensagens" (perfil da conta, jsonb com RLS existente).
- Concorrência: causa dos 36% com 25 VUs encontrada e corrigida com agendador FIFO global no Postgres (`0013_provider_slot_scheduler.sql`, `provider-guard.ts` `admit`). Mock: 25 VUs 0% erro; 50/100 VUs recusados na hora acima do teto de 4 QPS. Fronteira de 24h testada (1,5 s antes bloqueado / depois liberado). QA multiusuário 26/26.
- Sync: marcas apagadas não ressuscitam mais (`rebase` com mescla de três vias em `contacted`); 4 testes de regressão sintéticos.
- CSP em bloqueio com exceções documentadas e teste de regressão; `auditWebsite` exige sessão; limites `.max()` em schemas de resposta de provedores.
- Carga (mock, 4 QPS): 10 VUs p50 3,6 s/p99 6,1 s; 25 VUs p50 8,2 s/p95 13,4 s/p99 13,7 s, 0% erro; teto ~110 pesquisas/min (50/100 VUs: excedente recusado com `guard_busy`). Sem teto do provedor: 100 VUs 0% erro, p99 3,8 s.
- Score: teste de determinismo e de não inventar dados (`scoring.test.ts`).
- Validação: vitest 256 passed / 14 skipped (após o teste de score); tsc sem erros novos; ESLint sem erros fora do prettier; build OK; bundle do cliente sem segredos; `git diff --check` limpo; frozen lockfile OK; `bun audit --prod` 4.
- Não verificado: mapa com CSP (chave pública do mapa ausente no dev); busca da página seguinte real (o provedor não devolveu próxima página nos 2 smokes); telas aprovadas (painel, histórico, follow-ups, onboarding, metas, rápido) sem nova revisão visual nesta etapa.

## Revisão visual (2026-12-05, NÃO commitada)
- Telas revisadas logado (desktop 1366 e celular 375): painel, prospecção com resultados, leads, histórico, follow-ups, pipeline, oportunidades, modo rápido, trabalhar leads, configurações. Sem rolagem horizontal da página e sem erros no console.
- Corrigido: termo livre com várias categorias fazia N pesquisas idênticas (N unidades) → agora 1 (`category-search.ts`); endereço repetia cidade/bairro/CEP (`fullAddress`); filtro "Bem avaliada" nunca tinha resultado (TomTom não envia nota) → só aparece se houver nota; categoria passa a usar o nome localizado da classificação TomTom quando existir (não verificado com a API real); passo do tutorial alinhado ao nome da empresa opcional; placeholder do cabeçalho cortado no celular.
- Validação: vitest 262 passed / 14 skipped; tsc sem erros novos; ESLint 0 erros fora do prettier; build OK.
- Mapa: não verificável — `VITE_TOMTOM_MAP_KEY` ausente no ambiente de desenvolvimento.

## Missão final 100% (2026-12-05, NÃO commitada; sem deploy; Supabase antigo intocado)
- **Busca por estado progressiva:** sem cidade (ou com várias localidades), o servidor percorre até 10 cidades (`MAX_SEARCH_AREAS`, `src/lib/search-areas.ts`) uma por requisição, guiado pelo cursor assinado (campo `a`). Conta 1 unidade por pesquisa lógica; continuações não reservam cota. No Brasil, resultados de outro estado são descartados (`belongsToState`); fora do BR o filtro de estado não é aplicado (nomes de região variam) — limitação conhecida. Testes: `state-search.test.ts` (6) com TomTom simulada; não validado com a API real.
- **Categoria × termo:** termo livre prevalece em busca, histórico (`p_category` nulo), rótulo e contagem (1 pesquisa); aviso `role=status` na tela e categorias esmaecidas (`effective-criteria.ts`, 2 testes). Verificado no navegador sem executar pesquisa.
- **Convite de instalação único:** faixa dispensável + cartão em Configurações (`installSurfaces`, 4 testes); cartão do painel e item de menu removidos.
- **Cache TomTom:** cache do centro geocodificado desligado por padrão (`TOMTOM_GEOCODE_CACHE_MS`, teto 6h) até confirmar os termos; deduplicação de requisições simultâneas mantida. Cada pesquisa nova = 2 chamadas.
- **auditWebsite:** limite por usuário autenticado (`enforceOperationLimit("audit", userId)`).
- **Mapa:** código pronto (import dinâmico, mensagem quando falta chave, CSP com `*.tomtom.com` e workers `blob:`); `VITE_TOMTOM_MAP_KEY` ausente → **mapa não testado**.
- **Validação:** vitest 40 arquivos, 276 passed / 14 skipped; tsc 8 erros (todos pré-existentes, nenhum em arquivo novo); ESLint 0 erros fora do prettier; `vite build` OK; bundle do cliente sem nomes de segredos do servidor; `git diff --check` limpo; `bun install --frozen-lockfile` sem mudanças; `bun audit --prod` 4 (2 high, 2 moderate), completo 7. QA multiusuário com 10 contas sintéticas no Supabase de desenvolvimento: 26/26 (isolamento RLS, cota 24h, concorrência, limpeza). Navegador (desktop e 375 px): sem rolagem horizontal em painel, prospecção, leads, histórico e configurações.
- Nenhuma pesquisa real gasta da conta do proprietário (continua 7/10); 23 marcas de "já abordada" preservadas.

## Finalização técnica (2026-12-05, NÃO commitada; sem deploy)
- CSP com nonce por requisição (sem `unsafe-inline` em scripts); Zod 4; mapa migrado para MapLibre + blocos TomTom; 0 vulnerabilidades em produção; 0 erros de TypeScript; categorias da TomTom traduzidas para português (achado do smoke real). Detalhes em `docs/PRODUCTION-READINESS.md` §15.
- Validação: vitest 41 arquivos, 282 passed / 16 skipped; tsc 0; ESLint 0 fora do prettier; build OK (padrão, vercel e node-server); bundle sem nomes de segredos e sem o SDK antigo; lockfile congelado OK; QA multiusuário 26/26; carga simulada igual à anterior (25 VUs 0% erro, p95 13,4 s; 50+ VUs recusados pelo teto de 4 QPS); smoke real TomTom 2/2; navegador 375 px sem rolagem horizontal em 7 telas.
- Conta do proprietário não usada para pesquisas (7/10); marcas preservadas.

## Pendências
- Segurança antes da beta comercial: isolamento entre duas contas no navegador (testes 5, 6 e troca de contas do 11).
- Fase 1: executar no navegador os testes 5, 6 e a troca de contas do 11 com a segunda conta antes de aprovar.

**Externas (proprietário, no painel do Supabase / contas):**
- Supabase Auth: ativar "Confirm email"; em URL Configuration, Site URL e Redirect URLs `http://127.0.0.1:8080/entrar`, `http://127.0.0.1:8080/redefinir-senha` e, depois, o domínio Vercel.
- Google: configurar o provedor no Supabase antes de definir `VITE_AUTH_GOOGLE_ENABLED=true`.
- Opcional: `VITE_TOMTOM_MAP_KEY` (chave pública restrita por domínio) para o mapa.
- Rotacionar chaves que estiveram no histórico do `.env` (TomTom, Gemini, Supabase, segredo de bootstrap). O histórico remoto ainda contém o arquivo.
- Teste de login com conta real (feito pelo proprietário; não validado nesta etapa).

**Técnicas:**
- Módulo CSV (`csv.ts`) e análise de site ainda presentes — remoção prevista.
- Dependências `@lovable.dev/*` e `lovable-error-reporting.ts` (no-op fora da Lovable) ainda instaladas; nome `LOVABLE_CRON_SECRET` em `cron-auth.ts`.
- 24 erros de TS e ~14 mil erros de formatação Prettier pré-existentes.
- 4 testes de PostgreSQL ignorados (precisam de banco local).
- Cota é consumida mesmo se o provedor falhar; decidir contagem de busca multicategoria. Limite global `search` = 60/min (migração 0005); cota diária 24h é Fase 3.
- `bun.lock` desatualizado (`@types/google.maps` removido do package.json).
- Fase 1: aplicar `0008_cloud_persistence.sql` (só com aprovação) e validar no navegador com duas contas e duas abas.
- Fase 1: M4 (última gravação vence por linha) ainda aberto; decidir projeto Supabase próprio para teste isolado e validação no navegador.
- Fase 1: cota do localStorage (par base+atual + cache da loja ≈ 3 cópias); achados médios/baixos da revisão não implementados; Prettier/CRLF em arquivos de `src/features/cloud`; conferir termos da TomTom sobre armazenamento de dados.

**Próxima ação:** proprietário decide o projeto Supabase de teste (acesso ao `dnsfzeqyvunmfuvzygsk` ou um projeto próprio sem dados reais); então branch/projeto isolado, migração 0008 e testes no navegador. Fase 1 sem commit, push ou deploy.

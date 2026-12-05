# Rascunhos LGPD — Prospector

> **Rascunho técnico, não é parecer jurídico.** Não afirma conformidade com a LGPD. Revisar com advogado antes de publicar. Campos entre colchetes devem ser preenchidos pelo proprietário.

## 1. Política de privacidade (rascunho)

**Controlador:** [razão social / nome], [CNPJ/CPF], [endereço], contato do encarregado: [e-mail].

**Dados que tratamos**
- Da sua conta: e-mail, nome e empresa informados no perfil, preferências (país, estilo, idioma), metas e progresso do tutorial.
- Do seu uso: parâmetros das pesquisas (categoria, cidade, estado, país), quantidade de resultados e data — não guardamos a lista de resultados da pesquisa.
- Da sua carteira: empresas que você salvou, notas, histórico, follow-ups, vendas e marcas de "já abordada".
- Técnicos: registros de acesso do servidor e da hospedagem.

**Dados de empresas pesquisadas:** vêm da TomTom (nome, endereço, telefone, site, categoria). São dados de estabelecimentos, que podem conter dados de pessoas (ex.: empresário individual). Só ficam guardados se você salvar o lead.

**Finalidades e bases legais (art. 7º):** prestar o serviço contratado (execução de contrato); segurança, prevenção a fraude e limite de uso (legítimo interesse); cumprir obrigações legais (obrigação legal). Prospecção comercial feita por você com os dados de empresas: você é responsável pelo uso que faz deles (o Prospector não envia mensagens automaticamente; abre o WhatsApp para você enviar).

**Compartilhamento:** Supabase (banco e autenticação), Vercel (hospedagem), TomTom (recebe os parâmetros da pesquisa, sem seu e-mail). Não vendemos dados.

**Transferência internacional:** esses provedores podem processar dados fora do Brasil (art. 33) — [indicar regiões e cláusulas contratuais].

**Retenção:** enquanto a conta existir. Ao excluir a conta, todos os dados da conta são apagados em cascata imediatamente. Registros técnicos dos provedores seguem a retenção deles [indicar prazos].

**Seus direitos (art. 18):** confirmação e acesso, correção, anonimização/bloqueio/eliminação, portabilidade, informação sobre compartilhamento, revogação do consentimento, oposição. Como exercer: Configurações → backup (acesso/portabilidade), edição do perfil (correção), **Excluir conta** (eliminação), ou e-mail ao encarregado: [e-mail]. Prazo de resposta: [15 dias].

**Segurança:** isolamento por conta no banco (RLS), chaves de provedores só no servidor, HTTPS, limpeza de caches locais ao sair. O servidor não guarda respostas do provedor de busca (cache desligado por padrão).

## 2. Termos de uso (pontos obrigatórios do rascunho)
- O serviço ajuda a encontrar empresas e organizar abordagens; não garante vendas nem a exatidão dos dados da fonte.
- Limite de uso: lotes de 10 pesquisas; após atingir o limite, nova liberação 24h depois.
- Proibido: envio em massa, spam, automação do WhatsApp Web, revenda dos dados, uso contra a LGPD ou o Código de Defesa do Consumidor; respeitar pedidos de "não contatar".
- O usuário é responsável pelas mensagens que envia.
- Suspensão por abuso; exclusão da conta a qualquer momento pelo próprio usuário.
- Foro e legislação: [preencher].

## 3. Procedimento de direitos do titular
1. Pedido chega pelo e-mail do encarregado ou pela própria conta.
2. Confirmar identidade (pedido vindo do e-mail da conta).
3. Atender em até [15] dias: exportar backup, corrigir, ou excluir a conta (ação "Excluir conta" ou `auth.admin.deleteUser` pelo servidor — a cascata apaga leads, histórico, follow-ups, vendas, marcas, pesquisas, cota, metas e preferências).
4. Registrar data do pedido, tipo e data de conclusão (sem copiar os dados).

Pedido de **terceiro** (empresa que foi prospectada) para não ser contatada: orientar o usuário que salvou o lead a excluí-lo; o Prospector não mantém base central de empresas.

## 4. Incidentes de segurança
- Seguir o plano em `docs/PRODUCTION-READINESS.md` §10.
- Avaliar risco ou dano relevante aos titulares; se houver, comunicar à ANPD e aos titulares no prazo da Resolução CD/ANPD nº 15/2024 [confirmar prazo vigente com advogado], com: natureza dos dados, titulares afetados, medidas tomadas, riscos e contato.
- Guardar registro do incidente mesmo quando não comunicado.

## 5. Pendências para o proprietário
- Nomear encarregado (ou verificar dispensa para agente de pequeno porte — Resolução CD/ANPD nº 2/2022).
- Preencher campos entre colchetes e revisar com advogado.
- Publicar política e termos e incluir aceite no cadastro (não implementado).

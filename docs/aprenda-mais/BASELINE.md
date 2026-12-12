# Linha de base de testes — Aprenda Mais

Registrada em 11/12/2026, às 13:42 BRT, no branch `feat/aprenda-mais` (a partir de `main` @ `02de989c`), ANTES de qualquer alteração de código do módulo.

## Comandos e resultado

| Comando | Resultado |
|---|---|
| `npm run typecheck` | OK (exit 0) |
| `npx vitest run` (suíte inteira) | 57 arquivos: 52 aprovados, 5 com falha · 467 testes: 454 aprovados, 13 com falha (exit 1) |

## Falhas já existentes (não atribuíveis a esta entrega)

| Arquivo | Teste com falha |
|---|---|
| `__tests__/menu-nomenclature-rbac.test.ts` | preserva a ordem e as chaves canônicas de navegação (COMUNICAÇÃO INTERNA acima de RECURSOS HUMANOS) |
| `__tests__/menu-nomenclature-rbac.test.ts` | organiza RECURSOS HUMANOS com Comunicados, Férias e Holerites em rotas próprias e MEU ESPAÇO com os 4 itens pessoais |
| `__tests__/menu-nomenclature-rbac.test.ts` | valida o menu para o perfil COLABORADOR |
| `__tests__/menu-nomenclature-rbac.test.ts` | valida o menu para o perfil SUBSTITUTO com acesso padrão a Comunicados em RECURSOS HUMANOS |
| `__tests__/menu-nomenclature-rbac.test.ts` | valida o menu para o perfil ADMIN |
| `__tests__/menu-nomenclature-rbac.test.ts` | valida o menu para o perfil MASTER |
| `__tests__/connector-bi-unpack-and-wal-diagnostics.test.ts` | 3. processHeartbeatHaAndBuildDirective reconcilia update_status APPLYING preso para SUCCEEDED quando selfUpdate retorna IDLE |
| `__tests__/documental-manifestacoes.test.ts` | mantém a ordem exata: MANIFESTAÇÕES \| PESQUISA REGISTRAL \| VISUALIZADOR \| EM CONFERÊNCIA \| ARQUIVO \| ANDAMENTOS |
| `__tests__/documental-ken-search.test.ts` | locates and streams PDF process 1162956-97.2024.8.26.0100 in PROCESSOS session |
| `__tests__/cartorio-virtual-impressao-pdf.test.ts` | pagina automaticamente pedido corporativo com 12 matrículas e nomes extensos acentuados SEM reduzir a fonte |
| `__tests__/cartorio-virtual-impressao-pdf.test.ts` | insere página em branco no verso em modo Duplex quando um pedido possui número ímpar de páginas |
| `__tests__/cartorio-virtual-impressao-pdf.test.ts` | salva anotações do Escrevente no Pedido por tempo indeterminado, incorpora na Ficha de Impressão e veda emissão/cobrança |
| `__tests__/cartorio-virtual-impressao-pdf.test.ts` | mantém o menu do Cartório Virtual enxuto e ordenado (Visão Geral -> Central de Impressão -> Histórico de Operações, sem Certidões) |

## Observação importante

A especificação pede que `menu-nomenclature-rbac` continue passando, mas **6 dos seus 10 testes já falham na linha de base**. Critério adotado nesta entrega: os 4 testes desse arquivo que passam hoje devem continuar passando, e nenhum dos 6 que falham pode passar a falhar por outro motivo. As 13 falhas acima não serão corrigidas nesta entrega (fora do escopo); ficam registradas como pendência.

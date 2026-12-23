/**
 * Motor puro do DR Drill não-disruptivo (Fase F · 100% Read-Only).
 * Consolida os 4 pilares da contingência do 7º RI sem alterar a produção.
 *
 * Browser + Server safe (não importa Prisma nem módulos `node:*`).
 */

import type { ResultadoDrDrillConnectorDTO } from '@/lib/qualificacao-registral/connector-bridge';
import type { StatusBackupLv2Resumo } from '@/lib/qualificacao-registral/lv2-ocr-provider';

export type DrDrillPilarId =
  | 'fila_webri'
  | 'dossie_contingencia'
  | 'extracao_srvfiles'
  | 'backup_ocr_lv2';

export interface DrDrillPilarDTO {
  id: DrDrillPilarId;
  titulo: string;
  alvo: string;
  ok: boolean;
  duracaoMs: number;
  resumo: string;
  erro: string | null;
}

export interface DrDrillRelatorioDTO {
  executadoEm: string;
  aprovado: boolean;
  pilaresAprovados: number;
  totalPilares: number;
  duracaoTotalMs: number;
  circuitoSiplaniaAberto: boolean;
  janelaNoturnaAtiva: boolean;
  agendamentoNoturno: string;
  coberturaBackup: {
    totalMatriculas: number;
    totalPaginas: number;
    totalBlocos: number;
    blocosEstimadosTotal: number;
    coberturaPercent: number;
    totalMbGzip: number;
    situacao: StatusBackupLv2Resumo['situacao'];
  };
  pilares: DrDrillPilarDTO[];
  recomendacaoExecutiva: string;
}

export function avaliarResultadoDrDrill(params: {
  connectorResultado: ResultadoDrDrillConnectorDTO | null;
  connectorErro?: string | null;
  backupLeitura: {
    ok: boolean;
    matriculaTeste: number;
    fonte: 'supabase_storage_v1' | 'supabase_postgres_v2' | 'nenhuma';
    paginas: number;
    chars: number;
    duracaoMs: number;
    erro?: string | null;
  };
  statusBackup: StatusBackupLv2Resumo;
  duracaoTotalMs?: number;
}): DrDrillRelatorioDTO {
  const conn = params.connectorResultado;
  const connErr = params.connectorErro || 'Connector offline ou sem suporte à OTA v2.6.57.';

  const pilarFila: DrDrillPilarDTO = conn
    ? {
        id: 'fila_webri',
        titulo: 'Fila em Contingência',
        alvo: 'SRVSQL\\WEBRI',
        ok: Boolean(conn.filaWebri.ok),
        duracaoMs: conn.filaWebri.duracaoMs,
        resumo: conn.filaWebri.ok
          ? `${conn.filaWebri.qtdProtocolos} protocolo(s) lido(s) sem SiplanIA`
          : 'Não foi possível ler a fila no WebRI',
        erro: conn.filaWebri.erro,
      }
    : {
        id: 'fila_webri',
        titulo: 'Fila em Contingência',
        alvo: 'SRVSQL\\WEBRI',
        ok: false,
        duracaoMs: 0,
        resumo: 'Falha de comunicação com o Connector',
        erro: connErr,
      };

  const pilarDossie: DrDrillPilarDTO = conn
    ? {
        id: 'dossie_contingencia',
        titulo: 'Dossiê em Contingência',
        alvo: 'SRVSQL\\WEBRI + SRVFILES',
        ok: Boolean(conn.dossieContingencia.ok),
        duracaoMs: conn.dossieContingencia.duracaoMs,
        resumo: conn.dossieContingencia.ok
          ? `Prot. ${conn.dossieContingencia.protocolo} · ${conn.dossieContingencia.qtdDocumentos} arq. · ${conn.dossieContingencia.qtdMatriculas} mat.`
          : `Dossiê indisponível para prot. ${conn.dossieContingencia.protocolo}`,
        erro: conn.dossieContingencia.erro,
      }
    : {
        id: 'dossie_contingencia',
        titulo: 'Dossiê em Contingência',
        alvo: 'SRVSQL\\WEBRI + SRVFILES',
        ok: false,
        duracaoMs: 0,
        resumo: 'Falha de comunicação com o Connector',
        erro: connErr,
      };

  const pilarPdf: DrDrillPilarDTO = conn
    ? {
        id: 'extracao_srvfiles',
        titulo: 'Extração Nativa PDF',
        alvo: 'SRVFILES · unpdf',
        ok: Boolean(conn.extracaoSrvfiles.ok),
        duracaoMs: conn.extracaoSrvfiles.duracaoMs,
        resumo: conn.extracaoSrvfiles.ok
          ? `${conn.extracaoSrvfiles.paginasLidas} pág(s) · ${conn.extracaoSrvfiles.totalCharsExtraidos.toLocaleString('pt-BR')} chars (${conn.extracaoSrvfiles.metodoExtracao || 'unpdf'})`
          : 'Extração nativa de PDF falhou',
        erro: conn.extracaoSrvfiles.erro,
      }
    : {
        id: 'extracao_srvfiles',
        titulo: 'Extração Nativa PDF',
        alvo: 'SRVFILES · unpdf',
        ok: false,
        duracaoMs: 0,
        resumo: 'Falha de comunicação com o Connector',
        erro: connErr,
      };

  const bk = params.backupLeitura;
  const pilarBackup: DrDrillPilarDTO = {
    id: 'backup_ocr_lv2',
    titulo: 'Backup OCR LV2',
    alvo: `Supabase ${bk.fonte === 'supabase_postgres_v2' ? 'Postgres v2' : 'Storage v1'}`,
    ok: Boolean(bk.ok),
    duracaoMs: bk.duracaoMs,
    resumo: bk.ok
      ? `Mat. ${bk.matriculaTeste} · ${bk.paginas} pág(s) · ${bk.chars.toLocaleString('pt-BR')} chars`
      : `Mat. ${bk.matriculaTeste} ainda não encontrada no backup`,
    erro: bk.erro ?? (bk.ok ? null : 'Bloco ainda não sincronizado no bucket privado.'),
  };

  const pilares: DrDrillPilarDTO[] = [pilarFila, pilarDossie, pilarPdf, pilarBackup];
  const pilaresAprovados = pilares.filter((p) => p.ok).length;
  const aprovado = pilaresAprovados === pilares.length;
  const sb = params.statusBackup;

  let recomendacaoExecutiva: string;
  if (aprovado && sb.situacao === 'PROTEGIDO') {
    recomendacaoExecutiva =
      'Continuidade de negócios homologada (4/4): em eventual queda do SRVSIPLANIA, a Mesa opera integralmente via WebRI + SRVFILES + Backup OCR LV2 com cobertura total.';
  } else if (aprovado) {
    recomendacaoExecutiva = `Fluxo de contingência homologado (4/4). Backup OCR LV2 em ${sb.situacao} (${sb.totalBlocos}/${sb.blocosEstimadosTotal} blocos · ${sb.coberturaPercent}%); o agendador automático da OTA v2.6.57 conclui a carga nas janelas de 21:30 e 02:30 BRT.`;
  } else {
    const falhos = pilares
      .filter((p) => !p.ok)
      .map((p) => p.titulo)
      .join(', ');
    recomendacaoExecutiva = `Atenção: ${pilaresAprovados}/4 pilares aprovados. Verificar: ${falhos}. Confirme se os conectores já estão na OTA v2.6.57.`;
  }

  return {
    executadoEm: conn?.executadoEm || new Date().toISOString(),
    aprovado,
    pilaresAprovados,
    totalPilares: pilares.length,
    duracaoTotalMs:
      params.duracaoTotalMs ??
      Math.max(
        conn?.duracaoTotalMs ?? 0,
        pilarBackup.duracaoMs,
      ),
    circuitoSiplaniaAberto: Boolean(conn?.circuitoSiplaniaAberto),
    janelaNoturnaAtiva: Boolean(conn?.janelaNoturnaAtiva),
    agendamentoNoturno: '21:30 e 02:30 BRT (janela segura 21:00–06:40)',
    coberturaBackup: {
      totalMatriculas: sb.totalMatriculas,
      totalPaginas: sb.totalPaginas,
      totalBlocos: sb.totalBlocos,
      blocosEstimadosTotal: sb.blocosEstimadosTotal,
      coberturaPercent: sb.coberturaPercent,
      totalMbGzip: sb.totalMbGzip,
      situacao: sb.situacao,
    },
    pilares,
    recomendacaoExecutiva,
  };
}

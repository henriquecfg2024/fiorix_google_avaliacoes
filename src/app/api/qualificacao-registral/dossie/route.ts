import { NextResponse } from 'next/server';
import { getTenantConnectorSettings } from '@/lib/connector/ha-manager';
import { buscarDossieQualificacaoViaConnector } from '@/lib/qualificacao-registral/connector-bridge';
import { consultarMatriculaOcrContingencia } from '@/lib/qualificacao-registral/lv2-ocr-provider';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const ctx = await requireQualificacaoAccess();
    const url = new URL(req.url);
    const idParam = url.searchParams.get('recepcaoProcessoId');
    const protocoloParam = url.searchParams.get('protocolo')?.trim();

    let recepcaoProcessoId: number | undefined;
    if (idParam) {
      const n = Number(idParam);
      if (!Number.isInteger(n) || n <= 0) {
        return NextResponse.json(
          { ok: false, error: 'recepcaoProcessoId inválido.' },
          { status: 400 },
        );
      }
      recepcaoProcessoId = n;
    }

    if (!recepcaoProcessoId && !protocoloParam) {
      return NextResponse.json(
        { ok: false, error: 'Informe recepcaoProcessoId ou protocolo.' },
        { status: 400 },
      );
    }

    if (protocoloParam && protocoloParam.length > 40) {
      return NextResponse.json(
        { ok: false, error: 'Protocolo excede o tamanho máximo permitido.' },
        { status: 400 },
      );
    }

    const haSettings = await getTenantConnectorSettings(ctx.tenantId).catch(() => null);
    const siplaniaMode: 'AUTO' | 'WEBRI_ONLY' =
      haSettings?.siplaniaContingencyMode === 'WEBRI_ONLY' ? 'WEBRI_ONLY' : 'AUTO';

    const res = await buscarDossieQualificacaoViaConnector({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      recepcaoProcessoId,
      numeroProtocolo: protocoloParam,
      siplaniaMode,
    });

    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: res.error, connectorId: res.connectorId },
        { status: res.statusHttp },
      );
    }

    if (!res.data?.dossie) {
      return NextResponse.json(
        { ok: false, error: 'Protocolo não encontrado no SRVSIPLANIA\\SiplanIA nem no WEBRI.' },
        { status: 404 },
      );
    }

    // Em Modo Contingência (ou matrícula sem Gêmeo), enriquece até 5 matrículas via Backup Storage Opção 1
    const dossie = res.data.dossie;
    let backupOcrAplicado = false;
    if (res.data.modoContingencia && dossie.matriculas.length > 0) {
      const alvos = dossie.matriculas.slice(0, 5);
      await Promise.all(
        alvos.map(async (mat) => {
          const matNum = Number.parseInt(String(mat.numeroMatricula).replace(/\D+/g, ''), 10);
          if (!Number.isInteger(matNum) || matNum <= 0) return;
          if (mat.titulares.length > 0 || mat.indisponibilidadesAtivas.length > 0) return;
          const bk = await consultarMatriculaOcrContingencia(ctx.tenantId, matNum).catch(() => null);
          if (!bk?.record) return;
          backupOcrAplicado = true;
          mat.titulares = bk.record.titulares.map((t) => ({
            nome: t.nome,
            documento: t.documento,
            tipoDocumento: t.tipoDocumento,
            percentual: t.percentual,
            dataAtualizacao: bk.record?.updatedAt ?? null,
          }));
          const inds = bk.record.indisponibilidades.map((ind) => ({
            tipo: ind.tipo,
            categoria: ind.categoria,
            nomeTitular: ind.nomeTitular,
            descricao: ind.descricao,
            atoReferencia: ind.atoReferencia,
            textoAtoCompleto: null,
            ativa: ind.ativa,
            dataAtualizacao: bk.record?.updatedAt ?? null,
          }));
          mat.indisponibilidadesAtivas = inds.filter((i) => i.ativa);
          mat.indisponibilidadesBaixadas = inds.filter((i) => !i.ativa);
          mat.filiacoes = bk.record.filiacoes.map((f) => ({
            tipo: f.tipo,
            origem: f.origem,
            matriculaVinculoNumero: f.matriculaVinculoNumero,
            ehMatricula: f.ehMatricula,
            descricao: f.descricao,
          }));
        }),
      );
    }

    return NextResponse.json(
      {
        ok: true,
        dossie,
        modoContingencia: Boolean(res.data.modoContingencia),
        origemDossie: res.data.origemDossie ?? 'SIPLANIA',
        motivoContingencia: res.data.motivoContingencia ?? null,
        backupOcrAplicado,
        coletadoEm: res.data.coletadoEm,
        acesso: {
          papelSistema: ctx.papelSistema,
          papelRegistral: ctx.papelRegistral,
          canHomologarGate: ctx.canHomologarGate,
        },
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao consultar o dossiê de Qualificação Registral.' },
      { status: 500 },
    );
  }
}

import { NextResponse } from 'next/server';
import { getTenantConnectorSettings } from '@/lib/connector/ha-manager';
import { buscarDossieQualificacaoViaConnector } from '@/lib/qualificacao-registral/connector-bridge';
import { consultarMatriculaOcrContingencia } from '@/lib/qualificacao-registral/lv2-ocr-provider';
import { enriquecerMatriculaDossieComBackupLv2Hibrido } from '@/lib/qualificacao-registral/lv2-hibrido-engine';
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

    // Leitura Híbrida Inteligente (Backup OCR LV2 + Regra de Ouro contra WebRI):
    // atua em Modo Contingência OU quando uma matrícula vier do SiplanIA sem titulares ou último ato.
    const dossie = res.data.dossie;
    let backupOcrAplicado = false;
    if (dossie.matriculas.length > 0) {
      const alvos = dossie.matriculas.slice(0, 5);
      await Promise.all(
        alvos.map(async (mat) => {
          const matNum = Number.parseInt(String(mat.numeroMatricula).replace(/\D+/g, ''), 10);
          if (!Number.isInteger(matNum) || matNum <= 0) return;
          const precisaEnriquecer =
            Boolean(res.data?.modoContingencia) ||
            mat.titulares.length === 0 ||
            mat.ultimoAtoSequencia === null;
          if (!precisaEnriquecer) return;
          const bk = await consultarMatriculaOcrContingencia(ctx.tenantId, matNum).catch(() => null);
          if (!bk?.record || bk.fonte === 'nenhuma') return;
          const resHibrido = enriquecerMatriculaDossieComBackupLv2Hibrido(mat, bk.record, bk.fonte);
          if (resHibrido.aplicado) {
            backupOcrAplicado = true;
          }
          if (
            resHibrido.avisoDesatualizado &&
            !dossie.avisosDegradacao.includes(resHibrido.avisoDesatualizado)
          ) {
            dossie.avisosDegradacao.push(resHibrido.avisoDesatualizado);
          }
        }),
      );
    }

    const backupOcrModo = backupOcrAplicado
      ? res.data.modoContingencia
        ? 'CONTINGENCIA'
        : 'HIBRIDO_ENRIQUECIMENTO'
      : null;

    return NextResponse.json(
      {
        ok: true,
        dossie,
        modoContingencia: Boolean(res.data.modoContingencia),
        origemDossie: res.data.origemDossie ?? 'SIPLANIA',
        motivoContingencia: res.data.motivoContingencia ?? null,
        backupOcrAplicado,
        backupOcrModo,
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

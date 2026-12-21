import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROUTE_ACCESS_INVENTORY } from '@/lib/access/route-access-inventory';
import {
  qualificacaoDocumentoOcrInput,
  qualificacaoDossieInput,
  qualificacaoFilaInput,
} from '@/lib/documental/contracts';
import { NAV_CATALOG_GROUPS } from '@/lib/nav-permissions/catalog';
import {
  mapearCaminhoSiplanParaConnector,
  mapearMatriculaLv2ParaConnector,
} from '@/lib/qualificacao-registral/document-viewer-bridge';

describe('Mesa de Qualificação Registral — Fatia Vertical', () => {
  it('valida os 3 contratos de job read-only no documental', () => {
    const connectorId = 'conn-7ri-01';
    expect(
      qualificacaoFilaInput.safeParse({
        connectorId,
        type: 'qualificacao_fila',
        query: JSON.stringify({ limit: 30 }),
      }).success,
    ).toBe(true);
    expect(
      qualificacaoDossieInput.safeParse({
        connectorId,
        type: 'qualificacao_dossie',
        query: JSON.stringify({ recepcaoProcessoId: 10 }),
      }).success,
    ).toBe(true);
    expect(
      qualificacaoDocumentoOcrInput.safeParse({
        connectorId,
        type: 'qualificacao_documento_ocr',
        query: JSON.stringify({ recepcaoDocumentoId: 20, paginaInicial: 1, limitePaginas: 10 }),
      }).success,
    ).toBe(true);
  });

  it('registra página e 3 APIs no inventário de rotas e no catálogo sem liberar RH/VISITANTE', () => {
    for (const key of [
      'app/(dashboard)/qualificacao-registral/page.tsx',
      'app/api/qualificacao-registral/fila/route.ts',
      'app/api/qualificacao-registral/dossie/route.ts',
      'app/api/qualificacao-registral/documento-ocr/route.ts',
    ]) {
      expect(ROUTE_ACCESS_INVENTORY[key]).toBeDefined();
    }

    const cvGroup = NAV_CATALOG_GROUPS.find((g) => g.id === 'cartorioVirtual');
    const item = cvGroup?.items.find((i) => i.id === 'qualificacao_registral_mesa');
    expect(item?.href).toBe('/qualificacao-registral');
    expect(item?.structuralRoles).not.toContain('RH');
    expect(item?.structuralRoles).not.toContain('VISITANTE');
  });

  it('mapeia caminhos do SiplanIA e matrículas LV2 com proteção contra path traversal', () => {
    expect(
      mapearCaminhoSiplanParaConnector(
        '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\00654000\\654165\\003-certidao-matricula-casamento_Jose_e_Liduina.pdf',
      ),
    ).toMatchObject({
      rootId: 'titulos_visualiza',
      relativePath: '00654000\\654165\\003-certidao-matricula-casamento_Jose_e_Liduina.pdf',
      kind: 'pdf',
    });

    expect(
      mapearCaminhoSiplanParaConnector(
        '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\00654000\\654165\\scan.tif',
      ),
    ).toMatchObject({ rootId: 'titulos_visualiza', kind: 'ken_tif' });

    expect(
      mapearCaminhoSiplanParaConnector(
        '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\00654000\\654165\\foto.jpeg',
      ),
    ).toMatchObject({ rootId: 'titulos_visualiza', kind: 'image' });

    expect(
      mapearCaminhoSiplanParaConnector(
        'K:\\IMAGENS\\Titulos_Online\\AC\\AC001\\titulo.pdf',
      ),
    ).toMatchObject({
      rootId: 'titulos_online',
      relativePath: 'AC\\AC001\\titulo.pdf',
      kind: 'pdf',
    });

    expect(
      mapearCaminhoSiplanParaConnector(
        '\\\\srvfiles\\SIPLAN\\SiplanIA\\ArmazenamentoDocumentos\\00000000\\2\\001.pdf',
      ),
    ).toBeNull();

    expect(
      mapearCaminhoSiplanParaConnector(
        '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\..\\..\\secret.pdf',
      ),
    ).toBeNull();

    expect(mapearMatriculaLv2ParaConnector('266433')).toMatchObject({
      rootId: 'livro2',
      relativePath: '00266000\\00266433.KEN',
      fileName: '00266433.KEN',
      kind: 'ken_tif',
      bloco: '00266000',
    });

    expect(mapearMatriculaLv2ParaConnector('')).toBeNull();
    expect(mapearMatriculaLv2ParaConnector('0')).toBeNull();
    expect(mapearMatriculaLv2ParaConnector('abc')).toBeNull();
  });

  it('MesaQualificacaoClient mantém tema claro/escuro e bloqueia escrita em .KEN', () => {
    const clientPath = path.join(
      process.cwd(),
      'src/components/qualificacao-registral/MesaQualificacaoClient.tsx',
    );
    const src = fs.readFileSync(clientPath, 'utf8');
    expect(src).not.toMatch(/(?<!dark:)bg-\[#0B1020\]/);
    expect(src).toContain('dark:bg-[#0B1020]');
    expect(src).toContain('Zero Escrita em .KEN');
    expect(src).toContain('[PRÉVIA / NÃO ASSENTADA]');
    expect(src).not.toMatch(/<header[\s>]/i);
    expect(src).not.toMatch(/<nav[\s>]/i);
    expect(src).toContain('Aguardando robô');
    expect(src).toContain('Ocultar Certidões');
    expect(src).toContain('Carregar mais antigos');
    expect(src).toContain('Imagem .KEN');
    expect(src).toContain('Original');
    expect(src).toContain('construirUrlIframePdf');
  });
});

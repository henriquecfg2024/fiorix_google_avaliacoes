import { describe, expect, it, vi } from 'vitest';
import {
  MAX_MULTIMODAL_PDF_BYTES,
  MAX_TITULO_FILE_BYTES,
  extrairTextosTituloSrvfilesReadOnly,
  resolveTituloPathOnSrvfiles,
} from '../src/services/qualificacao-extrair-titulo-srvfiles';
import type { DocumentRoot } from '../src/services/document-search';

const ROOTS: DocumentRoot[] = [
  { id: 'titulos_visualiza', path: 'K:\\IMAGENS\\TITULOS-VISUALIZA', label: 'Títulos Visualiza' },
  { id: 'titulos_online', path: 'K:\\IMAGENS\\TITULOS_ONLINE', label: 'Títulos Online' },
  { id: 'imagens', path: 'K:\\IMAGENS', label: 'Imagens' },
];

describe('Fase C — extração read-only nativa de PDF (unpdf) e DOCX no SRVFILES', () => {
  it('resolveTituloPathOnSrvfiles bloqueia traversal, bytes nulos e dois-pontos relativos', async () => {
    expect(
      await resolveTituloPathOnSrvfiles(
        '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\..\\..\\Windows\\win.ini',
        ROOTS,
      ),
    ).toBeNull();
    expect(
      await resolveTituloPathOnSrvfiles(
        '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\00652000\\652771\\doc.pdf\0.png',
        ROOTS,
      ),
    ).toBeNull();
    expect(
      await resolveTituloPathOnSrvfiles(
        '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\C:\\secret.pdf',
        ROOTS,
      ),
    ).toBeNull();
    expect(
      await resolveTituloPathOnSrvfiles('\\\\OUTRO_SERVIDOR\\share\\doc.pdf', ROOTS),
    ).toBeNull();
  });

  it('prioriza título principal (até 15 págs) antes de anexos (até 4 págs) e ignora .ken', async () => {
    const pdfCalls: Array<{ absPath: string; maxPages: number }> = [];
    const res = await extrairTextosTituloSrvfilesReadOnly(
      {
        numeroProtocolo: 652771,
        caminhosPreferenciais: [
          {
            nomeArquivo: '42212.ken',
            caminhoArquivo: '\\\\SRVFILES\\imagens\\IMAGENS\\LV2\\42212.ken',
            isTitulo: false,
          },
          {
            nomeArquivo: 'VALOR_VENAL_2026.pdf',
            caminhoArquivo:
              '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\00652000\\652771\\VALOR_VENAL_2026.pdf',
            isTitulo: false,
          },
          {
            nomeArquivo: 'TRASLADO_P_56389682.pdf',
            caminhoArquivo:
              '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\00652000\\652771\\TRASLADO_P_56389682.pdf',
            isTitulo: true,
          },
        ],
      },
      ROOTS,
      {
        resolvePath: async (raw) => {
          if (!raw) return null;
          return {
            absPath: `MOCK:${raw}`,
            rootId: 'titulos_visualiza',
            relativePath: raw.split('\\').slice(-3).join('\\'),
          };
        },
        stat: async () => ({ isFile: () => true, size: 120_000 }),
        extractPdfNative: async (absPath, maxPages) => {
          pdfCalls.push({ absPath, maxPages });
          return {
            totalPages: 9,
            pages: [
              {
                numeroPagina: 1,
                texto:
                  'ESCRITURA PUBLICA DE INVENTARIO E PARTILHA referente a matricula n. 42.212 e contribuinte IPTU 029.023.0048-4 do 7o Oficial de Registro de Imoveis.',
              },
            ],
          };
        },
      },
    );

    expect(res.ok).toBe(true);
    expect(res.documentos).toHaveLength(2);
    expect(res.documentos[0].nomeArquivo).toBe('TRASLADO_P_56389682.pdf');
    expect(res.documentos[0].isTitulo).toBe(true);
    expect(res.documentos[0].metodoExtracao).toBe('pdf_native_unpdf');
    expect(res.documentos[1].nomeArquivo).toBe('VALOR_VENAL_2026.pdf');
    expect(res.documentos[1].isTitulo).toBe(false);
    expect(pdfCalls[0].maxPages).toBe(15);
    expect(pdfCalls[1].maxPages).toBe(4);
    expect(res.totalCharsExtraidos).toBeGreaterThan(100);
  });

  it('aciona Tier 2 multimodal base64 para título principal escaneado <= 5 MB e bloqueia acima de 5 MB', async () => {
    const fakePdfBytes = Buffer.from('%PDF-1.7 fake scanned deed');
    const res = await extrairTextosTituloSrvfilesReadOnly(
      {
        numeroProtocolo: 652771,
        caminhosPreferenciais: [
          {
            nomeArquivo: 'ESCRITURA_ESCANEADA.pdf',
            caminhoArquivo: '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\1\\ESCRITURA_ESCANEADA.pdf',
            isTitulo: true,
          },
          {
            nomeArquivo: 'ANEXO_ESCANEADO.pdf',
            caminhoArquivo: '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\1\\ANEXO_ESCANEADO.pdf',
            isTitulo: false,
          },
        ],
      },
      ROOTS,
      {
        resolvePath: async (raw) =>
          raw ? { absPath: raw, rootId: 'titulos_visualiza', relativePath: 'x' } : null,
        stat: async () => ({ isFile: () => true, size: 1_200_000 }),
        extractPdfNative: async () => ({ totalPages: 4, pages: [] }),
        readFileBuffer: async () => fakePdfBytes,
      },
    );

    expect(res.documentos[0].metodoExtracao).toBe('pdf_multimodal_base64');
    expect(res.documentos[0].pdfBase64Fallback).toBe(fakePdfBytes.toString('base64'));
    expect(res.documentos[1].metodoExtracao).toBe('pdf_native_unpdf');
    expect(res.documentos[1].pdfBase64Fallback).toBeUndefined();

    // Título principal > 5 MB não envia base64
    const resBig = await extrairTextosTituloSrvfilesReadOnly(
      {
        numeroProtocolo: 652771,
        caminhosPreferenciais: [
          {
            nomeArquivo: 'ESCRITURA_ESCANEADA_GRANDE.pdf',
            caminhoArquivo:
              '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\1\\ESCRITURA_ESCANEADA_GRANDE.pdf',
            isTitulo: true,
          },
        ],
      },
      ROOTS,
      {
        resolvePath: async (raw) =>
          raw ? { absPath: raw, rootId: 'titulos_visualiza', relativePath: 'x' } : null,
        stat: async () => ({ isFile: () => true, size: MAX_MULTIMODAL_PDF_BYTES + 1024 }),
        extractPdfNative: async () => ({ totalPages: 12, pages: [] }),
      },
    );

    expect(resBig.documentos[0].metodoExtracao).toBe('pdf_native_unpdf');
    expect(resBig.documentos[0].pdfBase64Fallback).toBeUndefined();
  });

  it('rejeita arquivo acima de 18 MB por item sem derrubar o lote e trunca texto longo preservando extremos', async () => {
    const bigText = `INICIO ${'A'.repeat(6000)} FIM_MATRICULA_42212`;
    const res = await extrairTextosTituloSrvfilesReadOnly(
      {
        numeroProtocolo: 652771,
        maxCharsPorDoc: 2000,
        caminhosPreferenciais: [
          {
            nomeArquivo: 'ESCRITURA_GIGANTE.pdf',
            caminhoArquivo: '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\1\\ESCRITURA_GIGANTE.pdf',
            isTitulo: true,
          },
          {
            nomeArquivo: 'CONTRATO_LONGO.docx',
            caminhoArquivo: '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\1\\CONTRATO_LONGO.docx',
            isTitulo: false,
          },
        ],
      },
      ROOTS,
      {
        resolvePath: async (raw) =>
          raw ? { absPath: raw, rootId: 'titulos_visualiza', relativePath: 'x' } : null,
        stat: async (absPath) => ({
          isFile: () => true,
          size: absPath.includes('GIGANTE') ? MAX_TITULO_FILE_BYTES + 1024 : 50_000,
        }),
        extractDocxRawText: async () => bigText,
      },
    );

    expect(res.ok).toBe(true);
    expect(res.documentos).toHaveLength(2);
    expect(res.documentos[0].metodoExtracao).toBe('erro');
    expect(res.documentos[0].erro).toContain('18 MB');
    expect(res.documentos[1].metodoExtracao).toBe('docx_raw');
    expect(res.documentos[1].truncado).toBe(true);
    expect(res.documentos[1].texto).toContain('INICIO');
    expect(res.documentos[1].texto).toContain('FIM_MATRICULA_42212');
    expect(res.documentos[1].texto.length).toBeLessThanOrEqual(2000);
  });

  it('aciona varredura no SRVFILES quando caminhosPreferenciais está vazio', async () => {
    const scanMock = vi.fn(async () => [
      {
        id: 1,
        recepcaoProcessosId: 1_000_652_771,
        nomeArquivo: 'TRASLADO_SCAN.pdf',
        caminhoArquivo:
          '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\00652000\\652771\\TRASLADO_SCAN.pdf',
        origemArmazenamento: 'srvfiles_titulos_visualiza',
        isTitulo: true,
        isReurb: false,
        entrada: 1,
        qtdPaginasOcr: 0,
      },
    ]);

    const res = await extrairTextosTituloSrvfilesReadOnly(
      { numeroProtocolo: 652771 },
      ROOTS,
      {
        escanearProtocolo: scanMock,
        resolvePath: async (raw) =>
          raw ? { absPath: raw, rootId: 'titulos_visualiza', relativePath: '652771/TRASLADO_SCAN.pdf' } : null,
        stat: async () => ({ isFile: () => true, size: 80_000 }),
        extractPdfNative: async () => ({
          totalPages: 2,
          pages: [
            {
              numeroPagina: 1,
              texto:
                'Imovel cadastrado sob contribuinte IPTU 029.023.0048-4 perante a Prefeitura de Sao Paulo e matricula 42.212 do 7o Oficial.',
            },
          ],
        }),
      },
    );

    expect(scanMock).toHaveBeenCalledTimes(1);
    expect(res.documentos).toHaveLength(1);
    expect(res.documentos[0].metodoExtracao).toBe('pdf_native_unpdf');
    expect(res.documentos[0].texto).toContain('029.023.0048-4');
  });
});

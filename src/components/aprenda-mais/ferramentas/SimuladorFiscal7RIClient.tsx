'use client';

import React, { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Calculator, Download, FileText, Save, ShieldCheck } from 'lucide-react';
import {
  formatCentsBrl,
  formatPpmPercent,
  parseMoneyInputToCents,
  parsePercentInputToPpm,
  simulate7RI,
  sumColunasTabelaSP,
  type BaseCenario,
  type CobrancaModo,
  type CompetenciaRates,
  type CreditoModo,
  type RoundingMode,
} from '@/lib/aprenda-mais/ferramentas/simulador-fiscal-7ri/taxEngine7RI';

export interface SimuladorTaxRateProp {
  tributo: string;
  aliquotaPpm: number;
  vigenciaInicio: string;
  vigenciaFim: string | null;
  splitObrigatorio: boolean;
}

interface SimuladorFiscal7RIClientProps {
  temaId?: string;
  taxRates: SimuladorTaxRateProp[];
}

const DEFAULT_COLUMNS = {
  registrador: '3.125,00',
  estado: '800,00',
  sefaz: '400,00',
  tribunalJustica: '300,00',
  ministerioPublico: '150,00',
  fundoRegCivil: '125,00',
  santaCasa: '100,00',
  municipio: '0,00',
};

const COLUMN_LABELS: Array<{ key: keyof typeof DEFAULT_COLUMNS; label: string }> = [
  { key: 'registrador', label: '1. Registrador / Tabelião' },
  { key: 'estado', label: '2. Estado' },
  { key: 'sefaz', label: '3. Secretaria da Fazenda' },
  { key: 'tribunalJustica', label: '4. Tribunal de Justiça' },
  { key: 'ministerioPublico', label: '5. Ministério Público' },
  { key: 'fundoRegCivil', label: '6. Fundo do Registro Civil' },
  { key: 'santaCasa', label: '7. Santa Casa' },
  { key: 'municipio', label: '8. Município (ex-ISS)' },
];

export function SimuladorFiscal7RIClient({
  temaId,
  taxRates,
}: SimuladorFiscal7RIClientProps) {
  const activeRates: CompetenciaRates = useMemo(() => {
    const cbs = taxRates.find((r) => r.tributo === 'CBS')?.aliquotaPpm ?? 104_000;
    const ibsUf = taxRates.find((r) => r.tributo === 'IBS_UF')?.aliquotaPpm ?? 500;
    const ibsMun = taxRates.find((r) => r.tributo === 'IBS_MUN')?.aliquotaPpm ?? 500;
    const splitObrigatorio = taxRates.some((r) => r.splitObrigatorio);
    return { cbsPpm: cbs, ibsUfPpm: ibsUf, ibsMunPpm: ibsMun, splitObrigatorio };
  }, [taxRates]);

  const [totalStr, setTotalStr] = useState('5.000,00');
  const [rateioModo, setRateioModo] = useState<'ESTIMATIVA' | 'POR_COLUNA'>('ESTIMATIVA');
  const [percentOficialStr, setPercentOficialStr] = useState('62,5');
  const [municipioStr, setMunicipioStr] = useState('0,00');
  const [colsStr, setColsStr] = useState(DEFAULT_COLUMNS);
  const [baseCenario, setBaseCenario] = useState<BaseCenario>('LIQUIDA');
  const [cobrancaModo, setCobrancaModo] = useState<CobrancaModo>('POR_FORA');
  const [roundingMode, setRoundingMode] = useState<RoundingMode>('LEI_SP_11331_3A_CASA');
  const [creditoModo, setCreditoModo] = useState<CreditoModo>('COMPRAS');
  const [creditoStr, setCreditoStr] = useState('120,00');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const computed = useMemo(() => {
    try {
      let totalCents = 0n;
      let oficialCents = 0n;
      let municipioCents = 0n;

      if (rateioModo === 'POR_COLUNA') {
        const parsedCols = {
          registrador: parseMoneyInputToCents(colsStr.registrador),
          estado: parseMoneyInputToCents(colsStr.estado),
          sefaz: parseMoneyInputToCents(colsStr.sefaz),
          tribunalJustica: parseMoneyInputToCents(colsStr.tribunalJustica),
          ministerioPublico: parseMoneyInputToCents(colsStr.ministerioPublico),
          fundoRegCivil: parseMoneyInputToCents(colsStr.fundoRegCivil),
          santaCasa: parseMoneyInputToCents(colsStr.santaCasa),
          municipio: parseMoneyInputToCents(colsStr.municipio),
        };
        if (Object.values(parsedCols).some((v) => v === null)) {
          return {
            ok: false as const,
            error: 'Informe valores monetários válidos (até R$ 100 mi e 2 casas decimais) em todas as colunas.',
          };
        }
        const sumCols = sumColunasTabelaSP({
          registrador: parsedCols.registrador!,
          estado: parsedCols.estado!,
          sefaz: parsedCols.sefaz!,
          tribunalJustica: parsedCols.tribunalJustica!,
          ministerioPublico: parsedCols.ministerioPublico!,
          fundoRegCivil: parsedCols.fundoRegCivil!,
          santaCasa: parsedCols.santaCasa!,
          municipio: parsedCols.municipio!,
        });
        totalCents = sumCols.totalCents;
        oficialCents = sumCols.oficialCents;
        municipioCents = sumCols.municipioCents;
      } else {
        const tot = parseMoneyInputToCents(totalStr);
        const pct = parsePercentInputToPpm(percentOficialStr);
        const mun = parseMoneyInputToCents(municipioStr);
        if (tot === null) {
          return {
            ok: false as const,
            error: 'Valor total da guia inválido (máx. R$ 100.000.000,00, até 2 casas decimais).',
          };
        }
        if (pct === null) {
          return {
            ok: false as const,
            error: 'Percentual do Oficial inválido (0 a 100%, até 4 casas decimais).',
          };
        }
        if (mun === null) {
          return { ok: false as const, error: 'Valor da coluna Município inválido.' };
        }
        totalCents = tot;
        oficialCents = (tot * BigInt(pct)) / 1_000_000n;
        municipioCents = mun;
      }

      const cred = parseMoneyInputToCents(creditoStr);
      if (cred === null) {
        return { ok: false as const, error: 'Valor de créditos/compras inválido.' };
      }

      const res = simulate7RI({
        totalCents,
        oficialCents,
        municipioCents,
        base: baseCenario,
        cobranca: cobrancaModo,
        creditoModo,
        creditoValorCents: cred,
        rates: activeRates,
        roundingMode,
      });

      return { ok: true as const, res };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Erro nos parâmetros da simulação.',
      };
    }
  }, [
    rateioModo,
    colsStr,
    totalStr,
    percentOficialStr,
    municipioStr,
    creditoStr,
    baseCenario,
    cobrancaModo,
    creditoModo,
    activeRates,
    roundingMode,
  ]);

  function handleExportPdf() {
    if (!computed.ok) return;
    const { res } = computed;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('FIORIX · Simulador Fiscal 7º RI (Jan/2027)', 48, 56);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const lines = [
      `Cenário de Base: ${res.baseCenario} | Cobrança: ${res.cobranca} | Arredondamento: ${res.roundingMode}`,
      `Total da Guia: ${formatCentsBrl(res.totalCents)} | Parcela Oficial: ${formatCentsBrl(res.oficialCents)} | Repasses SP: ${formatCentsBrl(res.repassesCents)}`,
      `Base Tributável: ${formatCentsBrl(res.baseTributavelCents)} | Município (ex-ISS): ${formatCentsBrl(res.municipioCents)}`,
      `CBS (${formatPpmPercent(res.rates.cbsPpm)}): ${formatCentsBrl(res.taxes.cbs)}`,
      `IBS UF (${formatPpmPercent(res.rates.ibsUfPpm)}): ${formatCentsBrl(res.taxes.ibsUf)} | IBS Mun (${formatPpmPercent(res.rates.ibsMunPpm)}): ${formatCentsBrl(res.taxes.ibsMun)}`,
      `Total IBS/CBS a recolher (apuração): ${formatCentsBrl(res.recolherApuracaoCents)} | Split retido: ${formatCentsBrl(res.splitRetidoCents)}`,
      `Créditos apurados: ${formatCentsBrl(res.credTotalCents)} | Saldo líquido na apuração: ${formatCentsBrl(res.saldoApuracaoCents)}`,
      `Usuário paga: ${formatCentsBrl(res.usuarioPagaCents)} | Caixa Líquido 7º RI: ${formatCentsBrl(res.caixaOficialCents)}`,
      'Ferramenta de apoio interno. Não substitui parecer jurídico/contábil.',
    ];
    let y = 92;
    for (const line of lines) {
      doc.text(doc.splitTextToSize(line, 500), 48, y);
      y += 22;
    }
    doc.save('simulador-fiscal-7ri-jan2027.pdf');
    setStatusMessage('Parecer em PDF gerado.');
  }

  async function handleExportCsv() {
    if (!computed.ok) return;
    const { res } = computed;
    const rows = [
      ['Campo', 'Valor'],
      ['Total Guia', formatCentsBrl(res.totalCents)],
      ['Parcela Oficial', formatCentsBrl(res.oficialCents)],
      ['Repasses SP', formatCentsBrl(res.repassesCents)],
      ['Base Tributavel', formatCentsBrl(res.baseTributavelCents)],
      ['CBS', formatCentsBrl(res.taxes.cbs)],
      ['IBS UF', formatCentsBrl(res.taxes.ibsUf)],
      ['IBS Mun', formatCentsBrl(res.taxes.ibsMun)],
      ['Recolher Apuracao', formatCentsBrl(res.recolherApuracaoCents)],
      ['Split Retido', formatCentsBrl(res.splitRetidoCents)],
      ['Creditos', formatCentsBrl(res.credTotalCents)],
      ['Saldo Apuracao', formatCentsBrl(res.saldoApuracaoCents)],
      ['Caixa Liquido 7RI', formatCentsBrl(res.caixaOficialCents)],
    ];
    const response = await fetch('/api/aprenda-mais/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo: 'SIMULACAO', rows }),
    });
    if (!response.ok) {
      setStatusMessage('Não foi possível exportar o CSV.');
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'simulador-fiscal-7ri.csv';
    link.click();
    URL.revokeObjectURL(url);
    setStatusMessage('CSV exportado com segurança.');
  }

  async function handleSaveSimulation() {
    if (!computed.ok) return;
    setSaving(true);
    setStatusMessage(null);
    try {
      const effectiveTotalStr =
        rateioModo === 'POR_COLUNA'
          ? (Number(computed.res.totalCents) / 100).toFixed(2).replace('.', ',')
          : totalStr;
      const effectiveOficialStr =
        rateioModo === 'POR_COLUNA'
          ? (Number(computed.res.oficialCents) / 100).toFixed(2).replace('.', ',')
          : undefined;
      const effectiveMunicipioStr =
        rateioModo === 'POR_COLUNA' ? colsStr.municipio : municipioStr;

      const res = await fetch('/api/aprenda-mais/simulacoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          temaId,
          salvar: true,
          totalStr: effectiveTotalStr,
          oficialStr: effectiveOficialStr,
          municipioStr: effectiveMunicipioStr,
          percentOficialStr: rateioModo === 'ESTIMATIVA' ? percentOficialStr : undefined,
          rateioModo,
          baseCenario,
          cobrancaModo,
          roundingMode,
          creditoModo,
          creditoStr,
          competencia: '2027-01-01',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Falha ao salvar simulação.');
      }
      setStatusMessage('Simulação salva no histórico do usuário.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Erro ao salvar simulação.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Calculator className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            Simulador de Segregação e Recolhimento (Jan/2027 — fase de adaptação)
          </h3>
          <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-1">
            Alíquotas: CBS {formatPpmPercent(activeRates.cbsPpm)} • IBS UF{' '}
            {formatPpmPercent(activeRates.ibsUfPpm)} • IBS Mun{' '}
            {formatPpmPercent(activeRates.ibsMunPpm)} • selo A_VALIDAR
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={!computed.ok}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            Parecer PDF
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!computed.ok}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={handleSaveSimulation}
            disabled={!computed.ok || saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            {saving ? 'Salvando...' : 'Salvar simulação'}
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-xl border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-xs text-blue-800 dark:text-blue-200"
        >
          {statusMessage}
        </div>
      )}

      <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div>
          <label
            htmlFor="sim-total"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Valor total da guia / ato (R$)
          </label>
          <input
            id="sim-total"
            value={rateioModo === 'POR_COLUNA' && computed.ok ? formatCentsBrl(computed.res.totalCents).replace('R$ ', '') : totalStr}
            onChange={(e) => setTotalStr(e.target.value)}
            disabled={rateioModo === 'POR_COLUNA'}
            inputMode="decimal"
            maxLength={18}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-sm disabled:opacity-60"
          />
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Rateio da Tabela SP
          </span>
          <div className="flex gap-1" role="group" aria-label="Rateio da Tabela SP">
            <button
              type="button"
              aria-pressed={rateioModo === 'ESTIMATIVA'}
              onClick={() => setRateioModo('ESTIMATIVA')}
              className={`flex-1 px-2 py-2 rounded-xl border text-xs font-medium ${
                rateioModo === 'ESTIMATIVA'
                  ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              Estimativa (%)
            </button>
            <button
              type="button"
              aria-pressed={rateioModo === 'POR_COLUNA'}
              onClick={() => setRateioModo('POR_COLUNA')}
              className={`flex-1 px-2 py-2 rounded-xl border text-xs font-medium ${
                rateioModo === 'POR_COLUNA'
                  ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              Por coluna (8)
            </button>
          </div>
        </div>

        {rateioModo === 'ESTIMATIVA' ? (
          <div>
            <label
              htmlFor="sim-perc"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Parcela do Oficial (%) — estimativa
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                id="sim-perc"
                value={percentOficialStr}
                onChange={(e) => setPercentOficialStr(e.target.value)}
                inputMode="decimal"
                maxLength={8}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-sm"
              />
              <input
                aria-label="Município (ex-ISS) em reais"
                value={municipioStr}
                onChange={(e) => setMunicipioStr(e.target.value)}
                inputMode="decimal"
                placeholder="Mun R$"
                maxLength={14}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-sm"
              />
            </div>
          </div>
        ) : (
          <div className="flex items-end">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Total apurado automaticamente pela soma das 8 colunas padronizadas (Comunicado ANOREG/SP
              11/12/2026).
            </p>
          </div>
        )}

        <div>
          <label
            htmlFor="sim-cred"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            {creditoModo === 'COMPRAS'
              ? 'Compras com crédito (R$) — estimativa'
              : 'Crédito fiscal apropriado (R$)'}
          </label>
          <div className="flex gap-1.5">
            <input
              id="sim-cred"
              value={creditoStr}
              onChange={(e) => setCreditoStr(e.target.value)}
              inputMode="decimal"
              maxLength={18}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-sm"
            />
            <select
              aria-label="Modo de crédito"
              value={creditoModo}
              onChange={(e) => setCreditoModo(e.target.value as CreditoModo)}
              className="px-2 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              <option value="COMPRAS">Compras (est.)</option>
              <option value="APROPRIADO">Crédito</option>
            </select>
          </div>
        </div>
      </div>

      {rateioModo === 'POR_COLUNA' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Informe os valores das 8 colunas na ordem oficial do Comunicado ANOREG/SP (11/12/2026). A
            coluna <strong>Município</strong> é excluída da base no cenário padrão.
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {COLUMN_LABELS.map((col) => (
              <div key={col.key}>
                <label
                  htmlFor={`col-${col.key}`}
                  className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  {col.label}
                </label>
                <input
                  id={`col-${col.key}`}
                  value={colsStr[col.key]}
                  onChange={(e) =>
                    setColsStr((prev) => ({ ...prev, [col.key]: e.target.value }))
                  }
                  inputMode="decimal"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Cenário de base
          </span>
          <div className="flex flex-col gap-1" role="group" aria-label="Cenário de base">
            {(
              [
                ['TABELA_SP_EXCETO_MUNICIPIO', 'Tabela SP exceto Município (11/12)'],
                ['LIQUIDA', 'Líquida (tese Oficial)'],
                ['BRUTA', 'Bruta (literal total)'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={baseCenario === key}
                onClick={() => setBaseCenario(key)}
                className={`px-2.5 py-1.5 rounded-lg border text-left text-xs font-medium ${
                  baseCenario === key
                    ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Modo de cobrança
          </span>
          <div className="flex flex-col gap-1" role="group" aria-label="Modo de cobrança">
            {(
              [
                ['POR_FORA', 'Por fora (acresce ao usuário)'],
                ['ABSORVIDO', 'Absorvido na guia'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={cobrancaModo === key}
                onClick={() => setCobrancaModo(key)}
                className={`px-2.5 py-1.5 rounded-lg border text-left text-xs font-medium ${
                  cobrancaModo === key
                    ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Arredondamento
          </span>
          <div className="flex flex-col gap-1" role="group" aria-label="Arredondamento">
            {(
              [
                ['LEI_SP_11331_3A_CASA', 'Lei SP 11.331/02 (3ª casa ≤5↓ / ≥6↑)'],
                ['ROUND_HALF_UP', 'Clássico (meio-para-cima)'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={roundingMode === key}
                onClick={() => setRoundingMode(key)}
                className={`px-2.5 py-1.5 rounded-lg border text-left text-xs font-medium ${
                  roundingMode === key
                    ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Forma de recolhimento
          </span>
          <div className="px-3 py-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
            {activeRates.splitObrigatorio
              ? 'Split payment obrigatório na liquidação'
              : 'Por apuração — sem split payment em jan/2027'}
          </div>
        </div>
      </div>

      {!computed.ok ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300"
        >
          {computed.error}
        </div>
      ) : (
        <>
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Repasses SP (Conta Custódia)</p>
              <p className="text-xl font-bold font-mono text-amber-700 dark:text-amber-300 mt-1">
                {formatCentsBrl(computed.res.repassesCents)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Base Tributável</p>
              <p className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                {formatCentsBrl(computed.res.baseTributavelCents)}
              </p>
            </div>
            <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-4">
              <p className="text-xs text-blue-700 dark:text-blue-300">
                IBS/CBS a recolher (apuração)
              </p>
              <p className="text-xl font-bold font-mono text-blue-800 dark:text-blue-200 mt-1">
                {formatCentsBrl(computed.res.recolherApuracaoCents)}
              </p>
              <p className="text-[11px] font-mono text-blue-700/80 dark:text-blue-300/80 mt-0.5">
                Split retido: {formatCentsBrl(computed.res.splitRetidoCents)}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <p className="text-xs text-emerald-700 dark:text-emerald-300">Caixa Líquido 7º RI</p>
              <p className="text-xl font-bold font-mono text-emerald-800 dark:text-emerald-200 mt-1">
                {formatCentsBrl(computed.res.caixaOficialCents)}
              </p>
              <p className="text-[11px] font-mono text-emerald-700/80 dark:text-emerald-300/80 mt-0.5">
                Usuário paga: {formatCentsBrl(computed.res.usuarioPagaCents)}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-start gap-3 text-xs sm:text-sm text-emerald-900 dark:text-emerald-200">
            <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <strong>Proteção da segregação:</strong> diferença tributária evitada frente à base
              bruta = <span className="font-mono font-bold">{formatCentsBrl(computed.res.protecaoSegregacaoCents)}</span>{' '}
              (tributo sobre repasses no comparativo líquido × bruto:{' '}
              <span className="font-mono">{formatCentsBrl(computed.res.tributoSobreRepassesCents)}</span>).
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="bg-slate-100 dark:bg-slate-800/70 px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">
              Quadro de Apuração Mensal (Provisão NFS-e − Créditos)
            </div>
            <div className="p-4 grid sm:grid-cols-3 gap-4 text-xs">
              <div className="space-y-1">
                <p className="text-slate-500 dark:text-slate-400">Débitos Provisionados</p>
                <p className="font-mono">CBS (10,4%): {formatCentsBrl(computed.res.taxes.cbs)}</p>
                <p className="font-mono">IBS UF (0,05%): {formatCentsBrl(computed.res.taxes.ibsUf)}</p>
                <p className="font-mono">IBS Mun (0,05%): {formatCentsBrl(computed.res.taxes.ibsMun)}</p>
              </div>
              <div className="space-y-1">
                <p className="text-slate-500 dark:text-slate-400">
                  (-) Créditos de Insumos{' '}
                  {computed.res.credIsEstimativa && (
                    <span className="text-amber-600 dark:text-amber-400">(estimativa)</span>
                  )}
                </p>
                <p className="font-mono">Crédito CBS: {formatCentsBrl(computed.res.credCbsCents)}</p>
                <p className="font-mono">Crédito IBS: {formatCentsBrl(computed.res.credIbsCents)}</p>
                {computed.res.credIsEstimativa && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Estimativa — o crédito real é o tributo destacado na nota do fornecedor.
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <p className="text-slate-500 dark:text-slate-400">Saldo Líquido da Apuração</p>
                <p className="text-lg font-bold font-mono text-slate-900 dark:text-slate-100">
                  {formatCentsBrl(computed.res.saldoApuracaoCents)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Recolhido pelo Oficial na apuração (sem retenção automática no PSP em jan/2027).
                </p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

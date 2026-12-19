'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  Compass,
  ExternalLink,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { MatriculaLink } from '@/components/ui/EntityLinks';
import {
  isSicarSpEstadual,
  validarImovelIndividualOnrV130,
} from '@/lib/mapa-registral/onr-validator';
import type {
  MapaRegistralCadastroImovelDTO,
  MapaRegistralItemDTO,
} from '@/lib/mapa-registral/types';
import { labelItemStatus, labelNatureza } from './mapa-registral-ui-helpers';

interface MapaRegistralDetalheModalProps {
  itemId: string | null;
  cns: string;
  canEdit: boolean;
  competenciaFechada?: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

export function MapaRegistralDetalheModal({
  itemId,
  cns,
  canEdit: rawCanEdit,
  competenciaFechada = false,
  onClose,
  onUpdated,
}: MapaRegistralDetalheModalProps) {
  const canEdit = rawCanEdit && !competenciaFechada;
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [item, setItem] = useState<MapaRegistralItemDTO | null>(null);
  const [memoria, setMemoria] = useState<MapaRegistralCadastroImovelDTO | null>(null);
  const [payloadText, setPayloadText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  // Campos estruturados rápidos sincronizados com payloadJson
  const [carFederal, setCarFederal] = useState('');
  const [aplicarMesmoSicar, setAplicarMesmoSicar] = useState(false);
  const [cib, setCib] = useState('');
  const [codSncr, setCodSncr] = useState('');
  const [cnm, setCnm] = useState('');
  const [nomeImovel, setNomeImovel] = useState('');
  const [cif, setCif] = useState('');
  const [cepUrbano, setCepUrbano] = useState('');
  const [logradouroUrbano, setLogradouroUrbano] = useState('');
  const [numeroUrbano, setNumeroUrbano] = useState('');
  const [tipoLogradouroUrbano, setTipoLogradouroUrbano] = useState(250);
  const [areaM2Urbano, setAreaM2Urbano] = useState('');
  const [decisaoJud, setDecisaoJud] = useState(false);
  const [sinalizacaoIptu, setSinalizacaoIptu] = useState(false);
  const [motivoDescarte, setMotivoDescarte] = useState('');
  const [showDescarteBox, setShowDescarteBox] = useState(false);

  useEffect(() => {
    if (!itemId) return;
    let active = true;
    setLoading(true);
    fetch(`/api/mapa-registral/itens/${encodeURIComponent(itemId)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        const loaded = data.item as MapaRegistralItemDTO;
        setItem(loaded);
        setMemoria(data.cadastroMemoria ?? null);
        const p = loaded.payloadJson || {};
        setPayloadText(JSON.stringify(p, null, 2));
        setCarFederal(typeof p.car === 'string' ? p.car : '');
        setAplicarMesmoSicar(Boolean(loaded.sicarEstadualDetectado));
        setCib(typeof p.cib === 'string' ? p.cib : '');
        setCodSncr(typeof p.cod_sncr === 'string' ? p.cod_sncr : '');
        setCnm(typeof p.cnm === 'string' ? p.cnm : loaded.cnm || '');
        setNomeImovel(typeof p.nome_imovel === 'string' ? p.nome_imovel : '');
        setCif(typeof p.cif === 'string' ? p.cif : '');
        const imovArr = Array.isArray(p.dados_imovel)
          ? (p.dados_imovel as Array<Record<string, unknown>>)
          : [];
        const im0 = imovArr[0] || {};
        setCepUrbano(typeof im0.cep === 'string' ? im0.cep : '');
        setLogradouroUrbano(typeof im0.logradouro === 'string' ? im0.logradouro : '');
        setNumeroUrbano(typeof im0.numero_logradouro === 'string' ? im0.numero_logradouro : '');
        setTipoLogradouroUrbano(
          typeof im0.tipo_logradouro === 'number' ? im0.tipo_logradouro : 250,
        );
        setAreaM2Urbano(
          typeof im0.area_m2 === 'number' ? String(im0.area_m2) : '',
        );
        setDecisaoJud(Boolean(p.decisao_jud ?? loaded.decisaoJud));
        setSinalizacaoIptu(Boolean(loaded.sinalizacaoIptu));
        setMotivoDescarte(loaded.motivoDescarte || '');
        setShowDescarteBox(false);
        setJsonError(null);
      })
      .catch(() => {
        toast.error('Erro ao carregar detalhes do ato.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [itemId]);

  const parsedPayload = useMemo(() => {
    try {
      const obj = JSON.parse(payloadText) as Record<string, unknown>;
      setJsonError(null);
      return obj;
    } catch (e) {
      setJsonError(e instanceof Error ? e.message : 'JSON inválido');
      return null;
    }
  }, [payloadText]);

  const liveValidation = useMemo(() => {
    if (!parsedPayload) return null;
    return validarImovelIndividualOnrV130({ cns, imovel: parsedPayload });
  }, [parsedPayload, cns]);

  function syncQuickFieldToJson(patch: Record<string, unknown>) {
    try {
      const base = JSON.parse(payloadText) as Record<string, unknown>;
      const next = { ...base, ...patch };
      if (patch.car === null) delete next.car;
      if (patch.decisao_jud === true && !next.car) {
        delete next.car;
      }
      setPayloadText(JSON.stringify(next, null, 2));
    } catch {
      // ignora se usuário estiver editando JSON cru manualmente
    }
  }

  function syncDadosImovelField(patch: Record<string, unknown>) {
    try {
      const base = JSON.parse(payloadText) as Record<string, unknown>;
      const arr = Array.isArray(base.dados_imovel)
        ? [...(base.dados_imovel as Array<Record<string, unknown>>)]
        : [{}];
      arr[0] = { ...(arr[0] || {}), ...patch };
      if (patch.area_m2 === undefined) delete arr[0].area_m2;
      base.dados_imovel = arr;
      setPayloadText(JSON.stringify(base, null, 2));
    } catch {
      // ignora
    }
  }

  const pessoasLista = useMemo(() => {
    if (!parsedPayload || !Array.isArray(parsedPayload.dados_pessoa)) {
      return [] as Array<Record<string, unknown>>;
    }
    return parsedPayload.dados_pessoa as Array<Record<string, unknown>>;
  }, [parsedPayload]);

  function updatePessoasLista(nextPessoas: Array<Record<string, unknown>>) {
    syncQuickFieldToJson({ dados_pessoa: nextPessoas });
  }

  function addPessoa() {
    const atoNum = Number(parsedPayload?.ato ?? 1);
    const dataAtoStr =
      typeof parsedPayload?.data_ato === 'string' && parsedPayload.data_ato
        ? parsedPayload.data_ato
        : '01/03/2026';
    const nova: Record<string, unknown> = {
      ...(atoNum === 4 ? { condicao_parte: 2 } : {}),
      nome_completo: '',
      estrangeiro: false,
      nao_CPF: false,
      cpf_cnpj: '',
      estado_civil: 1,
      relacao_juridica: 1,
      data_inicio_rel_juridica: dataAtoStr,
      percentual: 100,
    };
    updatePessoasLista([...pessoasLista, nova]);
  }

  function updatePessoaAt(idx: number, patch: Record<string, unknown>) {
    const next = pessoasLista.map((p, i) => {
      if (i !== idx) return p;
      const merged = { ...p, ...patch };
      if (merged.nao_CPF === true) {
        delete merged.cpf_cnpj;
      }
      if (merged.estado_civil !== 2 && merged.estado_civil !== 6) {
        delete merged.regime_bens;
      } else if (!merged.regime_bens) {
        merged.regime_bens = 1;
      }
      return merged;
    });
    updatePessoasLista(next);
  }

  function removePessoaAt(idx: number) {
    updatePessoasLista(pessoasLista.filter((_, i) => i !== idx));
  }

  async function salvarAlteracoes(salvarMemoria: boolean) {
    if (!item || !parsedPayload || saving) return;
    if (carFederal.trim() && isSicarSpEstadual(carFederal)) {
      toast.error(
        'O código informado tem 14 dígitos (SICAR-SP estadual). O portal ONR exige o CAR federal de 41 caracteres.',
      );
      return;
    }
    setSaving(true);
    try {
      const shouldAplicarLote =
        item.natureza === 'RURAL' &&
        Boolean(item.sicarEstadualDetectado) &&
        !decisaoJud &&
        aplicarMesmoSicar &&
        Boolean(carFederal.trim());

      const res = await fetch(`/api/mapa-registral/itens/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'SALVAR',
          decisaoJud,
          sinalizacaoIptu,
          payloadJson: parsedPayload,
          salvarMemoria: salvarMemoria || shouldAplicarLote,
          aplicarMesmoSicar: shouldAplicarLote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Falha ao salvar alterações.');
        return;
      }
      const extraLote = Number(data.loteSicarAtualizados ?? 0);
      if (extraLote > 0) {
        toast.success(
          `CAR Federal salvo e replicado automaticamente para +${extraLote} ato(s) com o mesmo SICAR-SP!`,
        );
      } else {
        toast.success(
          salvarMemoria
            ? 'Alterações salvas e gravadas na memória permanente da matrícula!'
            : 'Ato atualizado e revalidado pelo motor ONR v1.3.0.',
        );
      }
      onUpdated();
      onClose();
    } catch {
      toast.error('Erro de comunicação ao salvar ato.');
    } finally {
      setSaving(false);
    }
  }

  async function executarDescarte() {
    if (!item || saving) return;
    if (motivoDescarte.trim().length < 5) {
      toast.error('Informe uma justificativa de pelo menos 5 caracteres.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/mapa-registral/itens/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'DESCARTAR',
          motivoDescarte: motivoDescarte.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Não foi possível descartar.');
        return;
      }
      toast.success('Item descartado com justificativa registrada na auditoria.');
      onUpdated();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function reativarItem() {
    if (!item || saving) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/mapa-registral/itens/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'REATIVAR' }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d.error || 'Falha ao reativar.');
        return;
      }
      toast.success('Item reativado para revisão na competência.');
      onUpdated();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  if (!itemId) return null;

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <button
        type="button"
        onClick={onClose}
        className="fixed inset-0 bg-black/80 backdrop-blur-sm cursor-default"
        aria-label="Fechar modal"
      />
      <div className="relative z-10 w-full max-w-[1220px] max-h-[90vh] flex flex-col rounded-2xl border border-white/15 bg-[#0D1322] text-white shadow-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-white">
                {item ? (
                  <>
                    <MatriculaLink numeroMatricula={item.matricula} prefixo="Matrícula " variante="dark" />
                    {` · ${item.atoTipo || 'Ato'}`}
                  </>
                ) : (
                  'Carregando ato...'
                )}
              </h2>
              {item && (
                <>
                  <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-semibold text-cyan-200">
                    {labelNatureza(item.natureza)}
                  </span>
                  <span className="rounded-md border border-white/15 bg-white/5 px-2 py-0.5 text-[11px] font-semibold text-slate-200">
                    {labelItemStatus(item.status)}
                  </span>
                </>
              )}
            </div>
            {item?.cnm && (
              <p className="text-xs font-mono text-slate-400">
                CNM: {item.cnm}
                {item.cnmCalculadoAutomaticamente ? ' (calculado via Prov. CNJ 143/2023 — conferir)' : ''}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/10 p-2 text-slate-300 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading || !item ? (
          <div className="flex items-center justify-center py-20 text-slate-400 gap-2 text-sm">
            <Loader2 className="h-4 w-4 animate-spin" />
            Carregando trecho OCR e estrutura ITN 003...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 p-6 overflow-y-auto">
            {competenciaFechada && (
              <div className="lg:col-span-12 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
                <span>
                  Competência já enviada / encerrada no Mapa ONR — visualização em modo somente leitura.
                </span>
              </div>
            )}
            {/* Coluna Esquerda: Trecho real do OCR + Alertas + Validador ONR ao vivo */}
            <div className="lg:col-span-5 space-y-4">
              {item.sicarEstadualDetectado && !carFederal && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-100 space-y-1">
                  <div className="font-bold flex items-center gap-1.5 text-amber-300">
                    <AlertTriangle className="h-4 w-4" />
                    SICAR-SP Estadual detectado no OCR ({item.sicarEstadualDetectado})
                  </div>
                  <p className="text-amber-100/90 leading-relaxed">
                    O validador ONR v1.3.0 exige o <strong>CAR Federal de 41 caracteres</strong>{' '}
                    (ex.: <code className="font-mono">SP-3550308-...</code>). Consulte o Recibo do CAR na
                    prenotação, informe abaixo e clique em <strong>Salvar na Memória do Imóvel</strong>.
                  </p>
                </div>
              )}

              {item.sinalizacaoIptu && (
                <div className="rounded-xl border border-cyan-500/35 bg-cyan-500/10 p-3.5 text-xs text-cyan-100 space-y-1">
                  <div className="font-bold text-cyan-300">
                    Triagem: Menção a IPTU / Contribuinte Municipal detectada
                  </div>
                  <p className="text-cyan-100/90">
                    Verifique se o imóvel já foi urbanizado (caso em que pode ser descartado com
                    justificativa) ou se permanece cadastrado como rural no INCRA.
                  </p>
                </div>
              )}

              {memoria && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                  <strong>Memória permanente ativa:</strong> matrícula já catalogada por{' '}
                  {memoria.atualizadoPorNome || 'equipe'}
                  {memoria.carFederal ? ` · CAR: ${memoria.carFederal}` : ''}.
                </div>
              )}

              <div className="rounded-xl border border-white/10 bg-[#080C17] p-4 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Trecho Real Extraído do OCR (SiplanIA)
                </div>
                <div className="max-h-64 overflow-y-auto text-xs leading-relaxed text-slate-200 whitespace-pre-wrap font-sans">
                  {item.trechoOcr || 'Trecho OCR não disponível.'}
                </div>
              </div>

              {/* Resultado em tempo real do Motor Oficial ONR v1.3.0 */}
              <div className="rounded-xl border border-white/10 bg-[#080C17] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Validador Oficial ONR v1.3.0 (Tempo Real)
                  </span>
                  {liveValidation?.valid ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />0 erros (VÁLIDO)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-400">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      {liveValidation?.errors.length ?? 0} erro(s)
                    </span>
                  )}
                </div>

                {jsonError && (
                  <p className="text-xs text-rose-300 font-mono">Erro de sintaxe JSON: {jsonError}</p>
                )}

                {liveValidation && liveValidation.errors.length > 0 && (
                  <ul className="space-y-1.5 max-h-48 overflow-y-auto text-xs text-rose-200">
                    {liveValidation.errors.map((err, idx) => (
                      <li
                        key={`${err.path}-${idx}`}
                        className="rounded-lg border border-rose-500/25 bg-rose-950/30 p-2"
                      >
                        <div className="font-mono text-[10px] text-rose-300">{err.path}</div>
                        <div>{err.message}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Coluna Direita: Formulário Estruturado + JSON editável */}
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-xl border border-white/10 bg-[#080C17] p-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    CNM (Prov. CNJ 143/2023)
                  </label>
                  <input
                    type="text"
                    value={cnm}
                    disabled={!canEdit}
                    onChange={(e) => {
                      setCnm(e.target.value);
                      syncQuickFieldToJson({ cnm: e.target.value || null });
                    }}
                    className="w-full rounded-lg border border-white/15 bg-[#0D1322] px-3 py-2 text-xs font-mono text-white"
                  />
                </div>

                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={decisaoJud}
                      disabled={!canEdit}
                      onChange={(e) => {
                        const val = e.target.checked;
                        setDecisaoJud(val);
                        syncQuickFieldToJson({
                          decisao_jud: val,
                          ...(val ? { car: null } : {}),
                        });
                      }}
                      className="rounded border-white/20"
                    />
                    <span>
                      <strong>decisao_jud</strong> (cumprimento de sentença — dispensa CAR/CIB)
                    </span>
                  </label>
                </div>

                {item.natureza === 'RURAL' ? (
                  <>
                    <div className="md:col-span-2 space-y-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          CAR Federal (41 caracteres: UF-0000000-32 alfanuméricos)
                        </label>
                        <input
                          type="text"
                          value={carFederal}
                          disabled={!canEdit || decisaoJud}
                          placeholder="Ex.: SP-3550308-XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
                          onChange={(e) => {
                            const v = e.target.value.toUpperCase();
                            setCarFederal(v);
                            syncQuickFieldToJson({ car: v.trim() || null });
                          }}
                          className="w-full rounded-lg border border-white/15 bg-[#0D1322] px-3 py-2 text-xs font-mono text-white disabled:opacity-50"
                        />
                      </div>

                      {!decisaoJud && item.carMatchFonte === 'SICAR_AUTO' && carFederal && (
                        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-100 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Compass className="h-3.5 w-3.5 text-emerald-300" />
                            <span>
                              <strong>CAR sugerido via SICAR (.gpkg) · {item.carMatchScore ?? 90}%</strong>{' '}
                              — conferir antes do envio oficial.
                            </span>
                          </div>
                          <a
                            href={`https://car.gov.br/#/consultar/${encodeURIComponent(carFederal.trim())}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-300 underline hover:text-emerald-200"
                          >
                            Conferir no car.gov.br
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      )}

                      {!decisaoJud && item.carMatchFonte === 'SEM_CAR_REGIAO' && !carFederal && (
                        <div className="rounded-lg border border-slate-500/40 bg-slate-800/40 p-2.5 text-[11px] text-slate-200 space-y-1">
                          <div className="font-bold text-slate-100">
                            Sem CAR no SICAR nesta região
                          </div>
                          <p className="text-slate-300">
                            Foram extraídos{' '}
                            <strong>{item.geoMetadata?.utmPointsCount ?? 0}</strong> ponto(s)
                            geodésico(s) da matrícula, porém nenhum polígono do SICAR está a até 1
                            km (possível área urbanizada / loteamento sem CAR ativo).
                          </p>
                        </div>
                      )}

                      {!decisaoJud && item.carSuggestions.length > 0 && (
                        <div className="rounded-xl border border-cyan-500/25 bg-[#050811] p-3 space-y-2">
                          <div className="flex items-center justify-between text-[11px] font-bold text-cyan-300">
                            <span className="inline-flex items-center gap-1.5">
                              <Compass className="h-3.5 w-3.5" />
                              Sugestões da Base SICAR (.gpkg)
                            </span>
                            <span className="text-[10px] font-normal text-slate-400">
                              Top {item.carSuggestions.length} por proximidade UTM + área
                            </span>
                          </div>

                          <div className="space-y-2">
                            {item.carSuggestions.map((sug) => {
                              const isApplied =
                                carFederal.trim().toUpperCase() === sug.codImovel.toUpperCase();
                              return (
                                <div
                                  key={sug.codImovel}
                                  className={`rounded-lg border p-2.5 text-[11px] space-y-1.5 ${
                                    isApplied
                                      ? 'border-emerald-500/50 bg-emerald-950/25'
                                      : 'border-white/10 bg-[#0D1322]'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-mono font-bold text-white break-all">
                                      {sug.codImovel}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                          sug.score >= 90
                                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                                            : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                                        }`}
                                      >
                                        Score {sug.score}%
                                      </span>
                                      <span className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300">
                                        {sug.indStatus}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-300">
                                    <span>
                                      Área: <strong>{sug.numAreaHa.toFixed(2)} ha</strong>
                                      {sug.areaDiffPct !== null
                                        ? ` (diff ${sug.areaDiffPct.toFixed(1)}%)`
                                        : ''}
                                    </span>
                                    <span>
                                      Distância:{' '}
                                      <strong>
                                        {sug.inside ? 'Dentro do polígono' : `${sug.distM} m`}
                                      </strong>
                                    </span>
                                    {sug.datCriacao && <span>Criação: {sug.datCriacao}</span>}
                                    {sug.totalGroupMatriculas && sug.totalGroupMatriculas >= 2 && (
                                      <span className="text-cyan-300">
                                        Grupo: {sug.matchedGroupMatriculas ?? 0}/
                                        {sug.totalGroupMatriculas} mats
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                    <a
                                      href={`https://car.gov.br/#/consultar/${encodeURIComponent(sug.codImovel)}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[10px] text-cyan-300 underline hover:text-cyan-200"
                                    >
                                      Consultar no car.gov.br
                                      <ExternalLink className="h-3 w-3" />
                                    </a>
                                    {canEdit && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setCarFederal(sug.codImovel);
                                          syncQuickFieldToJson({ car: sug.codImovel });
                                          toast.info(
                                            `CAR ${sug.codImovel} aplicado no formulário. Clique em Salvar para confirmar.`,
                                          );
                                        }}
                                        className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                                      >
                                        {isApplied ? 'CAR aplicado' : 'Aplicar este CAR'}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {item.sicarEstadualDetectado && !decisaoJud && canEdit && (
                        <label className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-100 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={aplicarMesmoSicar}
                            onChange={(e) => setAplicarMesmoSicar(e.target.checked)}
                            className="mt-0.5 rounded border-emerald-400/50"
                          />
                          <span>
                            Aplicar também a todas as matrículas com o mesmo{' '}
                            <strong className="font-mono text-emerald-300">
                              SICAR-SP ({item.sicarEstadualDetectado})
                            </strong>{' '}
                            e salvar na Memória do Imóvel
                          </span>
                        </label>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        Código SNCR / INCRA
                      </label>
                      <input
                        type="text"
                        value={codSncr}
                        disabled={!canEdit}
                        onChange={(e) => {
                          setCodSncr(e.target.value);
                          syncQuickFieldToJson({ cod_sncr: e.target.value.trim() || null });
                        }}
                        className="w-full rounded-lg border border-white/15 bg-[#0D1322] px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        CIB / NIRF (envia null se ausente)
                      </label>
                      <input
                        type="text"
                        value={cib}
                        disabled={!canEdit}
                        placeholder="Opcional (vazio = null)"
                        onChange={(e) => {
                          setCib(e.target.value);
                          syncQuickFieldToJson({ cib: e.target.value.trim() || null });
                        }}
                        className="w-full rounded-lg border border-white/15 bg-[#0D1322] px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        Nome do Imóvel Rural
                      </label>
                      <input
                        type="text"
                        value={nomeImovel}
                        disabled={!canEdit}
                        onChange={(e) => {
                          setNomeImovel(e.target.value);
                          syncQuickFieldToJson({
                            imovel_possui_nome: Boolean(e.target.value.trim()),
                            nome_imovel: e.target.value.trim() || null,
                          });
                        }}
                        className="w-full rounded-lg border border-white/15 bg-[#0D1322] px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        CIF / Contribuinte Municipal
                      </label>
                      <input
                        type="text"
                        value={cif}
                        disabled={!canEdit}
                        placeholder="Ex.: 031.102.0102-1"
                        onChange={(e) => {
                          setCif(e.target.value);
                          syncQuickFieldToJson({ cif: e.target.value.trim() });
                        }}
                        className="w-full rounded-lg border border-white/15 bg-[#0D1322] px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        CEP (8 dígitos)
                      </label>
                      <input
                        type="text"
                        value={cepUrbano}
                        disabled={!canEdit}
                        placeholder="Ex.: 03169-060"
                        onChange={(e) => {
                          setCepUrbano(e.target.value);
                          syncDadosImovelField({ cep: e.target.value.trim() || '00000000' });
                        }}
                        className="w-full rounded-lg border border-white/15 bg-[#0D1322] px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        Logradouro (cód. tipo {tipoLogradouroUrbano})
                      </label>
                      <input
                        type="text"
                        value={logradouroUrbano}
                        disabled={!canEdit}
                        onChange={(e) => {
                          setLogradouroUrbano(e.target.value);
                          syncDadosImovelField({ logradouro: e.target.value });
                        }}
                        className="w-full rounded-lg border border-white/15 bg-[#0D1322] px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Número
                        </label>
                        <input
                          type="text"
                          value={numeroUrbano}
                          disabled={!canEdit}
                          onChange={(e) => {
                            setNumeroUrbano(e.target.value);
                            syncDadosImovelField({ numero_logradouro: e.target.value || 'S/N' });
                          }}
                          className="w-full rounded-lg border border-white/15 bg-[#0D1322] px-3 py-2 text-xs font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Área (m²)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={areaM2Urbano}
                          disabled={!canEdit}
                          onChange={(e) => {
                            setAreaM2Urbano(e.target.value);
                            const num = Number(e.target.value);
                            syncDadosImovelField({
                              area_m2: Number.isFinite(num) && num > 0 ? num : undefined,
                            });
                          }}
                          className="w-full rounded-lg border border-white/15 bg-[#0D1322] px-3 py-2 text-xs font-mono text-white"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Editor Visual de Pessoas (dados_pessoa) */}
              <div className="rounded-xl border border-white/10 bg-[#080C17] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    <Users className="h-3.5 w-3.5 text-cyan-400" />
                    <span>Partes / Pessoas ({pessoasLista.length})</span>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={addPessoa}
                      className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/25"
                    >
                      <Plus className="h-3 w-3" />
                      Adicionar Pessoa
                    </button>
                  )}
                </div>

                {pessoasLista.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Nenhuma parte cadastrada ainda. Clique em <strong>Adicionar Pessoa</strong> para
                    preencher sem editar JSON manualmente.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {pessoasLista.map((p, idx) => {
                      const ec = Number(p.estado_civil ?? 1);
                      const needsRegime = ec === 2 || ec === 6;
                      return (
                        <div
                          key={idx}
                          className="rounded-lg border border-white/10 bg-[#0D1322] p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-cyan-300">
                              Pessoa #{idx + 1}
                            </span>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => removePessoaAt(idx)}
                                className="inline-flex items-center gap-1 rounded border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/20"
                              >
                                <Trash2 className="h-3 w-3" />
                                Remover
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                            <div className="md:col-span-6">
                              <label className="block text-[10px] text-slate-400 mb-0.5">
                                Nome Completo
                              </label>
                              <input
                                type="text"
                                value={String(p.nome_completo ?? '')}
                                disabled={!canEdit}
                                onChange={(e) =>
                                  updatePessoaAt(idx, { nome_completo: e.target.value })
                                }
                                className="w-full rounded border border-white/15 bg-[#080C17] px-2 py-1 text-xs text-white"
                              />
                            </div>

                            <div className="md:col-span-4">
                              <label className="block text-[10px] text-slate-400 mb-0.5">
                                CPF / CNPJ
                              </label>
                              <input
                                type="text"
                                value={String(p.cpf_cnpj ?? '')}
                                disabled={!canEdit || Boolean(p.nao_CPF)}
                                placeholder="Somente dígitos"
                                onChange={(e) =>
                                  updatePessoaAt(idx, {
                                    cpf_cnpj: e.target.value.replace(/\D/g, ''),
                                    nao_CPF: false,
                                  })
                                }
                                className="w-full rounded border border-white/15 bg-[#080C17] px-2 py-1 text-xs font-mono text-white disabled:opacity-45"
                              />
                            </div>

                            <div className="md:col-span-2 flex items-end pb-1">
                              <label className="inline-flex items-center gap-1 text-[10px] text-slate-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(p.nao_CPF)}
                                  disabled={!canEdit}
                                  onChange={(e) =>
                                    updatePessoaAt(idx, {
                                      nao_CPF: e.target.checked,
                                      cpf_cnpj: e.target.checked ? null : '',
                                    })
                                  }
                                />
                                <span>Sem CPF</span>
                              </label>
                            </div>

                            {Number(parsedPayload?.ato ?? 0) === 4 && (
                              <div className="md:col-span-3">
                                <label className="block text-[10px] text-slate-400 mb-0.5">
                                  Condição
                                </label>
                                <select
                                  value={Number(p.condicao_parte ?? 2)}
                                  disabled={!canEdit}
                                  onChange={(e) =>
                                    updatePessoaAt(idx, { condicao_parte: Number(e.target.value) })
                                  }
                                  className="w-full rounded border border-white/15 bg-[#080C17] px-2 py-1 text-xs text-white"
                                >
                                  <option value={1}>1 · Alienante</option>
                                  <option value={2}>2 · Adquirente</option>
                                </select>
                              </div>
                            )}

                            <div className="md:col-span-3">
                              <label className="block text-[10px] text-slate-400 mb-0.5">
                                Estado Civil
                              </label>
                              <select
                                value={ec}
                                disabled={!canEdit}
                                onChange={(e) =>
                                  updatePessoaAt(idx, { estado_civil: Number(e.target.value) })
                                }
                                className="w-full rounded border border-white/15 bg-[#080C17] px-2 py-1 text-xs text-white"
                              >
                                <option value={1}>1 · Solteiro(a)</option>
                                <option value={2}>2 · Casado(a)</option>
                                <option value={3}>3 · Separado(a)</option>
                                <option value={4}>4 · Divorciado(a)</option>
                                <option value={5}>5 · Viúvo(a)</option>
                                <option value={6}>6 · União Estável</option>
                                <option value={7}>7 · Não se aplica (PJ)</option>
                              </select>
                            </div>

                            {needsRegime && (
                              <div className="md:col-span-3">
                                <label className="block text-[10px] text-amber-300 mb-0.5 font-semibold">
                                  Regime de Bens *
                                </label>
                                <select
                                  value={Number(p.regime_bens ?? 1)}
                                  disabled={!canEdit}
                                  onChange={(e) =>
                                    updatePessoaAt(idx, { regime_bens: Number(e.target.value) })
                                  }
                                  className="w-full rounded border border-amber-500/40 bg-[#080C17] px-2 py-1 text-xs text-white"
                                >
                                  <option value={1}>1 · Comunhão Parcial</option>
                                  <option value={2}>2 · Comunhão Universal</option>
                                  <option value={3}>3 · Separação Total</option>
                                  <option value={4}>4 · Part. Final Aquestos</option>
                                  <option value={5}>5 · Separação Obrigatória</option>
                                </select>
                              </div>
                            )}

                            <div className="md:col-span-3">
                              <label className="block text-[10px] text-slate-400 mb-0.5">
                                Data Início (DD/MM/AAAA)
                              </label>
                              <input
                                type="text"
                                value={String(p.data_inicio_rel_juridica ?? '')}
                                disabled={!canEdit}
                                onChange={(e) =>
                                  updatePessoaAt(idx, {
                                    data_inicio_rel_juridica: e.target.value,
                                  })
                                }
                                className="w-full rounded border border-white/15 bg-[#080C17] px-2 py-1 text-xs font-mono text-white"
                              />
                            </div>

                            <div className="md:col-span-2">
                              <label className="block text-[10px] text-slate-400 mb-0.5">
                                Percentual (%)
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step="0.01"
                                value={Number(p.percentual ?? 100)}
                                disabled={!canEdit}
                                onChange={(e) =>
                                  updatePessoaAt(idx, {
                                    percentual: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-full rounded border border-white/15 bg-[#080C17] px-2 py-1 text-xs font-mono text-white"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-[#080C17] p-4 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {canEdit
                    ? 'Payload JSON Estruturado (ITN 003 v1.3.0 — Editável)'
                    : 'Payload JSON Estruturado (ITN 003 v1.3.0 — Somente Leitura)'}
                </div>
                <textarea
                  value={payloadText}
                  disabled={!canEdit}
                  onChange={(e) => setPayloadText(e.target.value)}
                  rows={12}
                  spellCheck={false}
                  className="w-full rounded-lg border border-white/15 bg-[#050811] p-3 text-xs font-mono text-emerald-200 leading-relaxed"
                />
              </div>

              {showDescarteBox && canEdit && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-950/25 p-4 space-y-2">
                  <label className="block text-xs font-semibold text-rose-200">
                    Justificativa obrigatória para descartar da ITN 003:
                  </label>
                  <input
                    type="text"
                    value={motivoDescarte}
                    onChange={(e) => setMotivoDescarte(e.target.value)}
                    placeholder="Ex.: Imóvel já urbanizado com IPTU / Falso positivo sem ente federal"
                    className="w-full rounded-lg border border-rose-500/30 bg-[#0D1322] px-3 py-2 text-xs text-white"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowDescarteBox(false)}
                      className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={executarDescarte}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                    >
                      Confirmar Descarte
                    </button>
                  </div>
                </div>
              )}

              {canEdit && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div className="flex items-center gap-2">
                    {item.status === 'DESCARTADO' ? (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={reativarItem}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reativar para Conferência
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => setShowDescarteBox((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Descartar com Justificativa
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={saving || Boolean(jsonError)}
                      onClick={() => salvarAlteracoes(false)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-600/20 px-4 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-600/35 disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Salvar Alterações
                    </button>
                    <button
                      type="button"
                      disabled={saving || Boolean(jsonError)}
                      onClick={() => salvarAlteracoes(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <BookmarkCheck className="h-3.5 w-3.5" />
                      Salvar na Memória do Imóvel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

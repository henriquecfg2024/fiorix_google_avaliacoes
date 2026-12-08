'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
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
  onClose: () => void;
  onUpdated: () => void;
}

export function MapaRegistralDetalheModal({
  itemId,
  cns,
  canEdit,
  onClose,
  onUpdated,
}: MapaRegistralDetalheModalProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [item, setItem] = useState<MapaRegistralItemDTO | null>(null);
  const [memoria, setMemoria] = useState<MapaRegistralCadastroImovelDTO | null>(null);
  const [payloadText, setPayloadText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  // Campos estruturados rápidos sincronizados com payloadJson
  const [carFederal, setCarFederal] = useState('');
  const [cib, setCib] = useState('');
  const [codSncr, setCodSncr] = useState('');
  const [cnm, setCnm] = useState('');
  const [nomeImovel, setNomeImovel] = useState('');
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
        setCib(typeof p.cib === 'string' ? p.cib : '');
        setCodSncr(typeof p.cod_sncr === 'string' ? p.cod_sncr : '');
        setCnm(typeof p.cnm === 'string' ? p.cnm : loaded.cnm || '');
        setNomeImovel(typeof p.nome_imovel === 'string' ? p.nome_imovel : '');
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
      const res = await fetch(`/api/mapa-registral/itens/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'SALVAR',
          decisaoJud,
          sinalizacaoIptu,
          payloadJson: parsedPayload,
          salvarMemoria,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Falha ao salvar alterações.');
        return;
      }
      toast.success(
        salvarMemoria
          ? 'Alterações salvas e gravadas na memória permanente da matrícula!'
          : 'Ato atualizado e revalidado pelo motor ONR v1.3.0.',
      );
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
                {item ? `Matrícula ${item.matricula} · ${item.atoTipo || 'Ato'}` : 'Carregando ato...'}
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

                {item.natureza === 'RURAL' && (
                  <>
                    <div className="md:col-span-2">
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
                        CIB / NIRF
                      </label>
                      <input
                        type="text"
                        value={cib}
                        disabled={!canEdit}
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
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-[#080C17] p-4 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Payload JSON Estruturado (ITN 003 v1.3.0 — Editável)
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

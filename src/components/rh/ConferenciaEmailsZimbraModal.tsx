'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSearch,
  Lock,
  Mail,
  Upload,
  X,
} from 'lucide-react';
import type { ColaboradorAtivacaoItemDTO } from '@/lib/rh/ativacao-acesso-server';
import {
  cruzarColaboradoresComListaOficial,
  parsearListaOficialEmails,
  type ResultadoCruzamentoOficial,
} from '@/lib/rh/ativacao-acesso-email-audit';

interface ConferenciaEmailsZimbraModalProps {
  colaboradores: ColaboradorAtivacaoItemDTO[];
  onClose: () => void;
  onRevisarECorrigir: (
    colab: ColaboradorAtivacaoItemDTO,
    emailSugerido: string | null,
    motivoSugerido: string,
  ) => void;
}

const MAX_UPLOAD_BYTES = 1024 * 1024; // 1 MB

export function ConferenciaEmailsZimbraModal({
  colaboradores,
  onClose,
  onRevisarECorrigir,
}: ConferenciaEmailsZimbraModalProps) {
  const [textoLista, setTextoLista] = useState('');
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [linhasIgnoradas, setLinhasIgnoradas] = useState(0);
  const [resultado, setResultado] = useState<ResultadoCruzamentoOficial | null>(null);
  const [abaResultado, setAbaResultado] = useState<'divergentes' | 'naoEncontrados' | 'conferidos'>('divergentes');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const colabById = useMemo(
    () => new Map(colaboradores.map((c) => [c.id, c])),
    [colaboradores],
  );

  function handleAnalisar() {
    setErroArquivo(null);
    const { entradas, linhasIgnoradas: ignoradas } = parsearListaOficialEmails(textoLista);
    if (entradas.length === 0) {
      setErroArquivo('Nenhum e-mail válido foi encontrado no texto informado.');
      setResultado(null);
      return;
    }
    const res = cruzarColaboradoresComListaOficial(
      colaboradores.map((c) => ({
        id: c.id,
        nome: c.nome,
        email: c.email,
        estadoConta: c.estadoConta,
      })),
      entradas,
    );
    setLinhasIgnoradas(ignoradas);
    setResultado(res);
    if (res.divergentes.length > 0) setAbaResultado('divergentes');
    else if (res.naoEncontrados.length > 0) setAbaResultado('naoEncontrados');
    else setAbaResultado('conferidos');
  }

  function handleUploadArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    setErroArquivo(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      setErroArquivo('O arquivo excede o limite de 1 MB. Envie apenas a lista de e-mails/nomes.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setTextoLista(content);
      setResultado(null);
    };
    reader.onerror = () => {
      setErroArquivo('Não foi possível ler o arquivo selecionado.');
    };
    reader.readAsText(file, 'utf-8');
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#0F172A]">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-5 dark:border-white/10">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <FileSearch className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Conferência Cruzada com Lista Oficial (Zimbra / CSV)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Processamento 100% local no navegador — nenhum dado externo é gravado no banco e
              nenhum e-mail é alterado sem confirmação humana.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar conferência"
            className="cursor-pointer rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Cole a lista oficial do Zimbra (<code className="font-mono text-[11px]">zmprov -l gaa</code>) ou CSV (<code className="font-mono text-[11px]">Nome;E-mail</code>)
              </label>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleUploadArquivo}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Importar .CSV / .TXT
                </button>
              </div>
            </div>
            <textarea
              rows={5}
              value={textoLista}
              onChange={(e) => setTextoLista(e.target.value)}
              placeholder={'maria.silva@7risp.com.br\nJoão Souza;joao.souza@7risp.com.br\n...'}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11.5px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
            {erroArquivo && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{erroArquivo}</span>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Compara contra os {colaboradores.length} colaborador(es) desta serventia.
              </span>
              <button
                type="button"
                onClick={handleAnalisar}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <FileSearch className="h-3.5 w-3.5" />
                Analisar lista
              </button>
            </div>
          </div>

          {resultado && (
            <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-white/10">
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <button
                  type="button"
                  onClick={() => setAbaResultado('divergentes')}
                  className={`cursor-pointer rounded-xl border p-2.5 transition ${
                    abaResultado === 'divergentes'
                      ? 'border-amber-400 bg-amber-50 dark:border-amber-500/50 dark:bg-amber-500/20'
                      : 'border-slate-200 bg-white dark:border-white/10 dark:bg-white/5'
                  }`}
                >
                  <div className="font-mono text-lg font-black text-amber-700 dark:text-amber-300">
                    {resultado.divergentes.length}
                  </div>
                  <div className="text-[10.5px] font-semibold text-slate-700 dark:text-slate-200">
                    Divergentes
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setAbaResultado('naoEncontrados')}
                  className={`cursor-pointer rounded-xl border p-2.5 transition ${
                    abaResultado === 'naoEncontrados'
                      ? 'border-rose-400 bg-rose-50 dark:border-rose-500/50 dark:bg-rose-500/20'
                      : 'border-slate-200 bg-white dark:border-white/10 dark:bg-white/5'
                  }`}
                >
                  <div className="font-mono text-lg font-black text-rose-700 dark:text-rose-300">
                    {resultado.naoEncontrados.length}
                  </div>
                  <div className="text-[10.5px] font-semibold text-slate-700 dark:text-slate-200">
                    Não encontrados
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setAbaResultado('conferidos')}
                  className={`cursor-pointer rounded-xl border p-2.5 transition ${
                    abaResultado === 'conferidos'
                      ? 'border-emerald-400 bg-emerald-50 dark:border-emerald-500/50 dark:bg-emerald-500/20'
                      : 'border-slate-200 bg-white dark:border-white/10 dark:bg-white/5'
                  }`}
                >
                  <div className="font-mono text-lg font-black text-emerald-700 dark:text-emerald-300">
                    {resultado.conferidos.length}
                  </div>
                  <div className="text-[10.5px] font-semibold text-slate-700 dark:text-slate-200">
                    Conferidos
                  </div>
                </button>
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {resultado.totalOficiais} e-mail(s) oficial(is) carregado(s)
                {linhasIgnoradas > 0 ? ` · ${linhasIgnoradas} linha(s) ignorada(s)` : ''}.
              </div>

              <div className="max-h-72 space-y-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/[0.02]">
                {abaResultado === 'divergentes' &&
                  (resultado.divergentes.length > 0 ? (
                    resultado.divergentes.map((item) => {
                      const colab = colabById.get(item.id);
                      const canEdit = Boolean(colab?.permissaoEmail.permitido);
                      return (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white p-3 text-xs dark:border-amber-500/30 dark:bg-[#0B1020]"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {item.nome}
                            </div>
                            <div className="font-mono text-[11px]">
                              <span className="text-amber-700 line-through dark:text-amber-300">
                                {item.emailAtual}
                              </span>{' '}
                              <span className="text-slate-400">→</span>{' '}
                              <span className="font-bold text-emerald-700 dark:text-emerald-300">
                                {item.emailOficialSugerido}
                              </span>
                            </div>
                            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                              {item.motivoMatch}
                            </div>
                          </div>
                          {canEdit && colab ? (
                            <button
                              type="button"
                              onClick={() =>
                                onRevisarECorrigir(
                                  colab,
                                  item.emailOficialSugerido,
                                  'Correção conforme conferência com lista oficial do Zimbra',
                                )
                              }
                              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700"
                            >
                              <Mail className="h-3 w-3" />
                              Revisar e corrigir
                            </button>
                          ) : (
                            <span
                              title={colab?.permissaoEmail.motivoBloqueio || 'Conta protegida'}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] font-medium text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400"
                            >
                              <Lock className="h-3 w-3" />
                              Protegida
                            </span>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="py-6 text-center text-xs text-slate-500">
                      Nenhuma divergência detectada.
                    </div>
                  ))}

                {abaResultado === 'naoEncontrados' &&
                  (resultado.naoEncontrados.length > 0 ? (
                    resultado.naoEncontrados.map((item) => {
                      const colab = colabById.get(item.id);
                      const canEdit = Boolean(colab?.permissaoEmail.permitido);
                      return (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-white p-3 text-xs dark:border-rose-500/30 dark:bg-[#0B1020]"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {item.nome}
                            </div>
                            <div className="font-mono text-[11px] text-rose-700 dark:text-rose-300">
                              {item.email}
                            </div>
                            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                              {item.motivo}
                            </div>
                          </div>
                          {canEdit && colab ? (
                            <button
                              type="button"
                              onClick={() =>
                                onRevisarECorrigir(
                                  colab,
                                  null,
                                  'E-mail não localizado na lista oficial do Zimbra',
                                )
                              }
                              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-600 hover:text-white dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200"
                            >
                              <Mail className="h-3 w-3" />
                              Corrigir e-mail
                            </button>
                          ) : (
                            <span
                              title={colab?.permissaoEmail.motivoBloqueio || 'Conta protegida'}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] font-medium text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400"
                            >
                              <Lock className="h-3 w-3" />
                              Protegida
                            </span>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="py-6 text-center text-xs text-slate-500">
                      Todos os e-mails constam na lista oficial.
                    </div>
                  ))}

                {abaResultado === 'conferidos' &&
                  (resultado.conferidos.length > 0 ? (
                    resultado.conferidos.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs dark:border-emerald-500/25 dark:bg-[#0B1020]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          <span className="truncate font-semibold text-slate-900 dark:text-white">
                            {item.nome}
                          </span>
                        </div>
                        <span className="truncate font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                          {item.email}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="py-6 text-center text-xs text-slate-500">
                      Nenhum e-mail conferiu exatamente.
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-200 p-4 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

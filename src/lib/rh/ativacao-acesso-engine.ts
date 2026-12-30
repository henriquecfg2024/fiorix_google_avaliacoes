/**
 * Motor puro de domínio, RBAC e validações para Ativação de Acesso dos Colaboradores
 * e Correção / Troca de E-mail (browser + server safe, sem Prisma nem `node:*`).
 */

export const PAPEIS_OPERADOR_ATIVACAO: ReadonlySet<string> = new Set([
  'RH',
  'ADMIN',
  'MASTER',
]);

export const PAPEIS_APROVADOR_TROCA_EMAIL: ReadonlySet<string> = new Set([
  'ADMIN',
  'MASTER',
]);

export const PAPEIS_PERMITIDOS_ALVO_RH: ReadonlySet<string> = new Set([
  'COLABORADOR',
  'USER',
  'VISITANTE',
]);

export const PAPEIS_PROTEGIDOS_CONTRA_RH: ReadonlySet<string> = new Set([
  'MASTER',
  'ADMIN',
  'SUBSTITUTO',
  'FINANCEIRO',
  'RH',
]);

export const MASTER_PROTECTED_EMAIL = 'admin@fiorix.com.br';

export const INVITE_TTL_HOURS = 24;
export const EMAIL_CHANGE_TTL_HOURS = 24;
export const PASSWORD_RESET_TTL_HOURS = 4;
export const MIN_RESEND_COOLDOWN_SECONDS = 60;
export const MAX_DAILY_INVITES_PER_USER = 5;
export const MAX_DAILY_PASSWORD_RESETS_PER_USER = 3;
export const MAX_BATCH_INVITE_SIZE = 25;
export const MIN_MOTIVO_TROCA_ATIVA_LENGTH = 10;
export const MIN_MOTIVO_GESTAO_ACESSO_LENGTH = 10;

export type EstadoAtivacaoConta =
  | 'PENDENTE_ATIVACAO'
  | 'ATIVADA'
  | 'SUSPENSA'
  | 'REVOGADA'
  | 'INATIVA';

export type SituacaoExibicaoAcesso =
  | 'NAO_CONVIDADO'
  | 'CONVITE_ENVIADO'
  | 'CONVITE_EXPIRADO'
  | 'ERRO_ENVIO'
  | 'ATIVO'
  | 'SUSPENSO'
  | 'REVOGADO'
  | 'INATIVO';

export type AcaoStatusAcesso = 'SUSPENDER' | 'REVOGAR' | 'RESTABELECER';

export type ModoGestaoEmail =
  | 'CORRECAO_DIRETA_PENDENTE'
  | 'SOLICITACAO_DUPLA_ALCADA'
  | 'APROVACAO_DIRETA_ADMIN_CONTA_ATIVA';

export type InviteStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';

export type EmailChangeStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED_AWAITING_CONFIRMATION'
  | 'CONFIRMED'
  | 'REJECTED'
  | 'REVOKED'
  | 'EXPIRED';

const EMAIL_RFC_REGEX =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export function normalizarEmailSeguro(raw: string | null | undefined): string {
  return String(raw ?? '').trim().toLowerCase();
}

export function validarFormatoEmail(raw: string | null | undefined): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizarEmailSeguro(raw);
  if (!normalized) {
    return { valid: false, normalized, error: 'Informe um endereço de e-mail.' };
  }
  if (normalized.length > 254) {
    return { valid: false, normalized, error: 'O endereço de e-mail excede o limite máximo permitido.' };
  }
  if (/\s/.test(normalized)) {
    return { valid: false, normalized, error: 'O endereço de e-mail não pode conter espaços.' };
  }
  const atIndex = normalized.indexOf('@');
  if (atIndex <= 0 || atIndex !== normalized.lastIndexOf('@')) {
    return { valid: false, normalized, error: 'Formato de e-mail inválido.' };
  }
  const localPart = normalized.slice(0, atIndex);
  const domainPart = normalized.slice(atIndex + 1);
  if (
    localPart.length > 64 ||
    localPart.startsWith('.') ||
    localPart.endsWith('.') ||
    localPart.includes('..') ||
    domainPart.includes('..') ||
    !EMAIL_RFC_REGEX.test(normalized)
  ) {
    return { valid: false, normalized, error: 'Formato de e-mail inválido.' };
  }
  const tld = domainPart.split('.').pop() || '';
  if (tld.length < 2) {
    return { valid: false, normalized, error: 'Domínio de e-mail inválido.' };
  }
  return { valid: true, normalized };
}

export function validarSenhaAtivacao(senha: string | null | undefined): {
  valid: boolean;
  error?: string;
} {
  const value = String(senha ?? '');
  if (value.length < 8) {
    return { valid: false, error: 'A senha deve ter no mínimo 8 caracteres.' };
  }
  if (value.length > 128) {
    return { valid: false, error: 'A senha excede o limite máximo permitido.' };
  }
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
    return {
      valid: false,
      error: 'A senha deve conter pelo menos uma letra e um número.',
    };
  }
  return { valid: true };
}

export function classificarEstadoAtivacaoConta(params: {
  statusUsuario?: string | null;
  possuiConviteAceito?: boolean;
}): EstadoAtivacaoConta {
  const st = String(params.statusUsuario ?? 'ativo').trim().toLowerCase();
  if (st === 'suspenso') return 'SUSPENSA';
  if (st === 'revogado') return 'REVOGADA';
  if (st === 'inativo') return 'INATIVA';
  if (st === 'pendente_ativacao' && !params.possuiConviteAceito) {
    return 'PENDENTE_ATIVACAO';
  }
  return 'ATIVADA';
}

export function resolverSituacaoExibicaoAcesso(params: {
  estadoConta: EstadoAtivacaoConta;
  conviteStatus?: InviteStatus | null;
  ultimoConviteDeliveryStatus?: 'SENT' | 'FAILED' | string | null;
}): SituacaoExibicaoAcesso {
  if (params.estadoConta === 'SUSPENSA') return 'SUSPENSO';
  if (params.estadoConta === 'REVOGADA') return 'REVOGADO';
  if (params.estadoConta === 'INATIVA') return 'INATIVO';
  if (params.estadoConta === 'ATIVADA') return 'ATIVO';

  // PENDENTE_ATIVACAO
  const delivery = String(params.ultimoConviteDeliveryStatus ?? '').trim().toUpperCase();
  if (params.conviteStatus === 'PENDING' && delivery === 'FAILED') return 'ERRO_ENVIO';
  if (params.conviteStatus === 'EXPIRED') return 'CONVITE_EXPIRADO';
  if (params.conviteStatus === 'PENDING') return 'CONVITE_ENVIADO';
  return 'NAO_CONVIDADO';
}

export function avaliarPermissaoGestaoEmailColaborador(params: {
  actorId: string;
  actorRole: string;
  actorTenantId: string;
  targetId: string;
  targetRole: string;
  targetEmail: string;
  targetTenantId: string;
  estadoConta: EstadoAtivacaoConta;
}): {
  permitido: boolean;
  modo: ModoGestaoEmail | null;
  contaProtegida: boolean;
  motivoBloqueio: string | null;
} {
  const actorRole = String(params.actorRole ?? '').trim().toUpperCase();
  const targetRole = String(params.targetRole ?? '').trim().toUpperCase();
  const targetEmail = normalizarEmailSeguro(params.targetEmail);

  if (!PAPEIS_OPERADOR_ATIVACAO.has(actorRole)) {
    return {
      permitido: false,
      modo: null,
      contaProtegida: false,
      motivoBloqueio: 'Perfil sem permissão para gerenciar ativação ou e-mail de colaboradores.',
    };
  }

  if (
    !params.actorTenantId ||
    !params.targetTenantId ||
    params.actorTenantId !== params.targetTenantId
  ) {
    return {
      permitido: false,
      modo: null,
      contaProtegida: true,
      motivoBloqueio: 'Operação não permitida entre serventias diferentes.',
    };
  }

  if (targetRole === 'MASTER' || targetEmail === MASTER_PROTECTED_EMAIL) {
    return {
      permitido: false,
      modo: null,
      contaProtegida: true,
      motivoBloqueio: 'Conta MASTER protegida — não pode ser alterada.',
    };
  }

  if (params.actorId && params.targetId && params.actorId === params.targetId) {
    return {
      permitido: false,
      modo: null,
      contaProtegida: true,
      motivoBloqueio: 'Não é permitido alterar o próprio e-mail por esta tela.',
    };
  }

  if (actorRole === 'RH' && !PAPEIS_PERMITIDOS_ALVO_RH.has(targetRole)) {
    return {
      permitido: false,
      modo: null,
      contaProtegida: true,
      motivoBloqueio:
        'Contas administrativas, de substituição, financeiro ou RH são protegidas e só podem ser alteradas pela administração.',
    };
  }

  if (actorRole === 'ADMIN' && targetRole === 'ADMIN') {
    return {
      permitido: false,
      modo: null,
      contaProtegida: true,
      motivoBloqueio: 'Apenas o MASTER da plataforma pode alterar outra conta ADMIN.',
    };
  }

  if (params.estadoConta === 'INATIVA' || params.estadoConta === 'SUSPENSA' || params.estadoConta === 'REVOGADA') {
    return {
      permitido: false,
      modo: null,
      contaProtegida: false,
      motivoBloqueio: 'Conta indisponível. Restabeleça o acesso do colaborador antes de alterar o e-mail.',
    };
  }

  if (params.estadoConta === 'PENDENTE_ATIVACAO') {
    return {
      permitido: true,
      modo: 'CORRECAO_DIRETA_PENDENTE',
      contaProtegida: false,
      motivoBloqueio: null,
    };
  }

  if (actorRole === 'RH') {
    return {
      permitido: true,
      modo: 'SOLICITACAO_DUPLA_ALCADA',
      contaProtegida: false,
      motivoBloqueio: null,
    };
  }

  return {
    permitido: true,
    modo: 'APROVACAO_DIRETA_ADMIN_CONTA_ATIVA',
    contaProtegida: false,
    motivoBloqueio: null,
  };
}

export function avaliarPermissaoAprovarTrocaEmail(params: {
  approverId: string;
  approverRole: string;
  approverTenantId: string;
  requesterId: string;
  targetRole: string;
  targetEmail: string;
  targetTenantId: string;
}): {
  permitido: boolean;
  motivoBloqueio: string | null;
} {
  const approverRole = String(params.approverRole ?? '').trim().toUpperCase();
  const targetRole = String(params.targetRole ?? '').trim().toUpperCase();
  const targetEmail = normalizarEmailSeguro(params.targetEmail);

  if (!PAPEIS_APROVADOR_TROCA_EMAIL.has(approverRole)) {
    return {
      permitido: false,
      motivoBloqueio: 'Apenas ADMIN ou MASTER podem aprovar trocas de e-mail em contas ativadas.',
    };
  }

  if (
    !params.approverTenantId ||
    !params.targetTenantId ||
    params.approverTenantId !== params.targetTenantId
  ) {
    return {
      permitido: false,
      motivoBloqueio: 'Aprovação não permitida entre serventias diferentes.',
    };
  }

  if (targetRole === 'MASTER' || targetEmail === MASTER_PROTECTED_EMAIL) {
    return {
      permitido: false,
      motivoBloqueio: 'Conta MASTER protegida — não pode ser alterada.',
    };
  }

  if (approverRole === 'ADMIN' && targetRole === 'ADMIN') {
    return {
      permitido: false,
      motivoBloqueio: 'Apenas o MASTER da plataforma pode aprovar alterações em contas ADMIN.',
    };
  }

  if (params.approverId && params.requesterId && params.approverId === params.requesterId) {
    return {
      permitido: false,
      motivoBloqueio: 'Segregação de função: o aprovador deve ser diferente do solicitante.',
    };
  }

  return {
    permitido: true,
    motivoBloqueio: null,
  };
}

export function normalizarDigitosCpf(raw: string | null | undefined): string {
  return String(raw ?? '').replace(/\D+/g, '');
}

export function compararCpfCadastrado(
  cpfInformado: string | null | undefined,
  cpfCadastrado: string | null | undefined,
): boolean {
  const cad = normalizarDigitosCpf(cpfCadastrado);
  if (cad.length !== 11) return true;
  const inf = normalizarDigitosCpf(cpfInformado);
  if (inf.length !== 11) return false;
  return inf === cad;
}

export function mascararCpfSeguro(cpf: string | null | undefined): string | null {
  const d = normalizarDigitosCpf(cpf);
  if (d.length !== 11) return null;
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
}

export function mascararEmailSeguro(email: string | null | undefined): string {
  const normalized = normalizarEmailSeguro(email);
  const atIndex = normalized.indexOf('@');
  if (atIndex <= 0) return '***';
  const local = normalized.slice(0, atIndex);
  const domain = normalized.slice(atIndex + 1);
  if (local.length <= 2) {
    return `${local.charAt(0)}***@${domain}`;
  }
  return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
}

export function avaliarRateLimitReenvio(params: {
  ultimoEnvioEm: Date | string | null | undefined;
  enviosUltimas24h: number;
  agoraMs?: number;
}): {
  permitido: boolean;
  aguardarSegundos: number;
  motivo: string | null;
} {
  const agora = params.agoraMs ?? Date.now();

  if (params.enviosUltimas24h >= MAX_DAILY_INVITES_PER_USER) {
    return {
      permitido: false,
      aguardarSegundos: 0,
      motivo: `Limite diário atingido (${MAX_DAILY_INVITES_PER_USER} convites nas últimas 24 horas). Tente novamente mais tarde.`,
    };
  }

  if (params.ultimoEnvioEm) {
    const lastMs =
      params.ultimoEnvioEm instanceof Date
        ? params.ultimoEnvioEm.getTime()
        : Date.parse(String(params.ultimoEnvioEm));
    if (Number.isFinite(lastMs)) {
      const decorridoSeg = Math.floor((agora - lastMs) / 1000);
      if (decorridoSeg >= 0 && decorridoSeg < MIN_RESEND_COOLDOWN_SECONDS) {
        const aguardarSegundos = MIN_RESEND_COOLDOWN_SECONDS - decorridoSeg;
        return {
          permitido: false,
          aguardarSegundos,
          motivo: `Aguarde ${aguardarSegundos}s antes de enviar um novo convite para este colaborador.`,
        };
      }
    }
  }

  return {
    permitido: true,
    aguardarSegundos: 0,
    motivo: null,
  };
}

function avaliarProtecaoAlvoOperador(params: {
  actorId: string;
  actorRole: string;
  actorTenantId: string;
  targetId: string;
  targetRole: string;
  targetEmail: string;
  targetTenantId: string;
}): {
  permitido: boolean;
  contaProtegida: boolean;
  motivoBloqueio: string | null;
} {
  const actorRole = String(params.actorRole ?? '').trim().toUpperCase();
  const targetRole = String(params.targetRole ?? '').trim().toUpperCase();
  const targetEmail = normalizarEmailSeguro(params.targetEmail);

  if (!PAPEIS_OPERADOR_ATIVACAO.has(actorRole)) {
    return {
      permitido: false,
      contaProtegida: false,
      motivoBloqueio: 'Perfil sem permissão para gerenciar acessos de colaboradores.',
    };
  }
  if (
    !params.actorTenantId ||
    !params.targetTenantId ||
    params.actorTenantId !== params.targetTenantId
  ) {
    return {
      permitido: false,
      contaProtegida: true,
      motivoBloqueio: 'Operação não permitida entre serventias diferentes.',
    };
  }
  if (targetRole === 'MASTER' || targetEmail === MASTER_PROTECTED_EMAIL) {
    return {
      permitido: false,
      contaProtegida: true,
      motivoBloqueio: 'Conta MASTER protegida — não pode ser alterada por esta tela.',
    };
  }
  if (params.actorId && params.targetId && params.actorId === params.targetId) {
    return {
      permitido: false,
      contaProtegida: true,
      motivoBloqueio: 'Não é permitido executar esta ação sobre a própria conta.',
    };
  }
  if (actorRole === 'RH' && !PAPEIS_PERMITIDOS_ALVO_RH.has(targetRole)) {
    return {
      permitido: false,
      contaProtegida: true,
      motivoBloqueio:
        'Contas administrativas, de substituição, financeiro ou RH são protegidas e só podem ser gerenciadas pela administração.',
    };
  }
  if (actorRole === 'ADMIN' && targetRole === 'ADMIN') {
    return {
      permitido: false,
      contaProtegida: true,
      motivoBloqueio: 'Apenas o MASTER da plataforma pode gerenciar outra conta ADMIN.',
    };
  }
  return { permitido: true, contaProtegida: false, motivoBloqueio: null };
}

export function avaliarPermissaoEnviarConviteAtivacao(params: {
  actorId: string;
  actorRole: string;
  actorTenantId: string;
  targetId: string;
  targetRole: string;
  targetEmail: string;
  targetTenantId: string;
  estadoConta: EstadoAtivacaoConta;
}): {
  permitido: boolean;
  contaProtegida: boolean;
  motivoBloqueio: string | null;
} {
  const base = avaliarProtecaoAlvoOperador(params);
  if (!base.permitido) return base;

  if (params.estadoConta !== 'PENDENTE_ATIVACAO' && params.estadoConta !== 'ATIVADA') {
    return {
      permitido: false,
      contaProtegida: false,
      motivoBloqueio:
        'Contas suspensas, revogadas ou inativas não podem receber convite. Restabeleça o acesso primeiro.',
    };
  }

  return { permitido: true, contaProtegida: false, motivoBloqueio: null };
}

export function avaliarPermissaoRecuperacaoSenha(params: {
  actorId: string;
  actorRole: string;
  actorTenantId: string;
  targetId: string;
  targetRole: string;
  targetEmail: string;
  targetTenantId: string;
  estadoConta: EstadoAtivacaoConta;
}): {
  permitido: boolean;
  contaProtegida: boolean;
  motivoBloqueio: string | null;
} {
  const base = avaliarProtecaoAlvoOperador(params);
  if (!base.permitido) return base;

  if (params.estadoConta !== 'ATIVADA') {
    return {
      permitido: false,
      contaProtegida: false,
      motivoBloqueio: 'A recuperação de senha só está disponível para contas ativas.',
    };
  }

  return { permitido: true, contaProtegida: false, motivoBloqueio: null };
}

export function avaliarPermissaoAlterarStatusAcesso(params: {
  actorId: string;
  actorRole: string;
  actorTenantId: string;
  targetId: string;
  targetRole: string;
  targetEmail: string;
  targetTenantId: string;
  estadoConta: EstadoAtivacaoConta;
  acao: AcaoStatusAcesso;
}): {
  permitido: boolean;
  contaProtegida: boolean;
  motivoBloqueio: string | null;
} {
  const base = avaliarProtecaoAlvoOperador(params);
  if (!base.permitido) return base;

  if (params.acao === 'SUSPENDER') {
    if (params.estadoConta !== 'ATIVADA' && params.estadoConta !== 'PENDENTE_ATIVACAO') {
      return {
        permitido: false,
        contaProtegida: false,
        motivoBloqueio: 'Somente contas ativas ou pendentes de ativação podem ser suspensas.',
      };
    }
  } else if (params.acao === 'REVOGAR') {
    if (
      params.estadoConta !== 'ATIVADA' &&
      params.estadoConta !== 'PENDENTE_ATIVACAO' &&
      params.estadoConta !== 'SUSPENSA'
    ) {
      return {
        permitido: false,
        contaProtegida: false,
        motivoBloqueio: 'Esta conta já está revogada ou inativa.',
      };
    }
  } else if (params.acao === 'RESTABELECER') {
    if (
      params.estadoConta !== 'SUSPENSA' &&
      params.estadoConta !== 'REVOGADA' &&
      params.estadoConta !== 'INATIVA'
    ) {
      return {
        permitido: false,
        contaProtegida: false,
        motivoBloqueio: 'Somente contas suspensas, revogadas ou inativas podem ser restabelecidas.',
      };
    }
  }

  return { permitido: true, contaProtegida: false, motivoBloqueio: null };
}

export function avaliarRateLimitRecuperacaoSenha(params: {
  ultimoEnvioEm: Date | string | null | undefined;
  enviosUltimas24h: number;
  agoraMs?: number;
}): {
  permitido: boolean;
  aguardarSegundos: number;
  motivo: string | null;
} {
  const agora = params.agoraMs ?? Date.now();

  if (params.enviosUltimas24h >= MAX_DAILY_PASSWORD_RESETS_PER_USER) {
    return {
      permitido: false,
      aguardarSegundos: 0,
      motivo: `Limite diário atingido (${MAX_DAILY_PASSWORD_RESETS_PER_USER} links de recuperação nas últimas 24 horas).`,
    };
  }

  if (params.ultimoEnvioEm) {
    const lastMs =
      params.ultimoEnvioEm instanceof Date
        ? params.ultimoEnvioEm.getTime()
        : Date.parse(String(params.ultimoEnvioEm));
    if (Number.isFinite(lastMs)) {
      const decorridoSeg = Math.floor((agora - lastMs) / 1000);
      if (decorridoSeg >= 0 && decorridoSeg < MIN_RESEND_COOLDOWN_SECONDS) {
        const aguardarSegundos = MIN_RESEND_COOLDOWN_SECONDS - decorridoSeg;
        return {
          permitido: false,
          aguardarSegundos,
          motivo: `Aguarde ${aguardarSegundos}s antes de enviar outro link de recuperação.`,
        };
      }
    }
  }

  return {
    permitido: true,
    aguardarSegundos: 0,
    motivo: null,
  };
}

export function sanitizarErroEntregaEmail(raw: string | null | undefined): string | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const sanitized = text
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [OCULTO]')
    .replace(/(pass|password|token|apikey|api_key|secret)=([^&\s]+)/gi, '$1=[OCULTO]')
    .replace(/https?:\/\/[^@\s/]+:[^@\s/]+@/gi, 'https://[OCULTO]@')
    .replace(/\s+/g, ' ')
    .trim();
  return sanitized.length > 240 ? `${sanitized.slice(0, 237)}...` : sanitized;
}

export function avaliarElegibilidadePreparacaoContaLegada(params: {
  actorId: string;
  actorRole: string;
  actorTenantId: string;
  targetId: string;
  targetRole: string;
  targetEmail: string;
  targetTenantId: string;
  statusUsuario: string | null | undefined;
  possuiConviteAceito: boolean;
  primeiroAcessoEm: string | Date | null | undefined;
  possuiAtividadeHistorica: boolean;
  possuiTotpAtivo: boolean;
}): { elegivel: boolean; motivoBloqueio: string | null } {
  const actorRole = String(params.actorRole ?? '').trim().toUpperCase();
  const targetRole = String(params.targetRole ?? '').trim().toUpperCase();
  const targetEmail = normalizarEmailSeguro(params.targetEmail);
  const statusNorm = String(params.statusUsuario ?? 'ativo').trim().toLowerCase();

  if (!PAPEIS_APROVADOR_TROCA_EMAIL.has(actorRole)) {
    return {
      elegivel: false,
      motivoBloqueio:
        'Apenas ADMIN ou MASTER podem preparar contas legadas para o 1º convite.',
    };
  }

  if (
    !params.actorTenantId ||
    !params.targetTenantId ||
    params.actorTenantId !== params.targetTenantId
  ) {
    return {
      elegivel: false,
      motivoBloqueio: 'Operação não permitida entre serventias diferentes.',
    };
  }

  if (params.actorId && params.targetId && params.actorId === params.targetId) {
    return {
      elegivel: false,
      motivoBloqueio: 'Não é permitido preparar a própria conta para 1º convite.',
    };
  }

  if (targetRole === 'MASTER' || targetEmail === MASTER_PROTECTED_EMAIL) {
    return {
      elegivel: false,
      motivoBloqueio: 'Conta MASTER protegida — não pode ser preparada para 1º convite.',
    };
  }

  if (!PAPEIS_PERMITIDOS_ALVO_RH.has(targetRole)) {
    return {
      elegivel: false,
      motivoBloqueio:
        'Apenas contas operacionais (COLABORADOR, USER ou VISITANTE) podem ser preparadas.',
    };
  }

  if (statusNorm !== 'ativo') {
    return {
      elegivel: false,
      motivoBloqueio: 'Somente contas com status ativo podem ser preparadas para 1º convite.',
    };
  }

  if (params.possuiConviteAceito) {
    return {
      elegivel: false,
      motivoBloqueio: 'A conta já possui convite aceito.',
    };
  }

  if (params.primeiroAcessoEm) {
    return {
      elegivel: false,
      motivoBloqueio: 'A conta já realizou acesso ao sistema.',
    };
  }

  if (params.possuiAtividadeHistorica) {
    return {
      elegivel: false,
      motivoBloqueio: 'A conta já possui histórico de atividade no sistema.',
    };
  }

  if (params.possuiTotpAtivo) {
    return {
      elegivel: false,
      motivoBloqueio: 'A conta já possui autenticação em dois fatores (2FA) ativa.',
    };
  }

  return { elegivel: true, motivoBloqueio: null };
}

import { describe, expect, it } from 'vitest';
import {
  auditarEmailColaborador,
  cruzarColaboradoresComListaOficial,
  detectarDominioPredominante,
  distanciaDamerauLevenshtein,
  parsearListaOficialEmails,
} from '@/lib/rh/ativacao-acesso-email-audit';

describe('ativacao-acesso-email-audit — detector de typos e conferência Zimbra/CSV', () => {
  it('calcula distância Damerau-Levenshtein incluindo transposição adjacente', () => {
    expect(distanciaDamerauLevenshtein('maria', 'maira')).toBe(1);
    expect(distanciaDamerauLevenshtein('7risp.com.br', '7rsp.com.br')).toBe(1);
    expect(distanciaDamerauLevenshtein('silva', 'silva')).toBe(0);
  });

  it('detecta domínio institucional predominante ignorando provedores gratuitos', () => {
    expect(
      detectarDominioPredominante([
        'a@7risp.com.br',
        'b@7risp.com.br',
        'c@7risp.com.br',
        'd@gmail.com',
        'e@gmail.com',
        'f@gmail.com',
        'g@gmail.com',
      ]),
    ).toBe('7risp.com.br');

    expect(detectarDominioPredominante(['a@gmail.com', 'b@hotmail.com'])).toBeNull();
  });

  it('detecta typos de domínio institucional, provedor comum, formato inválido e grafia do nome sem falso positivo', () => {
    const dom = '7risp.com.br';

    // Falta .br no domínio institucional
    const faltaBr = auditarEmailColaborador(
      { nome: 'Ana Souza', email: 'ana.souza@7risp.com' },
      { dominioPredominante: dom },
    );
    expect(faltaBr.suspeito).toBe(true);
    expect(faltaBr.severidade).toBe('ALTA');
    expect(faltaBr.emailSugerido).toBe('ana.souza@7risp.com.br');

    // Letra faltando no domínio institucional
    const domTypo = auditarEmailColaborador(
      { nome: 'Ana Souza', email: 'ana.souza@7rsp.com.br' },
      { dominioPredominante: dom },
    );
    expect(domTypo.suspeito).toBe(true);
    expect(domTypo.emailSugerido).toBe('ana.souza@7risp.com.br');

    // Typo em provedor gratuito
    const gmailTypo = auditarEmailColaborador(
      { nome: 'Ana Souza', email: 'ana.souza@gamil.com' },
      { dominioPredominante: dom },
    );
    expect(gmailTypo.suspeito).toBe(true);
    expect(gmailTypo.emailSugerido).toBe('ana.souza@gmail.com');

    // Formato inválido com vírgula/espaço/acento
    const fmt = auditarEmailColaborador(
      { nome: 'João Silva', email: 'joão silva@7risp,com.br' },
      { dominioPredominante: dom },
    );
    expect(fmt.suspeito).toBe(true);
    expect(fmt.severidade).toBe('ALTA');
    expect(fmt.emailSugerido).toBe('joaosilva@7risp.com.br');

    // Transposição de letra em relação ao nome do cadastro
    const nomeTypo = auditarEmailColaborador(
      { nome: 'Maria Silva', email: 'maira.silva@7risp.com.br' },
      { dominioPredominante: dom },
    );
    expect(nomeTypo.suspeito).toBe(true);
    expect(nomeTypo.severidade).toBe('MEDIA');
    expect(nomeTypo.emailSugerido).toBe('maria.silva@7risp.com.br');

    // Abreviações válidas e e-mail correto: sem falso positivo
    expect(
      auditarEmailColaborador(
        { nome: 'Eduardo Oliveira', email: 'edu.oliveira@7risp.com.br' },
        { dominioPredominante: dom },
      ).suspeito,
    ).toBe(false);
    expect(
      auditarEmailColaborador(
        { nome: 'Henrique Gama', email: 'h.gama@7risp.com.br' },
        { dominioPredominante: dom },
      ).suspeito,
    ).toBe(false);
  });

  it('interpreta lista do Zimbra (1 por linha) e CSV com delimitadores variados ignorando cabeçalho e duplicados', () => {
    const raw = [
      'Nome;CPF;Email',
      'maria.silva@7risp.com.br',
      'João Souza;12345678901;joao.souza@7risp.com.br',
      'ana.lima@7risp.com.br,Ana Lima',
      'carlos.melo@7risp.com.br\tCarlos Melo',
      'MARIA.SILVA@7RISP.COM.BR',
      'linha-invalida-sem-email',
    ].join('\n');

    const { entradas, linhasIgnoradas } = parsearListaOficialEmails(raw);
    expect(entradas).toHaveLength(4);
    expect(linhasIgnoradas).toBe(2);
    expect(entradas.find((e) => e.email === 'joao.souza@7risp.com.br')?.nome).toBe('João Souza');
    expect(entradas.find((e) => e.email === 'ana.lima@7risp.com.br')?.nome).toBe('Ana Lima');
    expect(entradas.find((e) => e.email === 'carlos.melo@7risp.com.br')?.nome).toBe('Carlos Melo');
  });

  it('cruza colaboradores e separa conferidos, divergentes e não encontrados com segurança', () => {
    const colaboradores = [
      { id: '1', nome: 'Maria Silva', email: 'maria.silva@7risp.com.br', estadoConta: 'PENDENTE_ATIVACAO' },
      { id: '2', nome: 'João Souza', email: 'joao.soza@7risp.com.br', estadoConta: 'PENDENTE_ATIVACAO' },
      { id: '3', nome: 'Ana Paula Lima', email: 'aninha@7risp.com', estadoConta: 'ATIVADA' },
      { id: '4', nome: 'Pedro Santos', email: 'pedro.antigo@7risp.com.br', estadoConta: 'PENDENTE_ATIVACAO' },
    ];
    const oficiais = [
      { nome: 'Maria Silva', email: 'maria.silva@7risp.com.br' },
      { nome: null, email: 'joao.souza@7risp.com.br' },
      { nome: 'Ana Paula Lima', email: 'ana.lima@7risp.com.br' },
    ];

    const res = cruzarColaboradoresComListaOficial(colaboradores, oficiais);
    expect(res.conferidos.map((c) => c.id)).toEqual(['1']);
    expect(res.divergentes).toHaveLength(2);
    expect(res.divergentes.find((d) => d.id === '2')?.emailOficialSugerido).toBe(
      'joao.souza@7risp.com.br',
    );
    expect(res.divergentes.find((d) => d.id === '3')?.emailOficialSugerido).toBe(
      'ana.lima@7risp.com.br',
    );
    expect(res.naoEncontrados.map((n) => n.id)).toEqual(['4']);
  });
});

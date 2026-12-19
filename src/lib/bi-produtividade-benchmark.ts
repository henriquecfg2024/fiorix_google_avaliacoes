export interface ServicoItem {
  id: string;
  numero: string;
  dataHora: string;
  data: string;
  hora: string;
  diaSemana?: string;
  colaborador: string;
  canal: "Digital ONR" | "Presencial";
  tipo: "TÍTULO" | "CERTIDÃO";
  tipoServico: string;
  tipoDetalhado: string;
}

export interface HeatmapCell {
  level: number;
  count: number;
}

export type MatrizHeatmap = Record<string, Record<number, HeatmapCell>>;

// ─────────────────────────────────────────────────────────────────────────────
// DADOS DE BENCHMARK ILUSTRATIVO (REFERÊNCIA DE ALTA FIDELIDADE)
// ─────────────────────────────────────────────────────────────────────────────

export const BENCHMARK_SERVICOS: ServicoItem[] = [
  // 08h
  {
    id: "1",
    numero: "67301",
    dataHora: "13/10 · 08:24",
    data: "2026-10-13",
    hora: "08:24",
    diaSemana: "Sex",
    colaborador: "Gabriel",
    canal: "Digital ONR",
    tipo: "TÍTULO",
    tipoServico: "PRENOTADO",
    tipoDetalhado: "Depósito de títulos ONR",
  },
  {
    id: "2",
    numero: "67302",
    dataHora: "13/10 · 08:45",
    data: "2026-10-13",
    hora: "08:45",
    diaSemana: "Sex",
    colaborador: "Mariana",
    canal: "Presencial",
    tipo: "CERTIDÃO",
    tipoServico: "Certidão Presencial",
    tipoDetalhado: "Consulta de Matrícula balcão",
  },
  // 09h
  {
    id: "3",
    numero: "67320",
    dataHora: "13/10 · 09:15",
    data: "2026-10-13",
    hora: "09:15",
    diaSemana: "Sex",
    colaborador: "Antônio",
    canal: "Digital ONR",
    tipo: "CERTIDÃO",
    tipoServico: "Consulta eletrônica (VM)",
    tipoDetalhado: "Depósito de certidões ONR",
  },
  {
    id: "4",
    numero: "67338",
    dataHora: "13/10 · 09:50",
    data: "2026-10-13",
    hora: "09:50",
    diaSemana: "Sex",
    colaborador: "Juliana",
    canal: "Presencial",
    tipo: "TÍTULO",
    tipoServico: "PRENOTADO",
    tipoDetalhado: "Complemento de depósito balcão",
  },
  // 10h
  {
    id: "5",
    numero: "67345",
    dataHora: "13/10 · 10:18",
    data: "2026-10-13",
    hora: "10:18",
    diaSemana: "Sex",
    colaborador: "eProtocolo",
    canal: "Digital ONR",
    tipo: "TÍTULO",
    tipoServico: "PRENOTADO",
    tipoDetalhado: "Depósito de títulos ONR",
  },
  {
    id: "6",
    numero: "67351",
    dataHora: "13/10 · 10:40",
    data: "2026-10-13",
    hora: "10:40",
    diaSemana: "Sex",
    colaborador: "Carlos",
    canal: "Presencial",
    tipo: "CERTIDÃO",
    tipoServico: "Certidão Presencial",
    tipoDetalhado: "Certidão Vinteanária Balcão",
  },
  // 11h
  {
    id: "7",
    numero: "67364",
    dataHora: "13/10 · 11:15",
    data: "2026-10-13",
    hora: "11:15",
    diaSemana: "Sex",
    colaborador: "Mariana",
    canal: "Presencial",
    tipo: "TÍTULO",
    tipoServico: "PRENOTADO",
    tipoDetalhado: "Depósito de títulos balcão",
  },
  {
    id: "8",
    numero: "67375",
    dataHora: "13/10 · 11:42",
    data: "2026-10-13",
    hora: "11:42",
    diaSemana: "Sex",
    colaborador: "Gabriel",
    canal: "Digital ONR",
    tipo: "CERTIDÃO",
    tipoServico: "Consulta eletrônica (VM)",
    tipoDetalhado: "Certidão digital de matrícula",
  },
  // 12h (Pico)
  {
    id: "9",
    numero: "67382",
    dataHora: "13/10 · 12:53",
    data: "2026-10-13",
    hora: "12:53",
    diaSemana: "Sex",
    colaborador: "eProtocolo",
    canal: "Digital ONR",
    tipo: "TÍTULO",
    tipoServico: "PRENOTADO",
    tipoDetalhado: "Depósito de títulos ONR",
  },
  {
    id: "10",
    numero: "67384",
    dataHora: "13/10 · 12:35",
    data: "2026-10-13",
    hora: "12:35",
    diaSemana: "Sex",
    colaborador: "Fernanda",
    canal: "Presencial",
    tipo: "CERTIDÃO",
    tipoServico: "Certidão Presencial",
    tipoDetalhado: "Certidão de Breve Relato",
  },
  {
    id: "11",
    numero: "67388",
    dataHora: "13/10 · 12:15",
    data: "2026-10-13",
    hora: "12:15",
    diaSemana: "Sex",
    colaborador: "Vinícius",
    canal: "Digital ONR",
    tipo: "CERTIDÃO",
    tipoServico: "Consulta eletrônica (VM)",
    tipoDetalhado: "Consulta eletrônica (VM)",
  },
  // 13h
  {
    id: "12",
    numero: "67390",
    dataHora: "13/10 · 13:45",
    data: "2026-10-13",
    hora: "13:45",
    diaSemana: "Sex",
    colaborador: "Fernanda",
    canal: "Presencial",
    tipo: "CERTIDÃO",
    tipoServico: "Certidão Presencial",
    tipoDetalhado: "Consulta de Matrícula balcão",
  },
  {
    id: "13",
    numero: "67395",
    dataHora: "13/10 · 13:15",
    data: "2026-10-13",
    hora: "13:15",
    diaSemana: "Sex",
    colaborador: "Antônio",
    canal: "Digital ONR",
    tipo: "TÍTULO",
    tipoServico: "PRENOTADO",
    tipoDetalhado: "Complemento de depósito ONR",
  },
  // 14h
  {
    id: "14",
    numero: "67402",
    dataHora: "13/10 · 14:10",
    data: "2026-10-13",
    hora: "14:10",
    diaSemana: "Sex",
    colaborador: "GuilhermeM",
    canal: "Digital ONR",
    tipo: "TÍTULO",
    tipoServico: "PRENOTADO",
    tipoDetalhado: "Complemento de depósito ONR",
  },
  {
    id: "15",
    numero: "67415",
    dataHora: "13/10 · 14:55",
    data: "2026-10-13",
    hora: "14:55",
    diaSemana: "Sex",
    colaborador: "Carlos",
    canal: "Presencial",
    tipo: "TÍTULO",
    tipoServico: "PRENOTADO",
    tipoDetalhado: "Depósito de títulos balcão",
  },
  // 15h
  {
    id: "16",
    numero: "67420",
    dataHora: "13/10 · 15:32",
    data: "2026-10-13",
    hora: "15:32",
    diaSemana: "Sex",
    colaborador: "Mariana",
    canal: "Presencial",
    tipo: "CERTIDÃO",
    tipoServico: "Certidão Presencial",
    tipoDetalhado: "Certidão de Breve Relato",
  },
  {
    id: "17",
    numero: "67428",
    dataHora: "13/10 · 15:48",
    data: "2026-10-13",
    hora: "15:48",
    diaSemana: "Sex",
    colaborador: "eProtocolo",
    canal: "Digital ONR",
    tipo: "TÍTULO",
    tipoServico: "PRENOTADO",
    tipoDetalhado: "Depósito de títulos ONR",
  },
  // 16h
  {
    id: "18",
    numero: "67435",
    dataHora: "13/10 · 16:13",
    data: "2026-10-13",
    hora: "16:13",
    diaSemana: "Sex",
    colaborador: "Rafael",
    canal: "Digital ONR",
    tipo: "CERTIDÃO",
    tipoServico: "Consulta eletrônica (VM)",
    tipoDetalhado: "Consulta eletrônica (VM)",
  },
  {
    id: "19",
    numero: "67437",
    dataHora: "13/10 · 16:19",
    data: "2026-10-13",
    hora: "16:19",
    diaSemana: "Sex",
    colaborador: "Antônio",
    canal: "Digital ONR",
    tipo: "TÍTULO",
    tipoServico: "PRENOTADO",
    tipoDetalhado: "Complemento de depósito ONR",
  },
  {
    id: "20",
    numero: "67439",
    dataHora: "13/10 · 16:22",
    data: "2026-10-13",
    hora: "16:22",
    diaSemana: "Sex",
    colaborador: "Vinícius",
    canal: "Digital ONR",
    tipo: "CERTIDÃO",
    tipoServico: "Consulta eletrônica (VM)",
    tipoDetalhado: "Depósito de certidões ONR",
  },
  {
    id: "21",
    numero: "67440",
    dataHora: "13/10 · 16:29",
    data: "2026-10-13",
    hora: "16:29",
    diaSemana: "Sex",
    colaborador: "Gabriel",
    canal: "Digital ONR",
    tipo: "TÍTULO",
    tipoServico: "PRENOTADO",
    tipoDetalhado: "Depósito de títulos ONR",
  },
  // 17h
  {
    id: "22",
    numero: "67445",
    dataHora: "13/10 · 17:08",
    data: "2026-10-13",
    hora: "17:08",
    diaSemana: "Sex",
    colaborador: "Rafael",
    canal: "Digital ONR",
    tipo: "CERTIDÃO",
    tipoServico: "Consulta eletrônica (VM)",
    tipoDetalhado: "Certidão digital de matrícula",
  },
  {
    id: "23",
    numero: "67448",
    dataHora: "13/10 · 17:25",
    data: "2026-10-13",
    hora: "17:25",
    diaSemana: "Sex",
    colaborador: "Carlos",
    canal: "Presencial",
    tipo: "TÍTULO",
    tipoServico: "PRENOTADO",
    tipoDetalhado: "Complemento de depósito balcão",
  },
];

export const MATRIZ_TODOS: MatrizHeatmap = {
  Seg: { 8: { level: 1, count: 12 }, 9: { level: 1, count: 18 }, 10: { level: 1, count: 42 }, 11: { level: 2, count: 110 }, 12: { level: 3, count: 185 }, 13: { level: 2, count: 95 }, 14: { level: 1, count: 40 }, 15: { level: 1, count: 20 }, 16: { level: 1, count: 15 }, 17: { level: 1, count: 8 } },
  Ter: { 8: { level: 1, count: 14 }, 9: { level: 1, count: 22 }, 10: { level: 1, count: 45 }, 11: { level: 2, count: 118 }, 12: { level: 3, count: 192 }, 13: { level: 2, count: 98 }, 14: { level: 1, count: 44 }, 15: { level: 1, count: 25 }, 16: { level: 1, count: 12 }, 17: { level: 1, count: 6 } },
  Qua: { 8: { level: 1, count: 15 }, 9: { level: 1, count: 19 }, 10: { level: 1, count: 50 }, 11: { level: 3, count: 125 }, 12: { level: 3, count: 205 }, 13: { level: 2, count: 102 }, 14: { level: 1, count: 48 }, 15: { level: 1, count: 28 }, 16: { level: 1, count: 18 }, 17: { level: 1, count: 9 } },
  Qui: { 8: { level: 1, count: 16 }, 9: { level: 1, count: 24 }, 10: { level: 1, count: 52 }, 11: { level: 3, count: 130 }, 12: { level: 3, count: 210 }, 13: { level: 2, count: 105 }, 14: { level: 1, count: 50 }, 15: { level: 1, count: 30 }, 16: { level: 1, count: 19 }, 17: { level: 1, count: 11 } },
  Sex: { 8: { level: 1, count: 18 }, 9: { level: 1, count: 30 }, 10: { level: 2, count: 65 }, 11: { level: 3, count: 145 }, 12: { level: 4, count: 260 }, 13: { level: 3, count: 120 }, 14: { level: 2, count: 55 }, 15: { level: 1, count: 32 }, 16: { level: 1, count: 22 }, 17: { level: 1, count: 14 } },
  Sáb: { 8: { level: 0, count: 0 }, 9: { level: 0, count: 0 }, 10: { level: 0, count: 0 }, 11: { level: 0, count: 0 }, 12: { level: 0, count: 0 }, 13: { level: 0, count: 0 }, 14: { level: 0, count: 0 }, 15: { level: 0, count: 0 }, 16: { level: 0, count: 0 }, 17: { level: 0, count: 0 } },
  Dom: { 8: { level: 0, count: 0 }, 9: { level: 0, count: 0 }, 10: { level: 0, count: 0 }, 11: { level: 0, count: 0 }, 12: { level: 0, count: 0 }, 13: { level: 0, count: 0 }, 14: { level: 0, count: 0 }, 15: { level: 0, count: 0 }, 16: { level: 0, count: 0 }, 17: { level: 0, count: 0 } },
};

export const MATRIZ_DIGITAL: MatrizHeatmap = {
  Seg: { 8: { level: 1, count: 10 }, 9: { level: 1, count: 12 }, 10: { level: 1, count: 32 }, 11: { level: 2, count: 85 }, 12: { level: 3, count: 145 }, 13: { level: 2, count: 70 }, 14: { level: 1, count: 28 }, 15: { level: 1, count: 14 }, 16: { level: 1, count: 10 }, 17: { level: 1, count: 6 } },
  Ter: { 8: { level: 1, count: 11 }, 9: { level: 1, count: 15 }, 10: { level: 1, count: 35 }, 11: { level: 2, count: 90 }, 12: { level: 3, count: 150 }, 13: { level: 2, count: 72 }, 14: { level: 1, count: 30 }, 15: { level: 1, count: 18 }, 16: { level: 1, count: 8 }, 17: { level: 1, count: 4 } },
  Qua: { 8: { level: 1, count: 12 }, 9: { level: 1, count: 14 }, 10: { level: 1, count: 38 }, 11: { level: 2, count: 95 }, 12: { level: 3, count: 160 }, 13: { level: 2, count: 76 }, 14: { level: 1, count: 32 }, 15: { level: 1, count: 20 }, 16: { level: 1, count: 12 }, 17: { level: 1, count: 7 } },
  Qui: { 8: { level: 1, count: 13 }, 9: { level: 1, count: 16 }, 10: { level: 1, count: 40 }, 11: { level: 2, count: 98 }, 12: { level: 3, count: 165 }, 13: { level: 2, count: 78 }, 14: { level: 1, count: 34 }, 15: { level: 1, count: 22 }, 16: { level: 1, count: 14 }, 17: { level: 1, count: 8 } },
  Sex: { 8: { level: 1, count: 14 }, 9: { level: 1, count: 20 }, 10: { level: 1, count: 48 }, 11: { level: 3, count: 110 }, 12: { level: 4, count: 185 }, 13: { level: 2, count: 92 }, 14: { level: 1, count: 38 }, 15: { level: 1, count: 24 }, 16: { level: 1, count: 16 }, 17: { level: 1, count: 10 } },
  Sáb: { 8: { level: 0, count: 0 }, 9: { level: 0, count: 0 }, 10: { level: 0, count: 0 }, 11: { level: 0, count: 0 }, 12: { level: 0, count: 0 }, 13: { level: 0, count: 0 }, 14: { level: 0, count: 0 }, 15: { level: 0, count: 0 }, 16: { level: 0, count: 0 }, 17: { level: 0, count: 0 } },
  Dom: { 8: { level: 0, count: 0 }, 9: { level: 0, count: 0 }, 10: { level: 0, count: 0 }, 11: { level: 0, count: 0 }, 12: { level: 0, count: 0 }, 13: { level: 0, count: 0 }, 14: { level: 0, count: 0 }, 15: { level: 0, count: 0 }, 16: { level: 0, count: 0 }, 17: { level: 0, count: 0 } },
};

export const MATRIZ_PRESENCIAL: MatrizHeatmap = {
  Seg: { 8: { level: 1, count: 2 }, 9: { level: 1, count: 6 }, 10: { level: 1, count: 10 }, 11: { level: 2, count: 25 }, 12: { level: 2, count: 40 }, 13: { level: 2, count: 25 }, 14: { level: 1, count: 12 }, 15: { level: 1, count: 6 }, 16: { level: 1, count: 5 }, 17: { level: 1, count: 2 } },
  Ter: { 8: { level: 1, count: 3 }, 9: { level: 1, count: 7 }, 10: { level: 1, count: 10 }, 11: { level: 2, count: 28 }, 12: { level: 2, count: 42 }, 13: { level: 2, count: 26 }, 14: { level: 1, count: 14 }, 15: { level: 1, count: 7 }, 16: { level: 1, count: 4 }, 17: { level: 1, count: 2 } },
  Qua: { 8: { level: 1, count: 3 }, 9: { level: 1, count: 5 }, 10: { level: 1, count: 12 }, 11: { level: 2, count: 30 }, 12: { level: 3, count: 45 }, 13: { level: 2, count: 26 }, 14: { level: 1, count: 16 }, 15: { level: 1, count: 8 }, 16: { level: 1, count: 6 }, 17: { level: 1, count: 2 } },
  Qui: { 8: { level: 1, count: 3 }, 9: { level: 1, count: 8 }, 10: { level: 1, count: 12 }, 11: { level: 2, count: 32 }, 12: { level: 3, count: 45 }, 13: { level: 2, count: 27 }, 14: { level: 1, count: 16 }, 15: { level: 1, count: 8 }, 16: { level: 1, count: 5 }, 17: { level: 1, count: 3 } },
  Sex: { 8: { level: 1, count: 4 }, 9: { level: 1, count: 10 }, 10: { level: 1, count: 17 }, 11: { level: 4, count: 75 }, 12: { level: 3, count: 55 }, 13: { level: 2, count: 28 }, 14: { level: 1, count: 17 }, 15: { level: 1, count: 8 }, 16: { level: 1, count: 6 }, 17: { level: 1, count: 4 } },
  Sáb: { 8: { level: 0, count: 0 }, 9: { level: 0, count: 0 }, 10: { level: 0, count: 0 }, 11: { level: 0, count: 0 }, 12: { level: 0, count: 0 }, 13: { level: 0, count: 0 }, 14: { level: 0, count: 0 }, 15: { level: 0, count: 0 }, 16: { level: 0, count: 0 }, 17: { level: 0, count: 0 } },
  Dom: { 8: { level: 0, count: 0 }, 9: { level: 0, count: 0 }, 10: { level: 0, count: 0 }, 11: { level: 0, count: 0 }, 12: { level: 0, count: 0 }, 13: { level: 0, count: 0 }, 14: { level: 0, count: 0 }, 15: { level: 0, count: 0 }, 16: { level: 0, count: 0 }, 17: { level: 0, count: 0 } },
};

export const DESTAQUES_BENCHMARK = {
  todos: {
    pico: { titulo: "Sexta-feira · 12h53", detalhe: "260 autenticações no pico · Geral", badge: "Pico geral na sexta" },
    usuario: { nome: "eProtocolo", detalhe: "2.534 autenticações · 38% do total", rotulo: "CANAL DIGITAL ONR" },
    servico: { nome: "Consulta eletrônica (VM)", detalhe: "2.510 autenticações · 37% do total", rotulo: "CERTIDÃO DIGITAL" },
  },
  digital: {
    pico: { titulo: "Sexta-feira · 12h53", detalhe: "185 autenticações no pico · ONR Digital", badge: "Pico digital às 12h53" },
    usuario: { nome: "eProtocolo", detalhe: "2.534 autenticações · 55,7% do canal", rotulo: "INTEGRAÇÃO ONR" },
    servico: { nome: "Consulta eletrônica (VM)", detalhe: "2.510 autenticações · 55,2% do canal", rotulo: "CERTIDÃO DIGITAL" },
  },
  presencial: {
    pico: { titulo: "Sexta-feira · 11h15", detalhe: "75 atendimentos no pico · Balcão presencial", badge: "Pico presencial às 11h15" },
    usuario: { nome: "Mariana", detalhe: "842 atendimentos · 38,7% do balcão", rotulo: "ATENDENTE DE BALCÃO" },
    servico: { nome: "Depósito de títulos balcão", detalhe: "920 atendimentos · 42,3% do balcão", rotulo: "TÍTULO PRESENCIAL" },
  },
};

export const ANDAMENTOS_BENCHMARK = {
  todos: [
    { nome: "Consulta eletrônica (VM)", volume: "2.510", pct: "37,3%", barPct: "100%" },
    { nome: "Depósito de títulos", volume: "2.031", pct: "30,2%", barPct: "81%" },
    { nome: "Outros serviços", volume: "1.327", pct: "19,7%", barPct: "53%" },
    { nome: "Complemento de depósito", volume: "854", pct: "12,7%", barPct: "34%" },
  ],
  digital: [
    { nome: "Consulta eletrônica (VM)", volume: "2.510", pct: "55,2%", barPct: "100%" },
    { nome: "Depósito de títulos ONR", volume: "1.250", pct: "27,5%", barPct: "50%" },
    { nome: "Complemento de depósito ONR", volume: "580", pct: "12,8%", barPct: "23%" },
    { nome: "Outros serviços digitais", volume: "209", pct: "4,6%", barPct: "9%" },
  ],
  presencial: [
    { nome: "Depósito de títulos balcão", volume: "920", pct: "42,3%", barPct: "100%" },
    { nome: "Certidão de Breve Relato", volume: "640", pct: "29,4%", barPct: "70%" },
    { nome: "Consulta de Matrícula balcão", volume: "339", pct: "15,6%", barPct: "37%" },
    { nome: "Complemento de depósito balcão", volume: "274", pct: "12,6%", barPct: "30%" },
  ],
};

export const VOLUMES_BENCHMARK = {
  todos: { certidoes: "3.240", titulos: "3.482" },
  digital: { certidoes: "2.510", titulos: "2.039" },
  presencial: { certidoes: "730", titulos: "1.443" },
};

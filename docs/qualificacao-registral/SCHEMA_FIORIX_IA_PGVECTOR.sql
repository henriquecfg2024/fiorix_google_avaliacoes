-- ============================================================================
-- SCHEMA DO BANCO DEDICADO FIORIX IA (fiorix_ia) — PostgreSQL 17/18 + pgvector
-- Piloto: 7º Registro de Imóveis de São Paulo (Capital)
--
-- Princípios arquiteturais:
--   1) Banco EXCLUSIVO da IA do FIORIX (jamais instalar em SRVSQL\WEBRI ou
--      SRVSIPLANIA\SiplanIA).
--   2) Zero escrita em arquivos .KEN; toda lavratura oficial e selagem ocorrem
--      exclusivamente no sistema WebRI (Siplan).
--   3) Busca híbrida moderna: Pré-filtro SQL ACID (tenant_id + vigência) +
--      Full-Text Search (BM25/tsvector) + Vetores densos (pgvector HNSW) +
--      Reciprocal Rank Fusion (RRF).
--   4) Nota opcional para escala DiskANN em VM dedicada: se pgvectorscale
--      estiver disponível, substituir/complementar HNSW por USING diskann.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS vector;
-- Opcional (quando suportado pelo provedor/VM dedicada):
-- CREATE EXTENSION IF NOT EXISTS vectorscale CASCADE;

-- ============================================================================
-- DOMÍNIO 1 — BASE NORMATIVA VIVA E VETORIAL (TEMPUS REGIT ACTUM)
-- ============================================================================

CREATE TABLE IF NOT EXISTS ia_norma (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id               TEXT, -- NULL = norma nacional/estadual/municipal compartilhada
    tipo_norma              TEXT NOT NULL CHECK (tipo_norma IN (
                                'LEI_FEDERAL',
                                'LEI_ESTADUAL_SP',
                                'LEI_MUNICIPAL_SP',
                                'NSCGJ_SP',
                                'PROVIMENTO_CNJ',
                                'ITN_ONR',
                                'DECISAO_1VRP_CSM',
                                'COMUNICADO_ANOREG_ARISP'
                            )),
    esfera                  TEXT NOT NULL CHECK (esfera IN ('FEDERAL', 'ESTADUAL_SP', 'MUNICIPAL_SP', 'ONR_CNJ', 'SERVENTIA')),
    identificacao           TEXT NOT NULL, -- ex.: 'Provimento CNJ nº 224/2026', 'LC nº 214/2025'
    titulo                  TEXT NOT NULL,
    orgao_emissor           TEXT NOT NULL,
    status                  TEXT NOT NULL DEFAULT 'A_VALIDAR' CHECK (status IN ('A_VALIDAR', 'VIGENTE', 'REVOGADO', 'SUSPENSO')),
    vigencia_inicio         DATE,
    vigencia_fim            DATE,
    url_oficial             TEXT,
    hash_sha256             TEXT NOT NULL,
    versao                  INT NOT NULL DEFAULT 1,
    aprenda_mais_norma_id   TEXT, -- vínculo opcional com fiorix_aprenda_mais_normas.id
    resumo_executivo        TEXT,
    pontos_praticos_json    JSONB NOT NULL DEFAULT '[]'::jsonb,
    validado_por            TEXT,
    validado_em             TIMESTAMPTZ,
    criado_em               TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_ia_norma_ident_versao UNIQUE (identificacao, versao)
);

CREATE INDEX IF NOT EXISTS idx_ia_norma_status_tipo ON ia_norma (status, tipo_norma);
CREATE INDEX IF NOT EXISTS idx_ia_norma_vigencia ON ia_norma (vigencia_inicio, vigencia_fim);

CREATE TABLE IF NOT EXISTS ia_norma_dispositivo_chunk (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    norma_id                UUID NOT NULL REFERENCES ia_norma(id) ON DELETE CASCADE,
    codigo_dispositivo      TEXT NOT NULL, -- ex.: 'Art. 198', 'Cap. XX, Item 38', 'ITN 002 § 4º'
    caminho_hierarquico     TEXT,          -- ex.: 'Título V > Capítulo I > Art. 198'
    texto_integral          TEXT NOT NULL,
    resumo_pratico          TEXT,
    vigencia_inicio         DATE,
    vigencia_fim            DATE,
    status                  TEXT NOT NULL DEFAULT 'A_VALIDAR' CHECK (status IN ('A_VALIDAR', 'VIGENTE', 'REVOGADO', 'SUSPENSO')),
    chunk_hash_sha256       TEXT NOT NULL,
    embedding               vector(1536),
    tsv                     tsvector GENERATED ALWAYS AS (
                                to_tsvector(
                                    'portuguese',
                                    coalesce(codigo_dispositivo, '') || ' ' ||
                                    coalesce(caminho_hierarquico, '') || ' ' ||
                                    coalesce(texto_integral, '') || ' ' ||
                                    coalesce(resumo_pratico, '')
                                )
                            ) STORED,
    criado_em               TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_ia_norma_dispositivo_hash UNIQUE (norma_id, codigo_dispositivo, chunk_hash_sha256)
);

CREATE INDEX IF NOT EXISTS idx_ia_norma_chunk_status_vig
    ON ia_norma_dispositivo_chunk (status, vigencia_inicio, vigencia_fim);
CREATE INDEX IF NOT EXISTS idx_ia_norma_chunk_tsv
    ON ia_norma_dispositivo_chunk USING GIN (tsv);
CREATE INDEX IF NOT EXISTS idx_ia_norma_chunk_embedding_hnsw
    ON ia_norma_dispositivo_chunk USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

CREATE TABLE IF NOT EXISTS ia_norma_ciencia (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           TEXT NOT NULL,
    usuario_id          TEXT NOT NULL,
    norma_id            UUID NOT NULL REFERENCES ia_norma(id) ON DELETE CASCADE,
    versao              INT NOT NULL,
    comprovante_hash    TEXT NOT NULL UNIQUE,
    lido_em             TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_ia_norma_ciencia UNIQUE (tenant_id, usuario_id, norma_id, versao)
);

-- ============================================================================
-- DOMÍNIO 2 — MODELOS CURADOS & ALARME AUTOMÁTICO DE REVOGAÇÃO
-- ============================================================================

CREATE TABLE IF NOT EXISTS ia_modelo_ato_ou_nota (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           TEXT NOT NULL,
    tipo                TEXT NOT NULL CHECK (tipo IN ('MINUTA_REGISTRO', 'MINUTA_AVERBACAO', 'NOTA_DEVOLUTIVA')),
    titulo              TEXT NOT NULL,
    codigo_lna_srei     TEXT, -- classificação ITN 004 / LNA-SREI
    fator_exigencia     TEXT, -- ex.: 'DISPONIBILIDADE', 'CONTINUIDADE', 'ESPECIALIDADE', 'FISCAL'
    corpo_template      TEXT NOT NULL,
    status              TEXT NOT NULL DEFAULT 'ATIVO' CHECK (status IN ('ATIVO', 'REVISAO_OBRIGATORIA', 'INATIVO')),
    motivo_revisao      TEXT,
    versao              INT NOT NULL DEFAULT 1,
    embedding           vector(1536),
    criado_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ia_modelo_tenant_status
    ON ia_modelo_ato_ou_nota (tenant_id, tipo, status);
CREATE INDEX IF NOT EXISTS idx_ia_modelo_embedding_hnsw
    ON ia_modelo_ato_ou_nota USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

CREATE TABLE IF NOT EXISTS ia_modelo_norma_vinculo (
    modelo_id           UUID NOT NULL REFERENCES ia_modelo_ato_ou_nota(id) ON DELETE CASCADE,
    dispositivo_id      UUID NOT NULL REFERENCES ia_norma_dispositivo_chunk(id) ON DELETE RESTRICT,
    criado_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (modelo_id, dispositivo_id)
);

-- Alarme automático: quando um dispositivo legal é revogado ou suspenso,
-- todo modelo vinculado é marcado imediatamente como REVISAO_OBRIGATORIA.
CREATE OR REPLACE FUNCTION trg_marcar_modelos_revisao_ao_revogar_norma()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status IN ('REVOGADO', 'SUSPENSO') AND OLD.status IS DISTINCT FROM NEW.status THEN
        UPDATE ia_modelo_ato_ou_nota m
           SET status = 'REVISAO_OBRIGATORIA',
               motivo_revisao = format(
                   'Dispositivo %s alterado para %s em %s',
                   NEW.codigo_dispositivo,
                   NEW.status,
                   to_char(now(), 'YYYY-MM-DD HH24:MI')
               ),
               atualizado_em = now()
          FROM ia_modelo_norma_vinculo v
         WHERE v.modelo_id = m.id
           AND v.dispositivo_id = NEW.id
           AND m.status = 'ATIVO';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tg_ia_norma_chunk_revogacao ON ia_norma_dispositivo_chunk;
CREATE TRIGGER tg_ia_norma_chunk_revogacao
AFTER UPDATE OF status ON ia_norma_dispositivo_chunk
FOR EACH ROW
EXECUTE FUNCTION trg_marcar_modelos_revisao_ao_revogar_norma();

-- ============================================================================
-- DOMÍNIO 3 — GÊMEO ESTRUTURADO DA MATRÍCULA & GRAPHRAG LEVE
-- ============================================================================

CREATE TABLE IF NOT EXISTS ia_matricula_gemeo (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id                   TEXT NOT NULL,
    matricula_numero            BIGINT NOT NULL,
    livro                       TEXT NOT NULL DEFAULT 'LV2',
    caminho_ken_referencia      TEXT NOT NULL, -- somente leitura em SRVFILES
    fonte_ocr_hash_sha256       TEXT NOT NULL,
    qtd_paginas_lv2             INT NOT NULL DEFAULT 0,
    titulares_atuais_json       JSONB NOT NULL DEFAULT '[]'::jsonb,
    imovel_especialidade_json   JSONB NOT NULL DEFAULT '{}'::jsonb, -- sql_municipal, cib_sinter, car, ccir, area
    resumo_cadeia_json          JSONB NOT NULL DEFAULT '[]'::jsonb,
    defasagem_ocr_detectada     BOOLEAN NOT NULL DEFAULT false,
    extraido_em                 TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em               TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_ia_matricula_gemeo UNIQUE (tenant_id, livro, matricula_numero)
);

CREATE INDEX IF NOT EXISTS idx_ia_matricula_gemeo_hash
    ON ia_matricula_gemeo (tenant_id, fonte_ocr_hash_sha256);

CREATE TABLE IF NOT EXISTS ia_matricula_onus_edge (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           TEXT NOT NULL,
    gemeo_id            UUID NOT NULL REFERENCES ia_matricula_gemeo(id) ON DELETE CASCADE,
    ato_origem          TEXT NOT NULL, -- ex.: 'Av.07', 'R.04'
    tipo_onus           TEXT NOT NULL, -- ex.: 'ALIENACAO_FIDUCIARIA', 'HIPOTECA', 'PENHORA', 'INDISPONIBILIDADE_CNIB'
    status_onus         TEXT NOT NULL CHECK (status_onus IN ('ATIVO', 'CANCELADO', 'CONSOLIDADO', 'SUSPENSO')),
    ato_baixa           TEXT,          -- ex.: 'Av.08'
    credor_ou_juizo     TEXT,
    pagina_ken          INT,
    detalhes_json       JSONB NOT NULL DEFAULT '{}'::jsonb,
    criado_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ia_onus_gemeo_status
    ON ia_matricula_onus_edge (tenant_id, gemeo_id, status_onus);

-- ============================================================================
-- DOMÍNIO 4 — CURSOR SIPLANIA, DOSSIÊ CANÔNICO, WORM E GATE NOMINAL
-- ============================================================================

CREATE TABLE IF NOT EXISTS ia_siplania_sync_cursor (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           TEXT NOT NULL,
    origem_tabela       TEXT NOT NULL, -- nome exato descoberto no diagnóstico
    ultimo_id_bigint    BIGINT,
    ultimo_updated_at   TIMESTAMPTZ,
    ultimo_ciclo_status TEXT NOT NULL DEFAULT 'AGUARDANDO', -- 'OK' | 'OK_EMPTY' | 'ERRO_TRANSITORIO'
    ultimo_erro_sanit   TEXT,
    atualizado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_ia_siplania_cursor UNIQUE (tenant_id, origem_tabela)
);

CREATE TABLE IF NOT EXISTS ia_dossie_qualificacao (
    id                                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id                           TEXT NOT NULL,
    protocolo_webri                     TEXT NOT NULL,
    matriculas_referencia               TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    natureza_titulo                     TEXT,
    prazo_prenotacao_data               DATE,
    status                              TEXT NOT NULL DEFAULT 'AGUARDANDO_QUALIFICACAO' CHECK (status IN (
                                            'AGUARDANDO_QUALIFICACAO',
                                            'EM_QUALIFICACAO',
                                            'PENDENTE_CONFERENCIA_VISUAL',
                                            'APTO_AGUARDANDO_GATE',
                                            'HOMOLOGADO_PARA_WEBRI',
                                            'ASSENTADO_CONFIRMADO_WEBRI',
                                            'DEVOLVIDO_NOTA_EXIGENCIAS',
                                            'CANCELADO_OU_EXPIRADO_WEBRI'
                                        )),
    escrevente_atribuido_id             TEXT,
    -- Integração somente leitura com robô horário do SiplanIA
    siplania_robo_executado_em          TIMESTAMPTZ,
    siplania_pre_classificacao          TEXT,
    siplania_payload_sanitizado_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- Trava contra o delay de 1h do robô horário
    contraditorio_live_confirmado_em    TIMESTAMPTZ,
    contraditorio_live_confirmado_por   TEXT,
    -- Segunda Opinião FIORIX (auditoria independente do robô)
    fiorix_segunda_opiniao              TEXT,
    divergencia_detectada               BOOLEAN NOT NULL DEFAULT false,
    divergencias_json                   JSONB NOT NULL DEFAULT '[]'::jsonb,
    -- Controle fiscal Reforma 2027 (em ficha separada da minuta)
    cib_sinter_codigo                   TEXT,
    criado_em                           TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em                       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_ia_dossie_tenant_prot UNIQUE (tenant_id, protocolo_webri)
);

CREATE INDEX IF NOT EXISTS idx_ia_dossie_fila
    ON ia_dossie_qualificacao (tenant_id, status, prazo_prenotacao_data);

CREATE TABLE IF NOT EXISTS ia_dossie_checklist_item (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id               TEXT NOT NULL,
    dossie_id               UUID NOT NULL REFERENCES ia_dossie_qualificacao(id) ON DELETE CASCADE,
    codigo_item             TEXT NOT NULL,
    titulo_item             TEXT NOT NULL,
    status                  TEXT NOT NULL CHECK (status IN ('OK', 'PENDENTE', 'IMPEDITIVO', 'N/A')),
    observacao              TEXT,
    evidencia_pagina_pdf    INT,
    evidencia_pagina_ken    INT,
    evidencia_ato_ref       TEXT,
    atualizado_por          TEXT,
    atualizado_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_ia_checklist_item UNIQUE (dossie_id, codigo_item)
);

-- Trilha cronológica IMUTÁVEL (WORM / Append-Only) — BLOCO INTERNO
CREATE TABLE IF NOT EXISTS ia_dossie_anotacao_worm (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id               TEXT NOT NULL,
    dossie_id               UUID NOT NULL REFERENCES ia_dossie_qualificacao(id) ON DELETE CASCADE,
    bloco                   TEXT NOT NULL DEFAULT 'INTERNO' CHECK (bloco = 'INTERNO'),
    tipo_anotacao           TEXT NOT NULL CHECK (tipo_anotacao IN ('CONFERENCIA', 'DUVIDA', 'EXIGENCIA', 'PARECER', 'LIBERACAO')),
    usuario_id              TEXT NOT NULL,
    autor_nome              TEXT NOT NULL,
    papel_registral         TEXT,
    referencia_pagina_ato   TEXT,
    retifica_anotacao_id    UUID REFERENCES ia_dossie_anotacao_worm(id),
    texto                   TEXT NOT NULL,
    event_hash_sha256       TEXT NOT NULL,
    criado_em               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ia_anotacao_worm_dossie
    ON ia_dossie_anotacao_worm (tenant_id, dossie_id, criado_em DESC);

CREATE OR REPLACE FUNCTION trg_bloquear_mutacao_anotacao_worm()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'ia_dossie_anotacao_worm é estritamente append-only (UPDATE/DELETE proibidos). Registre retificação como novo evento.';
END;
$$;

DROP TRIGGER IF EXISTS tg_ia_anotacao_worm_no_update ON ia_dossie_anotacao_worm;
CREATE TRIGGER tg_ia_anotacao_worm_no_update
BEFORE UPDATE OR DELETE ON ia_dossie_anotacao_worm
FOR EACH ROW
EXECUTE FUNCTION trg_bloquear_mutacao_anotacao_worm();

-- Bloco Externo versionado (Minuta, Nota Devolutiva, Ficha Fiscal SP 2027)
-- + Gate Nominal exigindo competência registral (Lei nº 8.935/1994, art. 20)
CREATE TABLE IF NOT EXISTS ia_dossie_decisao_versao (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id                   TEXT NOT NULL,
    dossie_id                   UUID NOT NULL REFERENCES ia_dossie_qualificacao(id) ON DELETE CASCADE,
    tipo_artefato               TEXT NOT NULL CHECK (tipo_artefato IN ('MINUTA_ATO', 'NOTA_DEVOLUTIVA', 'FICHA_FISCAL_SP_2027')),
    versao                      INT NOT NULL,
    versao_anterior_id          UUID REFERENCES ia_dossie_decisao_versao(id), -- suporte a Reexame por Diff
    atos_propostos_json         JSONB NOT NULL DEFAULT '[]'::jsonb,           -- R./Av. estimados + LNA-SREI + motivo
    conteudo_externo            TEXT NOT NULL,
    conteudo_hash_sha256        TEXT NOT NULL,
    reupload_verificado         BOOLEAN NOT NULL DEFAULT false,
    -- Gate Nominal (perfil técnico ADMIN/MASTER sozinho NÃO concede fé pública)
    gate_status                 TEXT NOT NULL DEFAULT 'AGUARDANDO_GATE' CHECK (gate_status IN ('AGUARDANDO_GATE', 'HOMOLOGADO_PARA_WEBRI', 'DEVOLVIDO_BLOQUEADO')),
    gate_usuario_id             TEXT,
    gate_nome_qualificador      TEXT,
    gate_papel_registral        TEXT CHECK (gate_papel_registral IS NULL OR gate_papel_registral IN ('OFICIAL', 'OFICIAL_SUBSTITUTO', 'ESCREVENTE_AUTORIZADO')),
    gate_contraditorio_ok       BOOLEAN NOT NULL DEFAULT false,
    gate_homologado_em          TIMESTAMPTZ,
    criado_em                   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_ia_decisao_versao UNIQUE (dossie_id, tipo_artefato, versao),
    CONSTRAINT ck_ia_gate_completo CHECK (
        gate_status <> 'HOMOLOGADO_PARA_WEBRI'
        OR (
            gate_usuario_id IS NOT NULL
            AND gate_papel_registral IN ('OFICIAL', 'OFICIAL_SUBSTITUTO', 'ESCREVENTE_AUTORIZADO')
            AND gate_contraditorio_ok = true
            AND gate_homologado_em IS NOT NULL
        )
    )
);

-- ============================================================================
-- DOMÍNIO 5 — BUSCA HÍBRIDA RRF (BM25/FTS + PGVECTOR) & TELEMETRIA
-- ============================================================================

CREATE OR REPLACE FUNCTION ia_buscar_normas_hibrida(
    p_query_text        TEXT,
    p_query_embedding   vector(1536),
    p_data_referencia   DATE DEFAULT CURRENT_DATE,
    p_limit             INT DEFAULT 8,
    p_rrf_k             INT DEFAULT 60
)
RETURNS TABLE (
    dispositivo_id      UUID,
    norma_identificacao TEXT,
    tipo_norma          TEXT,
    codigo_dispositivo  TEXT,
    texto_integral      TEXT,
    resumo_pratico      TEXT,
    score_rrf           DOUBLE PRECISION
)
LANGUAGE sql
STABLE
AS $$
    WITH fts AS (
        SELECT
            c.id,
            ROW_NUMBER() OVER (ORDER BY ts_rank_cd(c.tsv, websearch_to_tsquery('portuguese', p_query_text)) DESC) AS rnk
        FROM ia_norma_dispositivo_chunk c
        JOIN ia_norma n ON n.id = c.norma_id
        WHERE c.status = 'VIGENTE'
          AND n.status = 'VIGENTE'
          AND (c.vigencia_inicio IS NULL OR c.vigencia_inicio <= p_data_referencia)
          AND (c.vigencia_fim IS NULL OR c.vigencia_fim >= p_data_referencia)
          AND c.tsv @@ websearch_to_tsquery('portuguese', p_query_text)
        LIMIT 30
    ),
    vec AS (
        SELECT
            c.id,
            ROW_NUMBER() OVER (ORDER BY c.embedding <=> p_query_embedding) AS rnk
        FROM ia_norma_dispositivo_chunk c
        JOIN ia_norma n ON n.id = c.norma_id
        WHERE c.status = 'VIGENTE'
          AND n.status = 'VIGENTE'
          AND c.embedding IS NOT NULL
          AND (c.vigencia_inicio IS NULL OR c.vigencia_inicio <= p_data_referencia)
          AND (c.vigencia_fim IS NULL OR c.vigencia_fim >= p_data_referencia)
        ORDER BY c.embedding <=> p_query_embedding
        LIMIT 30
    ),
    combinado AS (
        SELECT
            COALESCE(fts.id, vec.id) AS id,
            COALESCE(1.0 / (p_rrf_k + fts.rnk), 0.0) +
            COALESCE(1.0 / (p_rrf_k + vec.rnk), 0.0) AS rrf_score
        FROM fts
        FULL OUTER JOIN vec ON vec.id = fts.id
    )
    SELECT
        c.id AS dispositivo_id,
        n.identificacao AS norma_identificacao,
        n.tipo_norma,
        c.codigo_dispositivo,
        c.texto_integral,
        c.resumo_pratico,
        comb.rrf_score::double precision AS score_rrf
    FROM combinado comb
    JOIN ia_norma_dispositivo_chunk c ON c.id = comb.id
    JOIN ia_norma n ON n.id = c.norma_id
    ORDER BY comb.rrf_score DESC
    LIMIT LEAST(GREATEST(p_limit, 1), 30);
$$;

CREATE TABLE IF NOT EXISTS ia_telemetria_comparacao (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id               TEXT NOT NULL,
    dossie_id               UUID NOT NULL REFERENCES ia_dossie_qualificacao(id) ON DELETE CASCADE,
    decisao_siplania        TEXT,
    decisao_fiorix_ia       TEXT,
    decisao_humana_final    TEXT NOT NULL,
    concordou_siplania      BOOLEAN,
    concordou_fiorix_ia     BOOLEAN,
    tempo_analise_seg       INT,
    criado_em               TIMESTAMPTZ NOT NULL DEFAULT now()
);

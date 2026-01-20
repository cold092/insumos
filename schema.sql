-- ============================================
-- SISTEMA DE GESTÃO DE ESTOQUE - BARBEARIA
-- Suporte a multi-filiais, NF-e e OCR
-- ============================================

-- Extensão para UUID (opcional, mas recomendado)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- TABELAS PRINCIPAIS
-- ============================================

-- Unidades/Filiais
CREATE TABLE unidades (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    endereco VARCHAR(255),
    telefone VARCHAR(20),
    tipo VARCHAR(20) NOT NULL DEFAULT 'filial' CHECK (tipo IN ('matriz', 'filial', 'deposito')),
    ativo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Categorias de produtos
CREATE TABLE categorias (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('revenda', 'insumo', 'ambos')),
    descricao TEXT,
    ativo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Fornecedores
CREATE TABLE fornecedores (
    id SERIAL PRIMARY KEY,
    razao_social VARCHAR(200),
    nome_fantasia VARCHAR(200),
    cnpj VARCHAR(18) UNIQUE,
    inscricao_estadual VARCHAR(20),
    endereco VARCHAR(255),
    telefone VARCHAR(20),
    email VARCHAR(100),
    contato_nome VARCHAR(100),
    observacoes TEXT,
    ativo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Produtos
CREATE TABLE produtos (
    id SERIAL PRIMARY KEY,
    categoria_id INTEGER REFERENCES categorias(id),
    fornecedor_padrao_id INTEGER REFERENCES fornecedores(id),
    nome VARCHAR(200) NOT NULL,
    descricao TEXT,
    codigo_barras VARCHAR(50),
    codigo_interno VARCHAR(50),
    unidade_medida VARCHAR(20) NOT NULL DEFAULT 'UN', -- UN, CX, PCT, L, KG, etc
    preco_custo DECIMAL(10,2) DEFAULT 0,
    preco_venda DECIMAL(10,2) DEFAULT 0,
    margem_lucro DECIMAL(5,2), -- percentual
    estoque_minimo INTEGER DEFAULT 0,
    estoque_maximo INTEGER,
    ativo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Usuários do sistema
CREATE TABLE usuarios (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    senha_hash VARCHAR(255) NOT NULL,
    perfil VARCHAR(20) NOT NULL DEFAULT 'operador' CHECK (perfil IN ('admin', 'gerente', 'operador')),
    unidade_id INTEGER REFERENCES unidades(id), -- NULL = acesso a todas
    telefone VARCHAR(20),
    ativo BOOLEAN NOT NULL DEFAULT true,
    ultimo_acesso TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- CONTROLE DE ESTOQUE
-- ============================================

-- Estoque por unidade (quantidade atual em cada filial)
CREATE TABLE estoque_unidade (
    id SERIAL PRIMARY KEY,
    produto_id INTEGER NOT NULL REFERENCES produtos(id),
    unidade_id INTEGER NOT NULL REFERENCES unidades(id),
    quantidade_atual DECIMAL(10,3) NOT NULL DEFAULT 0,
    ultima_movimentacao TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    
    UNIQUE(produto_id, unidade_id)
);

-- Movimentações de estoque
CREATE TABLE movimentacoes (
    id SERIAL PRIMARY KEY,
    produto_id INTEGER NOT NULL REFERENCES produtos(id),
    unidade_origem_id INTEGER REFERENCES unidades(id),
    unidade_destino_id INTEGER REFERENCES unidades(id),
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('entrada', 'saida', 'transferencia', 'ajuste')),
    quantidade DECIMAL(10,3) NOT NULL,
    quantidade_anterior DECIMAL(10,3), -- snapshot do estoque antes
    quantidade_depois DECIMAL(10,3),   -- snapshot do estoque depois
    preco_unitario DECIMAL(10,2),
    valor_total DECIMAL(10,2),
    motivo VARCHAR(100), -- 'venda', 'consumo_interno', 'perda', 'vencimento', 'correcao_inventario'
    observacoes TEXT,
    nota_fiscal_id INTEGER, -- referência pra nota se veio de importação
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    fornecedor_id INTEGER REFERENCES fornecedores(id),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- IMPORTAÇÃO DE NOTAS FISCAIS
-- ============================================

-- Notas fiscais importadas
CREATE TABLE notas_fiscais (
    id SERIAL PRIMARY KEY,
    unidade_id INTEGER NOT NULL REFERENCES unidades(id),
    fornecedor_id INTEGER REFERENCES fornecedores(id),
    numero_nota VARCHAR(20),
    serie VARCHAR(5),
    chave_acesso VARCHAR(44), -- chave de 44 dígitos da NF-e
    data_emissao DATE,
    data_entrada DATE, -- quando chegou fisicamente
    data_importacao TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    valor_total DECIMAL(12,2),
    origem VARCHAR(10) NOT NULL CHECK (origem IN ('xml', 'ocr', 'manual')),
    arquivo_original VARCHAR(255), -- path do arquivo
    arquivo_nome_original VARCHAR(255), -- nome original do upload
    status VARCHAR(20) NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'processando', 'aguardando_vinculacao', 'processada', 'erro', 'cancelada')),
    erro_mensagem TEXT,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    observacoes TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Itens das notas fiscais
CREATE TABLE notas_fiscais_itens (
    id SERIAL PRIMARY KEY,
    nota_fiscal_id INTEGER NOT NULL REFERENCES notas_fiscais(id) ON DELETE CASCADE,
    produto_id INTEGER REFERENCES produtos(id), -- NULL até vincular
    numero_item INTEGER, -- sequencial do item na nota
    codigo_produto_nota VARCHAR(60), -- código do produto na nota do fornecedor
    descricao_original VARCHAR(255) NOT NULL, -- descrição que veio da nota
    ncm VARCHAR(10), -- código NCM
    cfop VARCHAR(5),
    unidade_medida VARCHAR(10),
    quantidade DECIMAL(10,3) NOT NULL,
    valor_unitario DECIMAL(12,4),
    valor_total DECIMAL(12,2),
    vinculado BOOLEAN NOT NULL DEFAULT false,
    ignorar BOOLEAN NOT NULL DEFAULT false, -- se usuário marcar pra ignorar este item
    observacoes TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Cache de vinculação automática (descrição da nota → produto do sistema)
CREATE TABLE produtos_vinculacao (
    id SERIAL PRIMARY KEY,
    descricao_nota VARCHAR(255) NOT NULL,
    codigo_produto_nota VARCHAR(60),
    fornecedor_id INTEGER REFERENCES fornecedores(id),
    produto_id INTEGER NOT NULL REFERENCES produtos(id),
    vezes_usado INTEGER DEFAULT 1, -- quantas vezes esse vínculo foi usado
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    
    UNIQUE(descricao_nota, fornecedor_id)
);

-- ============================================
-- OCR - PROCESSAMENTO DE IMAGENS/PDF
-- ============================================

-- Histórico de processamentos OCR
CREATE TABLE ocr_processamentos (
    id SERIAL PRIMARY KEY,
    nota_fiscal_id INTEGER NOT NULL REFERENCES notas_fiscais(id) ON DELETE CASCADE,
    provider VARCHAR(30) NOT NULL, -- 'google_vision', 'aws_textract', 'tesseract', 'openai_vision'
    texto_extraido TEXT,
    dados_estruturados JSONB, -- JSON com dados parseados
    confianca_media DECIMAL(5,2), -- 0-100
    tempo_processamento_ms INTEGER,
    custo_estimado DECIMAL(10,6), -- custo da API se aplicável
    sucesso BOOLEAN NOT NULL DEFAULT true,
    erro_mensagem TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- TABELAS AUXILIARES
-- ============================================

-- Log de ações do sistema (auditoria)
CREATE TABLE logs_auditoria (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER REFERENCES usuarios(id),
    acao VARCHAR(50) NOT NULL, -- 'login', 'create', 'update', 'delete', 'import', etc
    tabela_afetada VARCHAR(50),
    registro_id INTEGER,
    dados_anteriores JSONB,
    dados_novos JSONB,
    ip_address VARCHAR(45),
    user_agent TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- TABELAS DE VENDAS
-- ============================================

-- Vendas
CREATE TABLE vendas (
    id SERIAL PRIMARY KEY,
    unidade_id INTEGER NOT NULL REFERENCES unidades(id),
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    subtotal DECIMAL(10,2) NOT NULL DEFAULT 0,
    desconto DECIMAL(10,2) NOT NULL DEFAULT 0,
    valor_total DECIMAL(10,2) NOT NULL DEFAULT 0,
    forma_pagamento VARCHAR(30) NOT NULL DEFAULT 'dinheiro', -- dinheiro, pix, cartao_credito, cartao_debito, fiado
    cliente_nome VARCHAR(100),
    cliente_telefone VARCHAR(20),
    observacoes TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'finalizada', -- finalizada, cancelada, pendente
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Itens da venda
CREATE TABLE vendas_itens (
    id SERIAL PRIMARY KEY,
    venda_id INTEGER NOT NULL REFERENCES vendas(id) ON DELETE CASCADE,
    produto_id INTEGER NOT NULL REFERENCES produtos(id),
    quantidade DECIMAL(10,3) NOT NULL,
    preco_unitario DECIMAL(10,2) NOT NULL,
    preco_total DECIMAL(10,2) NOT NULL,
    desconto_item DECIMAL(10,2) DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Índices para vendas
CREATE INDEX idx_vendas_unidade ON vendas(unidade_id);
CREATE INDEX idx_vendas_usuario ON vendas(usuario_id);
CREATE INDEX idx_vendas_data ON vendas(created_at);
CREATE INDEX idx_vendas_status ON vendas(status);
CREATE INDEX idx_vendas_itens_venda ON vendas_itens(venda_id);
CREATE INDEX idx_vendas_itens_produto ON vendas_itens(produto_id);

-- Trigger para updated_at em vendas
CREATE TRIGGER update_vendas_updated_at BEFORE UPDATE ON vendas
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- VIEWS DE VENDAS
-- ============================================

-- Vendas do dia
CREATE VIEW vw_vendas_hoje AS
SELECT 
    v.id,
    v.created_at as hora,
    v.valor_total,
    v.forma_pagamento,
    v.status,
    u.nome as unidade,
    us.nome as vendedor,
    (SELECT COUNT(*) FROM vendas_itens vi WHERE vi.venda_id = v.id) as qtd_itens
FROM vendas v
JOIN unidades u ON u.id = v.unidade_id
JOIN usuarios us ON us.id = v.usuario_id
WHERE DATE(v.created_at) = CURRENT_DATE
ORDER BY v.created_at DESC;

-- Resumo de vendas por unidade
CREATE VIEW vw_vendas_resumo_unidade AS
SELECT 
    u.id as unidade_id,
    u.nome as unidade,
    COUNT(v.id) as total_vendas,
    COALESCE(SUM(v.valor_total), 0) as faturamento,
    COALESCE(AVG(v.valor_total), 0) as ticket_medio
FROM unidades u
LEFT JOIN vendas v ON v.unidade_id = u.id AND v.status = 'finalizada' AND DATE(v.created_at) = CURRENT_DATE
WHERE u.ativo = true
GROUP BY u.id, u.nome
ORDER BY faturamento DESC;

-- Alertas de estoque
CREATE TABLE alertas_estoque (
    id SERIAL PRIMARY KEY,
    produto_id INTEGER NOT NULL REFERENCES produtos(id),
    unidade_id INTEGER NOT NULL REFERENCES unidades(id),
    tipo VARCHAR(30) NOT NULL, -- 'estoque_minimo', 'estoque_zerado', 'vencimento_proximo'
    mensagem TEXT,
    visualizado BOOLEAN DEFAULT false,
    visualizado_por INTEGER REFERENCES usuarios(id),
    visualizado_em TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- ÍNDICES PARA PERFORMANCE
-- ============================================

CREATE INDEX idx_produtos_categoria ON produtos(categoria_id);
CREATE INDEX idx_produtos_codigo_barras ON produtos(codigo_barras);
CREATE INDEX idx_produtos_ativo ON produtos(ativo);

CREATE INDEX idx_estoque_unidade_produto ON estoque_unidade(produto_id);
CREATE INDEX idx_estoque_unidade_unidade ON estoque_unidade(unidade_id);

CREATE INDEX idx_movimentacoes_produto ON movimentacoes(produto_id);
CREATE INDEX idx_movimentacoes_origem ON movimentacoes(unidade_origem_id);
CREATE INDEX idx_movimentacoes_destino ON movimentacoes(unidade_destino_id);
CREATE INDEX idx_movimentacoes_tipo ON movimentacoes(tipo);
CREATE INDEX idx_movimentacoes_data ON movimentacoes(created_at);
CREATE INDEX idx_movimentacoes_nota ON movimentacoes(nota_fiscal_id);

CREATE INDEX idx_notas_fiscais_unidade ON notas_fiscais(unidade_id);
CREATE INDEX idx_notas_fiscais_status ON notas_fiscais(status);
CREATE INDEX idx_notas_fiscais_chave ON notas_fiscais(chave_acesso);

CREATE INDEX idx_notas_itens_nota ON notas_fiscais_itens(nota_fiscal_id);
CREATE INDEX idx_notas_itens_produto ON notas_fiscais_itens(produto_id);
CREATE INDEX idx_notas_itens_vinculado ON notas_fiscais_itens(vinculado);

CREATE INDEX idx_vinculacao_descricao ON produtos_vinculacao(descricao_nota);
CREATE INDEX idx_vinculacao_fornecedor ON produtos_vinculacao(fornecedor_id);

CREATE INDEX idx_alertas_visualizado ON alertas_estoque(visualizado);

-- ============================================
-- TRIGGERS PARA UPDATED_AT
-- ============================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_unidades_updated_at BEFORE UPDATE ON unidades
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_fornecedores_updated_at BEFORE UPDATE ON fornecedores
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_produtos_updated_at BEFORE UPDATE ON produtos
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_usuarios_updated_at BEFORE UPDATE ON usuarios
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_estoque_unidade_updated_at BEFORE UPDATE ON estoque_unidade
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_notas_fiscais_updated_at BEFORE UPDATE ON notas_fiscais
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_produtos_vinculacao_updated_at BEFORE UPDATE ON produtos_vinculacao
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- DADOS INICIAIS (SEED)
-- ============================================

-- Categorias padrão
INSERT INTO categorias (nome, tipo, descricao) VALUES
    ('Bebidas', 'revenda', 'Águas, refrigerantes, energéticos, cervejas'),
    ('Energéticos', 'revenda', 'Red Bull, Monster, etc'),
    ('Cervejas', 'revenda', 'Cervejas em geral'),
    ('Produtos Capilares', 'insumo', 'Pomadas, ceras, gel, spray'),
    ('Lâminas e Navalhas', 'insumo', 'Lâminas descartáveis, navalhas'),
    ('Shampoos e Condicionadores', 'insumo', 'Shampoo, condicionador, leave-in'),
    ('Barba', 'insumo', 'Shaving gel, espuma, óleo de barba, pós-barba'),
    ('Toalhas e Descartáveis', 'insumo', 'Toalhas, capas, papel toalha, luvas'),
    ('Higiene e Limpeza', 'insumo', 'Álcool, desinfetante, barbicida'),
    ('Acessórios', 'revenda', 'Pentes, escovas, bonés');

-- Unidades exemplo
INSERT INTO unidades (nome, endereco, tipo) VALUES
    ('Matriz - Centro', 'Av. Eduardo Ribeiro, 123 - Centro', 'matriz'),
    ('Filial Adrianópolis', 'Rua Belo Horizonte, 456 - Adrianópolis', 'filial'),
    ('Filial Cidade Nova', 'Av. Noel Nutels, 789 - Cidade Nova', 'filial'),
    ('Filial Ponta Negra', 'Av. Coronel Teixeira, 321 - Ponta Negra', 'filial');

-- Usuário admin padrão (senha: admin123 - trocar em produção!)
-- Hash gerado com bcrypt
INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES
    ('Administrador', 'admin@barbearia.com', '$2b$10$X7VYKvQqG8wZ5X5X5X5X5OX5X5X5X5X5X5X5X5X5X5X5X5X5X5X', 'admin');

-- ============================================
-- VIEWS ÚTEIS
-- ============================================

-- Estoque consolidado (todos produtos em todas unidades)
CREATE VIEW vw_estoque_consolidado AS
SELECT 
    p.id as produto_id,
    p.nome as produto,
    p.codigo_barras,
    c.nome as categoria,
    u.id as unidade_id,
    u.nome as unidade,
    COALESCE(e.quantidade_atual, 0) as quantidade,
    p.estoque_minimo,
    CASE 
        WHEN COALESCE(e.quantidade_atual, 0) = 0 THEN 'zerado'
        WHEN COALESCE(e.quantidade_atual, 0) <= p.estoque_minimo THEN 'baixo'
        ELSE 'ok'
    END as status_estoque,
    p.preco_custo,
    p.preco_venda,
    COALESCE(e.quantidade_atual, 0) * p.preco_custo as valor_estoque
FROM produtos p
CROSS JOIN unidades u
LEFT JOIN estoque_unidade e ON e.produto_id = p.id AND e.unidade_id = u.id
LEFT JOIN categorias c ON c.id = p.categoria_id
WHERE p.ativo = true AND u.ativo = true
ORDER BY u.nome, p.nome;

-- Estoque total por produto (soma de todas unidades)
CREATE VIEW vw_estoque_total AS
SELECT 
    p.id as produto_id,
    p.nome as produto,
    p.codigo_barras,
    c.nome as categoria,
    SUM(COALESCE(e.quantidade_atual, 0)) as quantidade_total,
    p.estoque_minimo,
    p.preco_custo,
    p.preco_venda,
    SUM(COALESCE(e.quantidade_atual, 0)) * p.preco_custo as valor_total_estoque
FROM produtos p
LEFT JOIN estoque_unidade e ON e.produto_id = p.id
LEFT JOIN categorias c ON c.id = p.categoria_id
WHERE p.ativo = true
GROUP BY p.id, p.nome, p.codigo_barras, c.nome, p.estoque_minimo, p.preco_custo, p.preco_venda
ORDER BY p.nome;

-- Produtos com estoque baixo
CREATE VIEW vw_estoque_baixo AS
SELECT 
    p.id as produto_id,
    p.nome as produto,
    u.id as unidade_id,
    u.nome as unidade,
    COALESCE(e.quantidade_atual, 0) as quantidade_atual,
    p.estoque_minimo,
    p.estoque_minimo - COALESCE(e.quantidade_atual, 0) as quantidade_faltante
FROM produtos p
CROSS JOIN unidades u
LEFT JOIN estoque_unidade e ON e.produto_id = p.id AND e.unidade_id = u.id
WHERE p.ativo = true 
    AND u.ativo = true
    AND COALESCE(e.quantidade_atual, 0) <= p.estoque_minimo
ORDER BY quantidade_faltante DESC;

-- Movimentações recentes
CREATE VIEW vw_movimentacoes_recentes AS
SELECT 
    m.id,
    m.created_at as data,
    m.tipo,
    p.nome as produto,
    uo.nome as origem,
    ud.nome as destino,
    m.quantidade,
    m.motivo,
    u.nome as usuario,
    f.nome_fantasia as fornecedor
FROM movimentacoes m
JOIN produtos p ON p.id = m.produto_id
LEFT JOIN unidades uo ON uo.id = m.unidade_origem_id
LEFT JOIN unidades ud ON ud.id = m.unidade_destino_id
JOIN usuarios u ON u.id = m.usuario_id
LEFT JOIN fornecedores f ON f.id = m.fornecedor_id
ORDER BY m.created_at DESC;

-- Notas pendentes de processamento
CREATE VIEW vw_notas_pendentes AS
SELECT 
    nf.id,
    nf.numero_nota,
    nf.data_emissao,
    nf.data_importacao,
    nf.origem,
    nf.status,
    f.nome_fantasia as fornecedor,
    u.nome as unidade,
    nf.valor_total,
    COUNT(nfi.id) as total_itens,
    SUM(CASE WHEN nfi.vinculado THEN 1 ELSE 0 END) as itens_vinculados
FROM notas_fiscais nf
LEFT JOIN fornecedores f ON f.id = nf.fornecedor_id
LEFT JOIN unidades u ON u.id = nf.unidade_id
LEFT JOIN notas_fiscais_itens nfi ON nfi.nota_fiscal_id = nf.id
WHERE nf.status NOT IN ('processada', 'cancelada')
GROUP BY nf.id, nf.numero_nota, nf.data_emissao, nf.data_importacao, 
         nf.origem, nf.status, f.nome_fantasia, u.nome, nf.valor_total
ORDER BY nf.data_importacao DESC;

-- ============================================
-- FUNCTIONS ÚTEIS
-- ============================================

-- Função para atualizar estoque após movimentação
CREATE OR REPLACE FUNCTION fn_atualizar_estoque()
RETURNS TRIGGER AS $$
BEGIN
    -- Saída ou transferência (baixa na origem)
    IF NEW.unidade_origem_id IS NOT NULL THEN
        INSERT INTO estoque_unidade (produto_id, unidade_id, quantidade_atual, ultima_movimentacao)
        VALUES (NEW.produto_id, NEW.unidade_origem_id, -NEW.quantidade, NEW.created_at)
        ON CONFLICT (produto_id, unidade_id) 
        DO UPDATE SET 
            quantidade_atual = estoque_unidade.quantidade_atual - NEW.quantidade,
            ultima_movimentacao = NEW.created_at,
            updated_at = CURRENT_TIMESTAMP;
    END IF;
    
    -- Entrada ou transferência (soma no destino)
    IF NEW.unidade_destino_id IS NOT NULL THEN
        INSERT INTO estoque_unidade (produto_id, unidade_id, quantidade_atual, ultima_movimentacao)
        VALUES (NEW.produto_id, NEW.unidade_destino_id, NEW.quantidade, NEW.created_at)
        ON CONFLICT (produto_id, unidade_id) 
        DO UPDATE SET 
            quantidade_atual = estoque_unidade.quantidade_atual + NEW.quantidade,
            ultima_movimentacao = NEW.created_at,
            updated_at = CURRENT_TIMESTAMP;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_atualizar_estoque
    AFTER INSERT ON movimentacoes
    FOR EACH ROW EXECUTE FUNCTION fn_atualizar_estoque();

-- Função para criar alerta de estoque baixo
CREATE OR REPLACE FUNCTION fn_verificar_estoque_baixo()
RETURNS TRIGGER AS $$
DECLARE
    v_estoque_minimo INTEGER;
BEGIN
    SELECT estoque_minimo INTO v_estoque_minimo
    FROM produtos WHERE id = NEW.produto_id;
    
    IF NEW.quantidade_atual <= v_estoque_minimo THEN
        INSERT INTO alertas_estoque (produto_id, unidade_id, tipo, mensagem)
        VALUES (
            NEW.produto_id, 
            NEW.unidade_id, 
            CASE WHEN NEW.quantidade_atual = 0 THEN 'estoque_zerado' ELSE 'estoque_minimo' END,
            'Estoque atingiu nível mínimo'
        )
        ON CONFLICT DO NOTHING;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_verificar_estoque_baixo
    AFTER UPDATE OF quantidade_atual ON estoque_unidade
    FOR EACH ROW EXECUTE FUNCTION fn_verificar_estoque_baixo();

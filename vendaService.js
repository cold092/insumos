/**
 * Serviço de Vendas
 * Gerencia vendas de produtos de revenda (bebidas, acessórios, etc)
 */

class VendaService {
    constructor(db) {
        this.db = db;
    }

    /**
     * Registra uma venda simples (um produto)
     */
    async registrarVenda(dados) {
        const { produtoId, unidadeId, quantidade, precoVenda, formaPagamento, usuarioId, clienteNome, observacoes } = dados;

        // Valida estoque
        const estoqueResult = await this.db.query(
            `SELECT e.quantidade_atual, p.nome, p.preco_venda as preco_padrao
             FROM estoque_unidade e
             JOIN produtos p ON p.id = e.produto_id
             WHERE e.produto_id = $1 AND e.unidade_id = $2`,
            [produtoId, unidadeId]
        );

        if (!estoqueResult.rows[0]) {
            throw new Error('Produto não encontrado nesta unidade');
        }

        const { quantidade_atual, nome, preco_padrao } = estoqueResult.rows[0];

        if (quantidade_atual < quantidade) {
            throw new Error(`Estoque insuficiente de ${nome}. Disponível: ${quantidade_atual}`);
        }

        const precoFinal = precoVenda || preco_padrao;
        const valorTotal = precoFinal * quantidade;

        // Cria a venda
        const vendaResult = await this.db.query(
            `INSERT INTO vendas (
                unidade_id, usuario_id, subtotal, desconto, valor_total,
                forma_pagamento, cliente_nome, observacoes, status
            ) VALUES ($1, $2, $3, 0, $3, $4, $5, $6, 'finalizada')
            RETURNING *`,
            [unidadeId, usuarioId, valorTotal, formaPagamento || 'dinheiro', clienteNome, observacoes]
        );

        const venda = vendaResult.rows[0];

        // Cria o item da venda
        await this.db.query(
            `INSERT INTO vendas_itens (
                venda_id, produto_id, quantidade, preco_unitario, preco_total
            ) VALUES ($1, $2, $3, $4, $5)`,
            [venda.id, produtoId, quantidade, precoFinal, valorTotal]
        );

        // Cria movimentação de saída
        await this.db.query(
            `INSERT INTO movimentacoes (
                produto_id, unidade_origem_id, tipo, quantidade,
                preco_unitario, valor_total, motivo, usuario_id
            ) VALUES ($1, $2, 'saida', $3, $4, $5, 'venda', $6)`,
            [produtoId, unidadeId, quantidade, precoFinal, valorTotal, usuarioId]
        );

        return {
            venda,
            item: { produtoId, nome, quantidade, precoUnitario: precoFinal, valorTotal }
        };
    }

    /**
     * Registra venda com múltiplos itens (carrinho)
     */
    async registrarVendaCompleta(dados) {
        const { unidadeId, itens, desconto = 0, formaPagamento, usuarioId, clienteNome, observacoes } = dados;

        if (!itens || itens.length === 0) {
            throw new Error('Nenhum item na venda');
        }

        const client = await this.db.connect();

        try {
            await client.query('BEGIN');

            // Valida estoque de todos os itens
            const itensProcessados = [];
            let subtotal = 0;

            for (const item of itens) {
                const estoqueResult = await client.query(
                    `SELECT e.quantidade_atual, p.nome, p.preco_venda, p.preco_custo
                     FROM estoque_unidade e
                     JOIN produtos p ON p.id = e.produto_id
                     WHERE e.produto_id = $1 AND e.unidade_id = $2`,
                    [item.produtoId, unidadeId]
                );

                if (!estoqueResult.rows[0]) {
                    throw new Error(`Produto ID ${item.produtoId} não encontrado`);
                }

                const produto = estoqueResult.rows[0];

                if (produto.quantidade_atual < item.quantidade) {
                    throw new Error(`Estoque insuficiente de ${produto.nome}. Disponível: ${produto.quantidade_atual}`);
                }

                const precoUnitario = item.precoVenda || parseFloat(produto.preco_venda);
                const precoTotal = precoUnitario * item.quantidade;

                itensProcessados.push({
                    produtoId: item.produtoId,
                    nome: produto.nome,
                    quantidade: item.quantidade,
                    precoUnitario,
                    precoTotal,
                    precoCusto: parseFloat(produto.preco_custo)
                });

                subtotal += precoTotal;
            }

            const valorTotal = subtotal - desconto;

            // Cria a venda
            const vendaResult = await client.query(
                `INSERT INTO vendas (
                    unidade_id, usuario_id, subtotal, desconto, valor_total,
                    forma_pagamento, cliente_nome, observacoes, status
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'finalizada')
                RETURNING *`,
                [unidadeId, usuarioId, subtotal, desconto, valorTotal, formaPagamento || 'dinheiro', clienteNome, observacoes]
            );

            const venda = vendaResult.rows[0];

            // Cria itens e movimentações
            for (const item of itensProcessados) {
                await client.query(
                    `INSERT INTO vendas_itens (
                        venda_id, produto_id, quantidade, preco_unitario, preco_total
                    ) VALUES ($1, $2, $3, $4, $5)`,
                    [venda.id, item.produtoId, item.quantidade, item.precoUnitario, item.precoTotal]
                );

                await client.query(
                    `INSERT INTO movimentacoes (
                        produto_id, unidade_origem_id, tipo, quantidade,
                        preco_unitario, valor_total, motivo, usuario_id
                    ) VALUES ($1, $2, 'saida', $3, $4, $5, 'venda', $6)`,
                    [item.produtoId, unidadeId, item.quantidade, item.precoUnitario, item.precoTotal, usuarioId]
                );
            }

            await client.query('COMMIT');

            // Calcula lucro
            const custoTotal = itensProcessados.reduce((sum, i) => sum + (i.precoCusto * i.quantidade), 0);
            const lucro = valorTotal - custoTotal;

            return {
                venda: {
                    ...venda,
                    subtotal,
                    desconto,
                    valorTotal
                },
                itens: itensProcessados,
                resumo: {
                    totalItens: itensProcessados.length,
                    quantidadeTotal: itensProcessados.reduce((sum, i) => sum + i.quantidade, 0),
                    subtotal,
                    desconto,
                    valorTotal,
                    custoTotal,
                    lucro
                }
            };

        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    /**
     * Cancela uma venda (estorna estoque)
     */
    async cancelarVenda(vendaId, usuarioId, motivo) {
        const client = await this.db.connect();

        try {
            await client.query('BEGIN');

            // Busca venda
            const vendaResult = await client.query(
                `SELECT * FROM vendas WHERE id = $1`,
                [vendaId]
            );

            if (!vendaResult.rows[0]) {
                throw new Error('Venda não encontrada');
            }

            const venda = vendaResult.rows[0];

            if (venda.status === 'cancelada') {
                throw new Error('Venda já está cancelada');
            }

            // Busca itens
            const itensResult = await client.query(
                `SELECT vi.*, p.nome FROM vendas_itens vi
                 JOIN produtos p ON p.id = vi.produto_id
                 WHERE vi.venda_id = $1`,
                [vendaId]
            );

            // Estorna cada item
            for (const item of itensResult.rows) {
                // Cria movimentação de entrada (estorno)
                await client.query(
                    `INSERT INTO movimentacoes (
                        produto_id, unidade_destino_id, tipo, quantidade,
                        preco_unitario, valor_total, motivo, observacoes, usuario_id
                    ) VALUES ($1, $2, 'entrada', $3, $4, $5, 'estorno_venda', $6, $7)`,
                    [item.produto_id, venda.unidade_id, item.quantidade, item.preco_unitario, item.preco_total, `Estorno venda #${vendaId}: ${motivo}`, usuarioId]
                );
            }

            // Atualiza status da venda
            await client.query(
                `UPDATE vendas SET 
                    status = 'cancelada', 
                    observacoes = COALESCE(observacoes, '') || ' | CANCELADA: ' || $1,
                    updated_at = NOW()
                 WHERE id = $2`,
                [motivo, vendaId]
            );

            await client.query('COMMIT');

            return {
                sucesso: true,
                mensagem: 'Venda cancelada e estoque estornado',
                vendaId,
                itensEstornados: itensResult.rows.length
            };

        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    /**
     * Busca venda por ID
     */
    async buscarVenda(vendaId) {
        const vendaResult = await this.db.query(
            `SELECT v.*, u.nome as unidade_nome, us.nome as vendedor_nome
             FROM vendas v
             JOIN unidades u ON u.id = v.unidade_id
             JOIN usuarios us ON us.id = v.usuario_id
             WHERE v.id = $1`,
            [vendaId]
        );

        if (!vendaResult.rows[0]) {
            return null;
        }

        const itensResult = await this.db.query(
            `SELECT vi.*, p.nome as produto_nome, p.codigo_barras
             FROM vendas_itens vi
             JOIN produtos p ON p.id = vi.produto_id
             WHERE vi.venda_id = $1`,
            [vendaId]
        );

        return {
            ...vendaResult.rows[0],
            itens: itensResult.rows
        };
    }

    /**
     * Lista vendas com filtros
     */
    async listarVendas(filtros = {}) {
        const { unidadeId, usuarioId, dataInicio, dataFim, status, limite = 50 } = filtros;

        let query = `
            SELECT 
                v.id,
                v.created_at as data,
                v.subtotal,
                v.desconto,
                v.valor_total,
                v.forma_pagamento,
                v.status,
                v.cliente_nome,
                u.nome as unidade,
                us.nome as vendedor,
                (SELECT COUNT(*) FROM vendas_itens vi WHERE vi.venda_id = v.id) as qtd_itens
            FROM vendas v
            JOIN unidades u ON u.id = v.unidade_id
            JOIN usuarios us ON us.id = v.usuario_id
            WHERE 1=1
        `;

        const params = [];

        if (unidadeId) {
            params.push(unidadeId);
            query += ` AND v.unidade_id = $${params.length}`;
        }

        if (usuarioId) {
            params.push(usuarioId);
            query += ` AND v.usuario_id = $${params.length}`;
        }

        if (dataInicio) {
            params.push(dataInicio);
            query += ` AND v.created_at >= $${params.length}`;
        }

        if (dataFim) {
            params.push(dataFim);
            query += ` AND v.created_at <= $${params.length}`;
        }

        if (status) {
            params.push(status);
            query += ` AND v.status = $${params.length}`;
        }

        params.push(limite);
        query += ` ORDER BY v.created_at DESC LIMIT $${params.length}`;

        const result = await this.db.query(query, params);
        return result.rows;
    }

    /**
     * Vendas do dia
     */
    async vendasDoDia(unidadeId = null) {
        const hoje = new Date().toISOString().split('T')[0];

        let query = `
            SELECT 
                v.id,
                v.created_at as hora,
                v.valor_total,
                v.forma_pagamento,
                v.status,
                us.nome as vendedor,
                (SELECT string_agg(p.nome || ' x' || vi.quantidade, ', ')
                 FROM vendas_itens vi
                 JOIN produtos p ON p.id = vi.produto_id
                 WHERE vi.venda_id = v.id) as itens
            FROM vendas v
            JOIN usuarios us ON us.id = v.usuario_id
            WHERE DATE(v.created_at) = $1
        `;

        const params = [hoje];

        if (unidadeId) {
            params.push(unidadeId);
            query += ` AND v.unidade_id = $${params.length}`;
        }

        query += ` ORDER BY v.created_at DESC`;

        const result = await this.db.query(query, params);

        // Totais
        const totais = await this.db.query(`
            SELECT 
                COUNT(*) as total_vendas,
                COALESCE(SUM(valor_total), 0) as valor_total,
                COALESCE(SUM(CASE WHEN forma_pagamento = 'dinheiro' THEN valor_total ELSE 0 END), 0) as total_dinheiro,
                COALESCE(SUM(CASE WHEN forma_pagamento = 'pix' THEN valor_total ELSE 0 END), 0) as total_pix,
                COALESCE(SUM(CASE WHEN forma_pagamento = 'cartao_credito' THEN valor_total ELSE 0 END), 0) as total_credito,
                COALESCE(SUM(CASE WHEN forma_pagamento = 'cartao_debito' THEN valor_total ELSE 0 END), 0) as total_debito
            FROM vendas
            WHERE DATE(created_at) = $1 AND status = 'finalizada'
            ${unidadeId ? 'AND unidade_id = $2' : ''}
        `, unidadeId ? [hoje, unidadeId] : [hoje]);

        return {
            data: hoje,
            vendas: result.rows,
            resumo: totais.rows[0]
        };
    }

    /**
     * Produtos mais vendidos
     */
    async produtosMaisVendidos(filtros = {}) {
        const { unidadeId, dataInicio, dataFim, limite = 10 } = filtros;

        let query = `
            SELECT 
                p.id as produto_id,
                p.nome as produto,
                p.codigo_barras,
                c.nome as categoria,
                SUM(vi.quantidade) as quantidade_vendida,
                SUM(vi.preco_total) as valor_total,
                COUNT(DISTINCT v.id) as num_vendas,
                AVG(vi.preco_unitario) as preco_medio
            FROM vendas_itens vi
            JOIN vendas v ON v.id = vi.venda_id
            JOIN produtos p ON p.id = vi.produto_id
            JOIN categorias c ON c.id = p.categoria_id
            WHERE v.status = 'finalizada'
        `;

        const params = [];

        if (unidadeId) {
            params.push(unidadeId);
            query += ` AND v.unidade_id = $${params.length}`;
        }

        if (dataInicio) {
            params.push(dataInicio);
            query += ` AND v.created_at >= $${params.length}`;
        }

        if (dataFim) {
            params.push(dataFim);
            query += ` AND v.created_at <= $${params.length}`;
        }

        params.push(limite);
        query += ` GROUP BY p.id, p.nome, p.codigo_barras, c.nome
                   ORDER BY quantidade_vendida DESC
                   LIMIT $${params.length}`;

        const result = await this.db.query(query, params);
        return result.rows;
    }

    /**
     * Resumo de vendas por período
     */
    async resumoVendas(filtros = {}) {
        const { unidadeId, dataInicio, dataFim } = filtros;

        let whereClause = "WHERE v.status = 'finalizada'";
        const params = [];

        if (unidadeId) {
            params.push(unidadeId);
            whereClause += ` AND v.unidade_id = $${params.length}`;
        }

        if (dataInicio) {
            params.push(dataInicio);
            whereClause += ` AND v.created_at >= $${params.length}`;
        }

        if (dataFim) {
            params.push(dataFim);
            whereClause += ` AND v.created_at <= $${params.length}`;
        }

        // Totais gerais
        const totaisResult = await this.db.query(`
            SELECT 
                COUNT(*) as total_vendas,
                COALESCE(SUM(v.valor_total), 0) as faturamento,
                COALESCE(SUM(v.desconto), 0) as total_descontos,
                COALESCE(AVG(v.valor_total), 0) as ticket_medio
            FROM vendas v
            ${whereClause}
        `, params);

        // Por forma de pagamento
        const porPagamentoResult = await this.db.query(`
            SELECT 
                forma_pagamento,
                COUNT(*) as quantidade,
                SUM(valor_total) as valor
            FROM vendas v
            ${whereClause}
            GROUP BY forma_pagamento
            ORDER BY valor DESC
        `, params);

        // Por dia (últimos 30 dias)
        const porDiaResult = await this.db.query(`
            SELECT 
                DATE(v.created_at) as data,
                COUNT(*) as vendas,
                SUM(v.valor_total) as valor
            FROM vendas v
            ${whereClause}
            GROUP BY DATE(v.created_at)
            ORDER BY data DESC
            LIMIT 30
        `, params);

        // Custo e lucro
        const lucroResult = await this.db.query(`
            SELECT 
                COALESCE(SUM(vi.preco_total), 0) as receita,
                COALESCE(SUM(vi.quantidade * p.preco_custo), 0) as custo
            FROM vendas_itens vi
            JOIN vendas v ON v.id = vi.venda_id
            JOIN produtos p ON p.id = vi.produto_id
            ${whereClause}
        `, params);

        const receita = parseFloat(lucroResult.rows[0].receita);
        const custo = parseFloat(lucroResult.rows[0].custo);
        const lucro = receita - custo;
        const margemLucro = receita > 0 ? (lucro / receita) * 100 : 0;

        return {
            periodo: { dataInicio, dataFim },
            totais: {
                ...totaisResult.rows[0],
                faturamento: parseFloat(totaisResult.rows[0].faturamento),
                ticketMedio: parseFloat(totaisResult.rows[0].ticket_medio)
            },
            porFormaPagamento: porPagamentoResult.rows,
            porDia: porDiaResult.rows,
            lucratividade: {
                receita,
                custo,
                lucro,
                margemLucro: margemLucro.toFixed(2)
            }
        };
    }

    /**
     * Lista produtos disponíveis para venda em uma unidade
     */
    async produtosParaVenda(unidadeId) {
        const result = await this.db.query(`
            SELECT 
                p.id,
                p.nome,
                p.codigo_barras,
                c.nome as categoria,
                p.preco_venda,
                COALESCE(e.quantidade_atual, 0) as estoque
            FROM produtos p
            JOIN categorias c ON c.id = p.categoria_id
            LEFT JOIN estoque_unidade e ON e.produto_id = p.id AND e.unidade_id = $1
            WHERE p.ativo = true 
                AND c.tipo IN ('revenda', 'ambos')
                AND COALESCE(e.quantidade_atual, 0) > 0
            ORDER BY c.nome, p.nome
        `, [unidadeId]);

        return result.rows;
    }
}

module.exports = VendaService;

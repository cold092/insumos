/**
 * Rotas de Vendas
 */

const express = require('express');
const router = express.Router();

module.exports = (db, vendaService) => {

    /**
     * POST /api/vendas
     * Registra uma venda simples (um produto)
     */
    router.post('/', async (req, res) => {
        try {
            const { produtoId, unidadeId, quantidade, precoVenda, formaPagamento, clienteNome, observacoes } = req.body;
            const usuarioId = req.usuario?.id || 1;

            if (!produtoId || !unidadeId || !quantidade) {
                return res.status(400).json({
                    erro: 'Campos obrigatórios: produtoId, unidadeId, quantidade'
                });
            }

            const resultado = await vendaService.registrarVenda({
                produtoId,
                unidadeId,
                quantidade,
                precoVenda,
                formaPagamento,
                usuarioId,
                clienteNome,
                observacoes
            });

            res.json({ sucesso: true, ...resultado });

        } catch (error) {
            res.status(400).json({ erro: error.message });
        }
    });

    /**
     * POST /api/vendas/completa
     * Registra venda com múltiplos itens
     * Body: { unidadeId, itens: [{ produtoId, quantidade, precoVenda? }], desconto?, formaPagamento }
     */
    router.post('/completa', async (req, res) => {
        try {
            const { unidadeId, itens, desconto, formaPagamento, clienteNome, observacoes } = req.body;
            const usuarioId = req.usuario?.id || 1;

            if (!unidadeId || !itens || itens.length === 0) {
                return res.status(400).json({
                    erro: 'Campos obrigatórios: unidadeId, itens[]'
                });
            }

            const resultado = await vendaService.registrarVendaCompleta({
                unidadeId,
                itens,
                desconto,
                formaPagamento,
                usuarioId,
                clienteNome,
                observacoes
            });

            res.json({ sucesso: true, ...resultado });

        } catch (error) {
            res.status(400).json({ erro: error.message });
        }
    });

    /**
     * POST /api/vendas/:id/cancelar
     * Cancela uma venda e estorna o estoque
     */
    router.post('/:id/cancelar', async (req, res) => {
        try {
            const { motivo } = req.body;
            const usuarioId = req.usuario?.id || 1;

            if (!motivo) {
                return res.status(400).json({ erro: 'Informe o motivo do cancelamento' });
            }

            const resultado = await vendaService.cancelarVenda(
                parseInt(req.params.id),
                usuarioId,
                motivo
            );

            res.json(resultado);

        } catch (error) {
            res.status(400).json({ erro: error.message });
        }
    });

    /**
     * GET /api/vendas/:id
     * Busca venda por ID
     */
    router.get('/:id', async (req, res) => {
        try {
            const venda = await vendaService.buscarVenda(parseInt(req.params.id));

            if (!venda) {
                return res.status(404).json({ erro: 'Venda não encontrada' });
            }

            res.json(venda);

        } catch (error) {
            res.status(500).json({ erro: error.message });
        }
    });

    /**
     * GET /api/vendas
     * Lista vendas com filtros
     */
    router.get('/', async (req, res) => {
        try {
            const { unidadeId, usuarioId, dataInicio, dataFim, status, limite } = req.query;

            const vendas = await vendaService.listarVendas({
                unidadeId: unidadeId ? parseInt(unidadeId) : null,
                usuarioId: usuarioId ? parseInt(usuarioId) : null,
                dataInicio,
                dataFim,
                status,
                limite: limite ? parseInt(limite) : 50
            });

            res.json(vendas);

        } catch (error) {
            res.status(500).json({ erro: error.message });
        }
    });

    /**
     * GET /api/vendas/hoje
     * Vendas do dia
     */
    router.get('/relatorio/hoje', async (req, res) => {
        try {
            const { unidadeId } = req.query;

            const resultado = await vendaService.vendasDoDia(
                unidadeId ? parseInt(unidadeId) : null
            );

            res.json(resultado);

        } catch (error) {
            res.status(500).json({ erro: error.message });
        }
    });

    /**
     * GET /api/vendas/produtos-disponiveis/:unidadeId
     * Lista produtos disponíveis para venda
     */
    router.get('/produtos-disponiveis/:unidadeId', async (req, res) => {
        try {
            const produtos = await vendaService.produtosParaVenda(
                parseInt(req.params.unidadeId)
            );

            res.json(produtos);

        } catch (error) {
            res.status(500).json({ erro: error.message });
        }
    });

    /**
     * GET /api/vendas/relatorio/mais-vendidos
     * Produtos mais vendidos
     */
    router.get('/relatorio/mais-vendidos', async (req, res) => {
        try {
            const { unidadeId, dataInicio, dataFim, limite } = req.query;

            const produtos = await vendaService.produtosMaisVendidos({
                unidadeId: unidadeId ? parseInt(unidadeId) : null,
                dataInicio,
                dataFim,
                limite: limite ? parseInt(limite) : 10
            });

            res.json(produtos);

        } catch (error) {
            res.status(500).json({ erro: error.message });
        }
    });

    /**
     * GET /api/vendas/relatorio/resumo
     * Resumo de vendas por período
     */
    router.get('/relatorio/resumo', async (req, res) => {
        try {
            const { unidadeId, dataInicio, dataFim } = req.query;

            const resumo = await vendaService.resumoVendas({
                unidadeId: unidadeId ? parseInt(unidadeId) : null,
                dataInicio,
                dataFim
            });

            res.json(resumo);

        } catch (error) {
            res.status(500).json({ erro: error.message });
        }
    });

    /**
     * GET /api/vendas/formas-pagamento
     * Lista formas de pagamento disponíveis
     */
    router.get('/config/formas-pagamento', async (req, res) => {
        res.json([
            { id: 'dinheiro', nome: 'Dinheiro' },
            { id: 'pix', nome: 'PIX' },
            { id: 'cartao_credito', nome: 'Cartão de Crédito' },
            { id: 'cartao_debito', nome: 'Cartão de Débito' },
            { id: 'fiado', nome: 'Fiado' }
        ]);
    });

    return router;
};

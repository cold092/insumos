/**
 * Rotas de Exportação de Relatórios
 */

const express = require('express');
const router = express.Router();
const path = require('path');

module.exports = (db, exportacaoService) => {

    /**
     * GET /api/exportar/estoque/excel
     * Exporta estoque atual para Excel
     */
    router.get('/estoque/excel', async (req, res) => {
        try {
            const { unidadeId, categoriaId, apenasComEstoque, apenasEstoqueBaixo } = req.query;

            const result = await exportacaoService.exportarEstoqueExcel({
                unidadeId: unidadeId ? parseInt(unidadeId) : null,
                categoriaId: categoriaId ? parseInt(categoriaId) : null,
                apenasComEstoque: apenasComEstoque === 'true',
                apenasEstoqueBaixo: apenasEstoqueBaixo === 'true'
            });

            res.download(result.filepath, result.filename, (err) => {
                if (err) {
                    res.status(500).json({ erro: 'Erro ao baixar arquivo' });
                }
            });

        } catch (error) {
            res.status(500).json({ erro: error.message });
        }
    });

    /**
     * GET /api/exportar/estoque/pdf
     * Exporta estoque atual para PDF
     */
    router.get('/estoque/pdf', async (req, res) => {
        try {
            const { unidadeId, categoriaId, apenasComEstoque, apenasEstoqueBaixo } = req.query;

            const result = await exportacaoService.exportarEstoquePDF({
                unidadeId: unidadeId ? parseInt(unidadeId) : null,
                categoriaId: categoriaId ? parseInt(categoriaId) : null,
                apenasComEstoque: apenasComEstoque === 'true',
                apenasEstoqueBaixo: apenasEstoqueBaixo === 'true'
            });

            res.download(result.filepath, result.filename);

        } catch (error) {
            res.status(500).json({ erro: error.message });
        }
    });

    /**
     * GET /api/exportar/movimentacoes/excel
     * Exporta movimentações para Excel
     */
    router.get('/movimentacoes/excel', async (req, res) => {
        try {
            const { unidadeId, tipo, dataInicio, dataFim, produtoId } = req.query;

            const result = await exportacaoService.exportarMovimentacoesExcel({
                unidadeId: unidadeId ? parseInt(unidadeId) : null,
                tipo,
                dataInicio,
                dataFim,
                produtoId: produtoId ? parseInt(produtoId) : null
            });

            res.download(result.filepath, result.filename);

        } catch (error) {
            res.status(500).json({ erro: error.message });
        }
    });

    /**
     * GET /api/exportar/insumos/excel
     * Exporta consumo de insumos para Excel
     */
    router.get('/insumos/excel', async (req, res) => {
        try {
            const { unidadeId, categoriaId, dataInicio, dataFim } = req.query;

            const result = await exportacaoService.exportarConsumoInsumosExcel({
                unidadeId: unidadeId ? parseInt(unidadeId) : null,
                categoriaId: categoriaId ? parseInt(categoriaId) : null,
                dataInicio,
                dataFim
            });

            res.download(result.filepath, result.filename);

        } catch (error) {
            res.status(500).json({ erro: error.message });
        }
    });

    /**
     * GET /api/exportar/insumos/pdf
     * Exporta consumo de insumos para PDF
     */
    router.get('/insumos/pdf', async (req, res) => {
        try {
            const { unidadeId, categoriaId, dataInicio, dataFim } = req.query;

            const result = await exportacaoService.exportarConsumoInsumosPDF({
                unidadeId: unidadeId ? parseInt(unidadeId) : null,
                categoriaId: categoriaId ? parseInt(categoriaId) : null,
                dataInicio,
                dataFim
            });

            res.download(result.filepath, result.filename);

        } catch (error) {
            res.status(500).json({ erro: error.message });
        }
    });

    /**
     * GET /api/exportar/vendas/excel
     * Exporta vendas para Excel
     */
    router.get('/vendas/excel', async (req, res) => {
        try {
            const { unidadeId, dataInicio, dataFim } = req.query;

            const result = await exportacaoService.exportarVendasExcel({
                unidadeId: unidadeId ? parseInt(unidadeId) : null,
                dataInicio,
                dataFim
            });

            res.download(result.filepath, result.filename);

        } catch (error) {
            res.status(500).json({ erro: error.message });
        }
    });

    /**
     * GET /api/exportar/vendas/pdf
     * Exporta vendas para PDF
     */
    router.get('/vendas/pdf', async (req, res) => {
        try {
            const { unidadeId, dataInicio, dataFim } = req.query;

            const result = await exportacaoService.exportarVendasPDF({
                unidadeId: unidadeId ? parseInt(unidadeId) : null,
                dataInicio,
                dataFim
            });

            res.download(result.filepath, result.filename);

        } catch (error) {
            res.status(500).json({ erro: error.message });
        }
    });

    /**
     * GET /api/exportar/financeiro/pdf
     * Exporta resumo financeiro para PDF
     */
    router.get('/financeiro/pdf', async (req, res) => {
        try {
            const { unidadeId, dataInicio, dataFim } = req.query;

            const result = await exportacaoService.exportarFinanceiroPDF({
                unidadeId: unidadeId ? parseInt(unidadeId) : null,
                dataInicio,
                dataFim
            });

            res.download(result.filepath, result.filename);

        } catch (error) {
            res.status(500).json({ erro: error.message });
        }
    });

    /**
     * GET /api/exportar/formatos
     * Lista formatos de exportação disponíveis
     */
    router.get('/formatos', (req, res) => {
        res.json({
            relatorios: [
                {
                    id: 'estoque',
                    nome: 'Posição de Estoque',
                    formatos: ['excel', 'pdf'],
                    filtros: ['unidadeId', 'categoriaId', 'apenasComEstoque', 'apenasEstoqueBaixo']
                },
                {
                    id: 'movimentacoes',
                    nome: 'Movimentações',
                    formatos: ['excel'],
                    filtros: ['unidadeId', 'tipo', 'dataInicio', 'dataFim', 'produtoId']
                },
                {
                    id: 'insumos',
                    nome: 'Consumo de Insumos',
                    formatos: ['excel', 'pdf'],
                    filtros: ['unidadeId', 'categoriaId', 'dataInicio', 'dataFim']
                },
                {
                    id: 'vendas',
                    nome: 'Vendas',
                    formatos: ['excel', 'pdf'],
                    filtros: ['unidadeId', 'dataInicio', 'dataFim']
                },
                {
                    id: 'financeiro',
                    nome: 'Resumo Financeiro',
                    formatos: ['pdf'],
                    filtros: ['unidadeId', 'dataInicio', 'dataFim']
                }
            ]
        });
    });

    return router;
};

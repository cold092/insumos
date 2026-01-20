/**
 * Rotas Administrativas (adminRoutes.js)
 * Adicione este arquivo na sua pasta backend
 */
const express = require('express');
const router = express.Router();

module.exports = (db, adminService) => {

    /**
     * POST /api/admin/reset-db
     * Rota Perigosa: Apaga tudo!
     */
    router.post('/reset-db', async (req, res) => {
        try {
            console.log("Recebido comando de limpeza total...");
            
            // Chama aquele serviço que cria o TRUNCATE
            const resultado = await adminService.resetarBancoDeDados();
            
            console.log("Limpeza concluída!");
            res.json(resultado);

        } catch (error) {
            console.error("Erro ao limpar:", error);
            res.status(500).json({ erro: error.message });
        }
    });

    /**
     * POST /api/admin/filiais
     * Cria ou Edita Filial
     */
    router.post('/filiais', async (req, res) => {
        try {
            const filial = await adminService.salvarUnidade(req.body);
            res.json(filial);
        } catch (error) {
            res.status(500).json({ erro: error.message });
        }
    });

    return router;
};
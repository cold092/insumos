/**
 * Serviço de Exportação de Relatórios
 * Gera relatórios em PDF e Excel
 */

const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

class ExportacaoService {
    constructor(db, relatorioService) {
        this.db = db;
        this.relatorioService = relatorioService;
        this.exportDir = process.env.EXPORT_DIR || './exports';
    }

    /**
     * Garante que o diretório de exportação existe
     */
    async ensureExportDir() {
        if (!fs.existsSync(this.exportDir)) {
            fs.mkdirSync(this.exportDir, { recursive: true });
        }
    }

    // ==========================================
    // EXPORTAÇÃO EXCEL
    // ==========================================

    /**
     * Exporta estoque atual para Excel
     */
    async exportarEstoqueExcel(filtros = {}) {
        await this.ensureExportDir();

        const dados = await this.relatorioService.relatorioEstoqueAtual(filtros);
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet('Estoque Atual');

        // Cabeçalho com estilo
        sheet.columns = [
            { header: 'Produto', key: 'produto', width: 35 },
            { header: 'Código de Barras', key: 'codigo_barras', width: 18 },
            { header: 'Categoria', key: 'categoria', width: 20 },
            { header: 'Unidade', key: 'unidade', width: 20 },
            { header: 'Quantidade', key: 'quantidade', width: 12 },
            { header: 'Est. Mínimo', key: 'estoque_minimo', width: 12 },
            { header: 'Preço Custo', key: 'preco_custo', width: 12 },
            { header: 'Preço Venda', key: 'preco_venda', width: 12 },
            { header: 'Valor Estoque', key: 'valor_estoque', width: 14 },
            { header: 'Status', key: 'status', width: 12 }
        ];

        // Estiliza cabeçalho
        sheet.getRow(1).font = { bold: true };
        sheet.getRow(1).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF4472C4' }
        };
        sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };

        // Adiciona dados
        dados.dados.forEach(row => {
            const addedRow = sheet.addRow({
                produto: row.produto,
                codigo_barras: row.codigo_barras,
                categoria: row.categoria,
                unidade: row.unidade,
                quantidade: parseFloat(row.quantidade),
                estoque_minimo: row.estoque_minimo,
                preco_custo: parseFloat(row.preco_custo),
                preco_venda: parseFloat(row.preco_venda),
                valor_estoque: parseFloat(row.valor_estoque),
                status: row.status
            });

            // Destaca linhas com estoque baixo
            if (row.status === 'BAIXO' || row.status === 'ZERADO') {
                addedRow.fill = {
                    type: 'pattern',
                    pattern: 'solid',
                    fgColor: { argb: row.status === 'ZERADO' ? 'FFFF6B6B' : 'FFFFD93D' }
                };
            }
        });

        // Formata colunas de valor como moeda
        sheet.getColumn('preco_custo').numFmt = 'R$ #,##0.00';
        sheet.getColumn('preco_venda').numFmt = 'R$ #,##0.00';
        sheet.getColumn('valor_estoque').numFmt = 'R$ #,##0.00';

        // Adiciona resumo no final
        sheet.addRow([]);
        sheet.addRow(['RESUMO']);
        sheet.addRow(['Total de Itens:', dados.resumo.totalItens]);
        sheet.addRow(['Valor Total em Estoque:', dados.resumo.valorTotalEstoque]);
        sheet.addRow(['Itens com Estoque Zerado:', dados.resumo.itensZerados]);
        sheet.addRow(['Itens com Estoque Baixo:', dados.resumo.itensBaixos]);

        const filename = `estoque_${new Date().toISOString().split('T')[0]}.xlsx`;
        const filepath = path.join(this.exportDir, filename);
        await workbook.xlsx.writeFile(filepath);

        return { filepath, filename };
    }

    /**
     * Exporta movimentações para Excel
     */
    async exportarMovimentacoesExcel(filtros = {}) {
        await this.ensureExportDir();

        const dados = await this.relatorioService.relatorioMovimentacoes(filtros);
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet('Movimentações');

        sheet.columns = [
            { header: 'Data/Hora', key: 'data', width: 18 },
            { header: 'Tipo', key: 'tipo', width: 14 },
            { header: 'Produto', key: 'produto', width: 30 },
            { header: 'Categoria', key: 'categoria', width: 18 },
            { header: 'Origem', key: 'unidade_origem', width: 18 },
            { header: 'Destino', key: 'unidade_destino', width: 18 },
            { header: 'Quantidade', key: 'quantidade', width: 12 },
            { header: 'Valor Unit.', key: 'preco_unitario', width: 12 },
            { header: 'Valor Total', key: 'valor_total', width: 12 },
            { header: 'Motivo', key: 'motivo', width: 18 },
            { header: 'Usuário', key: 'usuario', width: 15 }
        ];

        // Estiliza cabeçalho
        sheet.getRow(1).font = { bold: true };
        sheet.getRow(1).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF4472C4' }
        };
        sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };

        dados.dados.forEach(row => {
            sheet.addRow({
                data: new Date(row.data).toLocaleString('pt-BR'),
                tipo: row.tipo.toUpperCase(),
                produto: row.produto,
                categoria: row.categoria,
                unidade_origem: row.unidade_origem || '-',
                unidade_destino: row.unidade_destino || '-',
                quantidade: parseFloat(row.quantidade),
                preco_unitario: parseFloat(row.preco_unitario || 0),
                valor_total: parseFloat(row.valor_total || 0),
                motivo: row.motivo,
                usuario: row.usuario
            });
        });

        sheet.getColumn('preco_unitario').numFmt = 'R$ #,##0.00';
        sheet.getColumn('valor_total').numFmt = 'R$ #,##0.00';

        const filename = `movimentacoes_${new Date().toISOString().split('T')[0]}.xlsx`;
        const filepath = path.join(this.exportDir, filename);
        await workbook.xlsx.writeFile(filepath);

        return { filepath, filename };
    }

    /**
     * Exporta consumo de insumos para Excel
     */
    async exportarConsumoInsumosExcel(filtros = {}) {
        await this.ensureExportDir();

        const dados = await this.relatorioService.relatorioConsumoInsumos(filtros);
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet('Consumo de Insumos');

        sheet.columns = [
            { header: 'Produto', key: 'produto_nome', width: 35 },
            { header: 'Categoria', key: 'categoria', width: 22 },
            { header: 'Unidade', key: 'unidade', width: 20 },
            { header: 'Qtd. Consumida', key: 'quantidade_consumida', width: 15 },
            { header: 'Preço Custo', key: 'preco_custo', width: 12 },
            { header: 'Custo Total', key: 'custo_total', width: 14 },
            { header: 'Nº Registros', key: 'num_registros', width: 12 },
            { header: 'Primeiro Consumo', key: 'primeiro_consumo', width: 18 },
            { header: 'Último Consumo', key: 'ultimo_consumo', width: 18 }
        ];

        sheet.getRow(1).font = { bold: true };
        sheet.getRow(1).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF70AD47' }
        };
        sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };

        dados.dados.forEach(row => {
            sheet.addRow({
                produto_nome: row.produto_nome,
                categoria: row.categoria,
                unidade: row.unidade,
                quantidade_consumida: parseFloat(row.quantidade_consumida),
                preco_custo: parseFloat(row.preco_custo),
                custo_total: parseFloat(row.custo_total),
                num_registros: row.num_registros,
                primeiro_consumo: row.primeiro_consumo ? new Date(row.primeiro_consumo).toLocaleDateString('pt-BR') : '-',
                ultimo_consumo: row.ultimo_consumo ? new Date(row.ultimo_consumo).toLocaleDateString('pt-BR') : '-'
            });
        });

        sheet.getColumn('preco_custo').numFmt = 'R$ #,##0.00';
        sheet.getColumn('custo_total').numFmt = 'R$ #,##0.00';

        // Resumo
        sheet.addRow([]);
        sheet.addRow(['RESUMO POR CATEGORIA']);
        Object.entries(dados.resumo.porCategoria).forEach(([cat, val]) => {
            sheet.addRow([cat, '', '', val.quantidade, '', val.custo]);
        });
        sheet.addRow([]);
        sheet.addRow(['CUSTO TOTAL:', '', '', '', '', dados.resumo.custoTotal]);

        const filename = `consumo_insumos_${new Date().toISOString().split('T')[0]}.xlsx`;
        const filepath = path.join(this.exportDir, filename);
        await workbook.xlsx.writeFile(filepath);

        return { filepath, filename };
    }

    /**
     * Exporta vendas para Excel
     */
    async exportarVendasExcel(filtros = {}) {
        await this.ensureExportDir();

        // Busca dados de vendas
        const vendasResult = await this.db.query(`
            SELECT 
                v.id,
                v.created_at as data,
                u.nome as unidade,
                us.nome as vendedor,
                v.subtotal,
                v.desconto,
                v.valor_total,
                v.forma_pagamento,
                v.status,
                v.cliente_nome
            FROM vendas v
            JOIN unidades u ON u.id = v.unidade_id
            JOIN usuarios us ON us.id = v.usuario_id
            WHERE 1=1
            ${filtros.unidadeId ? `AND v.unidade_id = ${filtros.unidadeId}` : ''}
            ${filtros.dataInicio ? `AND v.created_at >= '${filtros.dataInicio}'` : ''}
            ${filtros.dataFim ? `AND v.created_at <= '${filtros.dataFim}'` : ''}
            ORDER BY v.created_at DESC
        `);

        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet('Vendas');

        sheet.columns = [
            { header: 'ID', key: 'id', width: 8 },
            { header: 'Data/Hora', key: 'data', width: 18 },
            { header: 'Unidade', key: 'unidade', width: 20 },
            { header: 'Vendedor', key: 'vendedor', width: 18 },
            { header: 'Cliente', key: 'cliente_nome', width: 20 },
            { header: 'Subtotal', key: 'subtotal', width: 12 },
            { header: 'Desconto', key: 'desconto', width: 12 },
            { header: 'Valor Total', key: 'valor_total', width: 12 },
            { header: 'Pagamento', key: 'forma_pagamento', width: 15 },
            { header: 'Status', key: 'status', width: 12 }
        ];

        sheet.getRow(1).font = { bold: true };
        sheet.getRow(1).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF7030A0' }
        };
        sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };

        let totalGeral = 0;
        vendasResult.rows.forEach(row => {
            sheet.addRow({
                id: row.id,
                data: new Date(row.data).toLocaleString('pt-BR'),
                unidade: row.unidade,
                vendedor: row.vendedor,
                cliente_nome: row.cliente_nome || '-',
                subtotal: parseFloat(row.subtotal),
                desconto: parseFloat(row.desconto),
                valor_total: parseFloat(row.valor_total),
                forma_pagamento: row.forma_pagamento,
                status: row.status
            });
            if (row.status === 'finalizada') {
                totalGeral += parseFloat(row.valor_total);
            }
        });

        sheet.getColumn('subtotal').numFmt = 'R$ #,##0.00';
        sheet.getColumn('desconto').numFmt = 'R$ #,##0.00';
        sheet.getColumn('valor_total').numFmt = 'R$ #,##0.00';

        sheet.addRow([]);
        sheet.addRow(['', '', '', '', 'TOTAL GERAL:', '', '', totalGeral]);

        const filename = `vendas_${new Date().toISOString().split('T')[0]}.xlsx`;
        const filepath = path.join(this.exportDir, filename);
        await workbook.xlsx.writeFile(filepath);

        return { filepath, filename };
    }

    // ==========================================
    // EXPORTAÇÃO PDF
    // ==========================================

    /**
     * Exporta estoque atual para PDF
     */
    async exportarEstoquePDF(filtros = {}) {
        await this.ensureExportDir();

        const dados = await this.relatorioService.relatorioEstoqueAtual(filtros);
        const filename = `estoque_${new Date().toISOString().split('T')[0]}.pdf`;
        const filepath = path.join(this.exportDir, filename);

        return new Promise((resolve, reject) => {
            const doc = new PDFDocument({ margin: 40, size: 'A4', layout: 'landscape' });
            const stream = fs.createWriteStream(filepath);
            doc.pipe(stream);

            // Cabeçalho
            doc.fontSize(18).font('Helvetica-Bold').text('Relatório de Estoque', { align: 'center' });
            doc.fontSize(10).font('Helvetica').text(`Gerado em: ${new Date().toLocaleString('pt-BR')}`, { align: 'center' });
            doc.moveDown();

            // Resumo
            doc.fontSize(12).font('Helvetica-Bold').text('Resumo:');
            doc.fontSize(10).font('Helvetica');
            doc.text(`Total de Itens: ${dados.resumo.totalItens}`);
            doc.text(`Valor Total em Estoque: R$ ${dados.resumo.valorTotalEstoque.toFixed(2)}`);
            doc.text(`Itens com Estoque Zerado: ${dados.resumo.itensZerados}`);
            doc.text(`Itens com Estoque Baixo: ${dados.resumo.itensBaixos}`);
            doc.moveDown();

            // Tabela
            const tableTop = doc.y;
            const colWidths = [180, 100, 60, 60, 70, 70, 60];
            const headers = ['Produto', 'Unidade', 'Qtd', 'Mín', 'Custo', 'Valor Est.', 'Status'];

            // Header da tabela
            doc.font('Helvetica-Bold').fontSize(9);
            let xPos = 40;
            headers.forEach((header, i) => {
                doc.text(header, xPos, tableTop, { width: colWidths[i], align: 'left' });
                xPos += colWidths[i];
            });

            doc.moveTo(40, tableTop + 15).lineTo(760, tableTop + 15).stroke();

            // Dados
            doc.font('Helvetica').fontSize(8);
            let yPos = tableTop + 20;

            dados.dados.slice(0, 40).forEach(row => { // Limita a 40 linhas por página
                if (yPos > 520) {
                    doc.addPage();
                    yPos = 40;
                }

                xPos = 40;
                const rowData = [
                    row.produto.substring(0, 30),
                    row.unidade,
                    row.quantidade.toString(),
                    row.estoque_minimo?.toString() || '-',
                    `R$ ${parseFloat(row.preco_custo).toFixed(2)}`,
                    `R$ ${parseFloat(row.valor_estoque).toFixed(2)}`,
                    row.status
                ];

                rowData.forEach((cell, i) => {
                    doc.text(cell, xPos, yPos, { width: colWidths[i], align: 'left' });
                    xPos += colWidths[i];
                });

                yPos += 15;
            });

            if (dados.dados.length > 40) {
                doc.moveDown();
                doc.text(`... e mais ${dados.dados.length - 40} itens.`);
            }

            doc.end();

            stream.on('finish', () => resolve({ filepath, filename }));
            stream.on('error', reject);
        });
    }

    /**
     * Exporta resumo financeiro para PDF
     */
    async exportarFinanceiroPDF(filtros = {}) {
        await this.ensureExportDir();

        const dados = await this.relatorioService.relatorioFinanceiro(filtros);
        const filename = `financeiro_${new Date().toISOString().split('T')[0]}.pdf`;
        const filepath = path.join(this.exportDir, filename);

        return new Promise((resolve, reject) => {
            const doc = new PDFDocument({ margin: 50, size: 'A4' });
            const stream = fs.createWriteStream(filepath);
            doc.pipe(stream);

            // Cabeçalho
            doc.fontSize(20).font('Helvetica-Bold').text('Relatório Financeiro', { align: 'center' });
            doc.fontSize(10).font('Helvetica').text(`Gerado em: ${new Date().toLocaleString('pt-BR')}`, { align: 'center' });
            
            if (filtros.dataInicio || filtros.dataFim) {
                doc.text(`Período: ${filtros.dataInicio || 'início'} a ${filtros.dataFim || 'hoje'}`, { align: 'center' });
            }
            doc.moveDown(2);

            // Cards de resumo
            const cardY = doc.y;
            const cardWidth = 240;
            const cardHeight = 80;

            // Card Entradas
            this.drawCard(doc, 50, cardY, cardWidth, cardHeight, 'ENTRADAS (Compras)', 
                `R$ ${dados.dados.entradas.valor.toFixed(2)}`, '#4CAF50');

            // Card Vendas
            this.drawCard(doc, 310, cardY, cardWidth, cardHeight, 'VENDAS', 
                `R$ ${dados.dados.vendas.valor.toFixed(2)}`, '#2196F3');

            doc.y = cardY + cardHeight + 20;

            // Card Consumo Interno
            this.drawCard(doc, 50, doc.y, cardWidth, cardHeight, 'CONSUMO INTERNO', 
                `R$ ${dados.dados.consumoInterno.valor.toFixed(2)}`, '#FF9800');

            // Card Perdas
            this.drawCard(doc, 310, doc.y, cardWidth, cardHeight, 'PERDAS', 
                `R$ ${dados.dados.perdas.valor.toFixed(2)}`, '#F44336');

            doc.y += cardHeight + 30;

            // Valor em estoque
            doc.fontSize(14).font('Helvetica-Bold').text('Valor em Estoque Atual:', 50);
            doc.fontSize(20).text(`R$ ${dados.dados.valorEstoqueAtual.toFixed(2)}`, 50);

            doc.moveDown(2);

            // Tabela de movimentações
            doc.fontSize(12).font('Helvetica-Bold').text('Resumo de Movimentações:', 50);
            doc.moveDown();
            doc.fontSize(10).font('Helvetica');
            doc.text(`Entradas: ${dados.dados.entradas.registros} registros`);
            doc.text(`Vendas: ${dados.dados.vendas.registros} registros`);
            doc.text(`Consumo Interno: ${dados.dados.consumoInterno.registros} registros`);
            doc.text(`Perdas: ${dados.dados.perdas.registros} registros`);

            doc.end();

            stream.on('finish', () => resolve({ filepath, filename }));
            stream.on('error', reject);
        });
    }

    /**
     * Exporta relatório de vendas para PDF
     */
    async exportarVendasPDF(filtros = {}) {
        await this.ensureExportDir();

        // Busca resumo de vendas
        const resumoResult = await this.db.query(`
            SELECT 
                COUNT(*) as total_vendas,
                COALESCE(SUM(valor_total), 0) as faturamento,
                COALESCE(AVG(valor_total), 0) as ticket_medio,
                COALESCE(SUM(desconto), 0) as total_descontos
            FROM vendas 
            WHERE status = 'finalizada'
            ${filtros.unidadeId ? `AND unidade_id = ${filtros.unidadeId}` : ''}
            ${filtros.dataInicio ? `AND created_at >= '${filtros.dataInicio}'` : ''}
            ${filtros.dataFim ? `AND created_at <= '${filtros.dataFim}'` : ''}
        `);

        const porPagamentoResult = await this.db.query(`
            SELECT 
                forma_pagamento,
                COUNT(*) as quantidade,
                SUM(valor_total) as valor
            FROM vendas 
            WHERE status = 'finalizada'
            ${filtros.unidadeId ? `AND unidade_id = ${filtros.unidadeId}` : ''}
            ${filtros.dataInicio ? `AND created_at >= '${filtros.dataInicio}'` : ''}
            ${filtros.dataFim ? `AND created_at <= '${filtros.dataFim}'` : ''}
            GROUP BY forma_pagamento
            ORDER BY valor DESC
        `);

        const filename = `vendas_${new Date().toISOString().split('T')[0]}.pdf`;
        const filepath = path.join(this.exportDir, filename);

        return new Promise((resolve, reject) => {
            const doc = new PDFDocument({ margin: 50, size: 'A4' });
            const stream = fs.createWriteStream(filepath);
            doc.pipe(stream);

            // Cabeçalho
            doc.fontSize(20).font('Helvetica-Bold').text('Relatório de Vendas', { align: 'center' });
            doc.fontSize(10).font('Helvetica').text(`Gerado em: ${new Date().toLocaleString('pt-BR')}`, { align: 'center' });
            doc.moveDown(2);

            const resumo = resumoResult.rows[0];

            // Cards
            const cardY = doc.y;
            this.drawCard(doc, 50, cardY, 240, 80, 'FATURAMENTO', 
                `R$ ${parseFloat(resumo.faturamento).toFixed(2)}`, '#4CAF50');
            this.drawCard(doc, 310, cardY, 240, 80, 'TOTAL DE VENDAS', 
                resumo.total_vendas.toString(), '#2196F3');

            doc.y = cardY + 100;

            this.drawCard(doc, 50, doc.y, 240, 80, 'TICKET MÉDIO', 
                `R$ ${parseFloat(resumo.ticket_medio).toFixed(2)}`, '#9C27B0');
            this.drawCard(doc, 310, doc.y, 240, 80, 'TOTAL DESCONTOS', 
                `R$ ${parseFloat(resumo.total_descontos).toFixed(2)}`, '#FF5722');

            doc.y += 100;
            doc.moveDown();

            // Por forma de pagamento
            doc.fontSize(14).font('Helvetica-Bold').text('Por Forma de Pagamento:', 50);
            doc.moveDown();

            doc.fontSize(10).font('Helvetica');
            porPagamentoResult.rows.forEach(row => {
                const pagamento = {
                    'dinheiro': 'Dinheiro',
                    'pix': 'PIX',
                    'cartao_credito': 'Cartão de Crédito',
                    'cartao_debito': 'Cartão de Débito',
                    'fiado': 'Fiado'
                }[row.forma_pagamento] || row.forma_pagamento;

                doc.text(`${pagamento}: ${row.quantidade} vendas - R$ ${parseFloat(row.valor).toFixed(2)}`);
            });

            doc.end();

            stream.on('finish', () => resolve({ filepath, filename }));
            stream.on('error', reject);
        });
    }

    /**
     * Helper: Desenha um card no PDF
     */
    drawCard(doc, x, y, width, height, title, value, color) {
        // Fundo do card
        doc.rect(x, y, width, height).fill('#f5f5f5');
        
        // Barra colorida no topo
        doc.rect(x, y, width, 5).fill(color);
        
        // Título
        doc.fillColor('#666666').fontSize(10).font('Helvetica').text(title, x + 10, y + 15);
        
        // Valor
        doc.fillColor('#333333').fontSize(18).font('Helvetica-Bold').text(value, x + 10, y + 35);
        
        // Reset cor
        doc.fillColor('#000000');
    }

    /**
     * Exporta relatório de consumo de insumos para PDF
     */
    async exportarConsumoInsumosPDF(filtros = {}) {
        await this.ensureExportDir();

        const dados = await this.relatorioService.relatorioConsumoInsumos(filtros);
        const filename = `consumo_insumos_${new Date().toISOString().split('T')[0]}.pdf`;
        const filepath = path.join(this.exportDir, filename);

        return new Promise((resolve, reject) => {
            const doc = new PDFDocument({ margin: 50, size: 'A4' });
            const stream = fs.createWriteStream(filepath);
            doc.pipe(stream);

            // Cabeçalho
            doc.fontSize(18).font('Helvetica-Bold').text('Relatório de Consumo de Insumos', { align: 'center' });
            doc.fontSize(10).font('Helvetica').text(`Gerado em: ${new Date().toLocaleString('pt-BR')}`, { align: 'center' });
            doc.moveDown(2);

            // Custo total
            doc.fontSize(14).font('Helvetica-Bold').text('Custo Total do Período:');
            doc.fontSize(24).fillColor('#E53935').text(`R$ ${dados.resumo.custoTotal.toFixed(2)}`);
            doc.fillColor('#000000');
            doc.moveDown();

            // Por categoria
            doc.fontSize(12).font('Helvetica-Bold').text('Consumo por Categoria:');
            doc.moveDown(0.5);

            doc.fontSize(10).font('Helvetica');
            Object.entries(dados.resumo.porCategoria).forEach(([categoria, val]) => {
                doc.text(`${categoria}: ${val.quantidade} unidades - R$ ${val.custo.toFixed(2)}`);
            });

            doc.moveDown(2);

            // Top 10 insumos
            doc.fontSize(12).font('Helvetica-Bold').text('Insumos Mais Consumidos:');
            doc.moveDown(0.5);

            doc.fontSize(9).font('Helvetica');
            dados.dados.slice(0, 10).forEach((item, i) => {
                doc.text(`${i + 1}. ${item.produto_nome} - ${parseFloat(item.quantidade_consumida).toFixed(2)} ${item.unidade_medida} - R$ ${parseFloat(item.custo_total).toFixed(2)}`);
            });

            doc.end();

            stream.on('finish', () => resolve({ filepath, filename }));
            stream.on('error', reject);
        });
    }
}

module.exports = ExportacaoService;

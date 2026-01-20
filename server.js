const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

// 1. CONEXÃO COM O BANCO
const db = new sqlite3.Database('./roots.db', (err) => {
    if (err) console.error('❌ Erro ao abrir banco:', err.message);
    else console.log('✅ Banco de dados SQLite conectado (roots.db)');
});

// 2. CRIAR TABELAS AUTOMATICAMENTE
db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS unidades (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nome TEXT NOT NULL,
        endereco TEXT,
        tipo TEXT DEFAULT 'filial',
        ativo INTEGER DEFAULT 1
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS produtos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nome TEXT NOT NULL,
        estoque_minimo INTEGER DEFAULT 10
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS estoque_unidade (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        produto_id INTEGER,
        unidade_id INTEGER,
        quantidade_atual INTEGER DEFAULT 0
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS movimentacoes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        produto_id INTEGER,
        origem_id INTEGER,
        destino_id INTEGER,
        quantidade INTEGER,
        tipo TEXT,
        data DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // Inserir Matriz Padrão se não existir
    db.get("SELECT count(*) as qtd FROM unidades", (err, row) => {
        if(row && row.qtd === 0) {
            db.run(`INSERT INTO unidades (nome, endereco, tipo) VALUES ('Matriz - Adrianópolis', 'Rua Salvador', 'matriz')`);
            console.log("Initialize: Matriz criada.");
        }
    });
});

// ==========================================
// ROTAS
// ==========================================

// Limpar Banco
app.post('/api/admin/reset-db', (req, res) => {
    db.serialize(() => {
        try {
            db.run("DELETE FROM movimentacoes");
            db.run("DELETE FROM estoque_unidade");
            res.json({ sucesso: true, mensagem: "Banco limpo com sucesso!" });
        } catch (e) {
            res.status(500).json({ erro: e.message });
        }
    });
});

// Salvar Filial
app.post('/api/admin/filiais', (req, res) => {
    const { id, nome, endereco, tipo } = req.body;
    if (id) {
        db.run(`UPDATE unidades SET nome = ?, endereco = ?, tipo = ? WHERE id = ?`, 
            [nome, endereco, tipo, id], 
            function(err) {
                if (err) return res.status(500).json({ erro: err.message });
                res.json({ sucesso: true, id: id });
            }
        );
    } else {
        db.run(`INSERT INTO unidades (nome, endereco, tipo) VALUES (?, ?, ?)`, 
            [nome, endereco, tipo], 
            function(err) {
                if (err) return res.status(500).json({ erro: err.message });
                res.json({ sucesso: true, id: this.lastID });
            }
        );
    }
});
// --- NOVO: Rota para ler os dados reais do Dashboard ---
app.get('/api/dashboard/resumo', (req, res) => {
    db.serialize(() => {
        // Pega o total da Matriz
        db.get(`
            SELECT SUM(e.quantidade_atual) as total 
            FROM estoque_unidade e
            JOIN unidades u ON u.id = e.unidade_id
            WHERE u.tipo = 'matriz'
        `, (err, rowMatriz) => {
            
            // Pega o total das Filiais
            db.get(`
                SELECT SUM(e.quantidade_atual) as total 
                FROM estoque_unidade e
                JOIN unidades u ON u.id = e.unidade_id
                WHERE u.tipo = 'filial'
            `, (err, rowFiliais) => {
                
                // Envia para o site
                res.json({
                    matriz: rowMatriz?.total || 0,
                    filiais: rowFiliais?.total || 0
                });
            });
        });
    });
});

// Rota Principal
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// INICIAR
const PORT = 3000;
app.listen(PORT, () => {
    console.log(`🚀 Servidor rodando em http://localhost:${PORT}`);
});
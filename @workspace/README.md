# Cordel-2026

Visualizador digital de livretos de cordel com integração Supabase.

## Estrutura

Cada livreto contém 6 páginas (imagens) organizadas em 3 folhas:
- Folha 1: Página 1 (frente) + Página 2 (verso)
- Folha 2: Página 3 (frente) + Página 4 (verso)
- Folha 3: Página 5 (frente) + Página 6 (verso)

## Tecnologias

- HTML5, CSS3, JavaScript (Vanilla)
- Supabase (Banco de dados e Storage)
- Vercel (Hospedagem)

## Configuração

1. Configure as variáveis de ambiente no Vercel:
   - `VITE_SUPABASE_URL`: URL do projeto Supabase
   - `VITE_SUPABASE_ANON_KEY`: Chave pública anônima do Supabase

2. Execute o schema SQL no Supabase SQL Editor

3. Faça deploy no Vercel

## Schema do Banco

Tabelas:
- `booklets`: Metadados dos livretos (nome, descrição, etc.)
- `pages`: Páginas de cada livreto (imagem, número da página, tipo frente/verso)
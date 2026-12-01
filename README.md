# Cordel 2026

Plataforma Node.js pública para ler e administrar livretos de cordel. O servidor entrega a interface e acessa o Supabase sem expor a chave secreta no navegador.

## Requisitos

- Node.js 20 ou superior
- Projeto Supabase
- Chave secreta (`sb_secret_...`) do Supabase, guardada somente nas variáveis de ambiente do servidor

## Configuração local

1. Na raiz do repositório, instale as dependências:

   ```sh
   npm install
   ```

2. Copie `.env.example` para `.env` e preencha `SUPABASE_URL` e `SUPABASE_SECRET_KEY`. Obtenha a chave secreta (`sb_secret_...`) nas configurações de API do Supabase; nunca use a chave publicável como chave do servidor.
3. Execute `database/schema.sql` no SQL Editor do Supabase. Ele cria as tabelas e o bucket de imagens. Se já executou uma versão anterior, rode novamente o arquivo atualizado para incluir a coluna da capa.
4. Inicie o servidor:

   ```sh
   npm start
   ```

5. Abra `http://localhost:3000` e crie os livretos pelo painel. A pasta de exemplos `cordeis/` não é importada nem usada pela plataforma.

## Publicação na Vercel

1. No Supabase, execute a versão atualizada de `database/schema.sql`; ela inclui a coluna da capa e pode ser executada novamente com segurança.
2. Importe este repositório no Vercel, selecione **Express** como Framework Preset e mantenha **Root Directory** como `./` (raiz do repositório).
3. Configure estas variáveis de ambiente no projeto Vercel:

   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY` (chave secreta `sb_secret_...` do projeto)

4. Faça o deploy. A configuração `vercel.json` identifica o servidor Express em `server.js`; os arquivos do diretório `public` são servidos pela CDN.

Nunca coloque a chave secreta no HTML, em `public/` ou em variáveis públicas `VITE_*`. O servidor também aceita a antiga variável `SUPABASE_SERVICE_ROLE_KEY` para compatibilidade, mas prefira `SUPABASE_SECRET_KEY` com uma chave `sb_secret_...`.

## Administração

Não há contas, login ou senha. Qualquer pessoa pode abrir o painel e criar, editar, reordenar ou excluir livretos e páginas. Como a edição é pública, não publique conteúdo privado: qualquer visitante também pode alterar ou remover o conteúdo compartilhado.

As imagens selecionadas no formulário são enviadas ao bucket público `cordel-pages` do Supabase Storage e vinculadas às páginas no banco. Também é possível informar uma URL HTTPS pública. As imagens-exemplo em `cordeis/` não são usadas.

## Dados

- `cordel_booklets`: metadados dos livretos.
- `cordel_pages`: páginas e endereços de imagem.
- Leituras públicas são permitidas pelo RLS; gravações públicas passam pela API Node, que mantém a chave do Supabase no servidor.

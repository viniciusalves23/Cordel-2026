-- Schema do Banco de Dados Supabase para Cordel-2026
-- Execute este SQL no SQL Editor do Supabase

-- Habilitar extensão UUID
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Tabela de Livretos
CREATE TABLE cordel_booklets (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Tabela de Páginas
-- Suporta qualquer quantidade de páginas por livreto (não limitado a 6)
CREATE TABLE cordel_pages (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  booklet_id UUID REFERENCES cordel_booklets(id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL, -- Número da página (qualquer inteiro positivo)
  page_type TEXT NOT NULL CHECK (page_type IN ('frente', 'verso')),
  image_url TEXT NOT NULL,
  image_path TEXT, -- Caminho original da imagem
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(booklet_id, page_number)
);

-- Índices para performance
CREATE INDEX idx_cordel_pages_booklet_id ON cordel_pages(booklet_id);
CREATE INDEX idx_cordel_pages_booklet_page ON cordel_pages(booklet_id, page_number);

-- Habilitar RLS (Row Level Security)
ALTER TABLE cordel_booklets ENABLE ROW LEVEL SECURITY;
ALTER TABLE cordel_pages ENABLE ROW LEVEL SECURITY;

-- Políticas de acesso público (leitura para todos)
CREATE POLICY "Public read access for cordel_booklets" ON cordel_booklets
  FOR SELECT USING (true);

CREATE POLICY "Public read access for cordel_pages" ON cordel_pages
  FOR SELECT USING (true);

-- Políticas para escrita (apenas autenticados - ajuste conforme necessário)
CREATE POLICY "Authenticated users can insert cordel_booklets" ON cordel_booklets
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users can update cordel_booklets" ON cordel_booklets
  FOR UPDATE USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users can delete cordel_booklets" ON cordel_booklets
  FOR DELETE USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users can insert cordel_pages" ON cordel_pages
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users can update cordel_pages" ON cordel_pages
  FOR UPDATE USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users can delete cordel_pages" ON cordel_pages
  FOR DELETE USING (auth.role() = 'authenticated');

-- Trigger para atualizar updated_at automaticamente
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_cordel_booklets_updated_at BEFORE UPDATE ON cordel_booklets
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_cordel_pages_updated_at BEFORE UPDATE ON cordel_pages
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Inserir dados iniciais (exemplo - substitua pelos dados reais)
-- Os dados devem ser inseridos via interface de administração ou script de migração

</write_to_file>
</write_file>
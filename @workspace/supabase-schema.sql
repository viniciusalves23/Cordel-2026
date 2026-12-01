https://cordelceimarrey.vercel.app/
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'cordel_booklets' AND policyname = 'Authenticated users can delete cordel_booklets') THEN
    CREATE POLICY "Authenticated users can delete cordel_booklets" ON cordel_booklets
      FOR DELETE USING (auth.role() = 'authenticated');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'cordel_pages' AND policyname = 'Authenticated users can insert cordel_pages') THEN
    CREATE POLICY "Authenticated users can insert cordel_pages" ON cordel_pages
      FOR INSERT WITH CHECK (auth.role() = 'authenticated');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'cordel_pages' AND policyname = 'Authenticated users can update cordel_pages') THEN
    CREATE POLICY "Authenticated users can update cordel_pages" ON cordel_pages
      FOR UPDATE USING (auth.role() = 'authenticated');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'cordel_pages' AND policyname = 'Authenticated users can delete cordel_pages') THEN
    CREATE POLICY "Authenticated users can delete cordel_pages" ON cordel_pages
      FOR DELETE USING (auth.role() = 'authenticated');
  END IF;
END $$;

-- Trigger para atualizar updated_at automaticamente
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_cordel_booklets_updated_at') THEN
    CREATE TRIGGER update_cordel_booklets_updated_at BEFORE UPDATE ON cordel_booklets
      FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_cordel_pages_updated_at') THEN
    CREATE TRIGGER update_cordel_pages_updated_at BEFORE UPDATE ON cordel_pages
      FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
  END IF;
END $$;

-- Inserir dados iniciais (exemplo - substitua pelos dados reais)
-- Os dados devem ser inseridos via interface de administração ou script de migração

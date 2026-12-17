-- Each log row keeps what the piece was worth and how it was classified at that moment,
-- so reports by value and by category stay true after the piece is re-priced, re-classified or deleted.
ALTER TABLE movements ADD COLUMN costo_unitario REAL;   -- unit cost after the operation, NULL = unknown
ALTER TABLE movements ADD COLUMN categoria TEXT;
ALTER TABLE movements ADD COLUMN tipo_pieza TEXT;

-- Rows written before this migration take the values the piece has now. Pieces deleted since then stay NULL.
UPDATE movements SET
  costo_unitario = (SELECT i.costo_unitario FROM items i WHERE i.id = movements.item_id),
  categoria      = (SELECT i.categoria FROM items i WHERE i.id = movements.item_id),
  tipo_pieza     = (SELECT i.tipo FROM items i WHERE i.id = movements.item_id);

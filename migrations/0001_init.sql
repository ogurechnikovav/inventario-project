-- Inventory pieces: one row per ID PIEZA (same grain as the Excel sheet INVENTARIO FINAL).
CREATE TABLE items (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,   -- never reused: history points here
  pieza_id         TEXT NOT NULL,                       -- as written on the plate / guide
  pieza_key        TEXT NOT NULL UNIQUE,                -- normalised form used for uniqueness and search
  serial           TEXT NOT NULL,
  componente       TEXT NOT NULL,
  posicion_sello   TEXT CHECK (posicion_sello IS NULL OR posicion_sello IN ('UT','LT')),
  estado           TEXT NOT NULL,
  ubicacion        TEXT NOT NULL,
  categoria        TEXT NOT NULL,
  tipo             TEXT NOT NULL,
  unidad           TEXT NOT NULL CHECK (unidad IN ('Unidad','FT')),
  cantidad         REAL NOT NULL CHECK (cantidad >= 0),
  costo_unitario   REAL CHECK (costo_unitario IS NULL OR costo_unitario >= 0),  -- NULL = sin costo
  valor_registrado REAL,
  fecha_ult_mov    TEXT,                                -- YYYY-MM-DD
  guia_ult         TEXT,
  observaciones    TEXT,
  fila_original    INTEGER,
  extra            TEXT,                                -- JSON: extra Excel columns kept for re-export
  guia_abierta_id  INTEGER,                             -- issued guide currently holding the piece in transit
  rev              INTEGER NOT NULL DEFAULT 1,          -- optimistic concurrency
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);
CREATE INDEX idx_items_serial ON items(serial);
CREATE INDEX idx_items_guia_abierta ON items(guia_abierta_id);

-- Append-only log of everything that happened to a piece.
CREATE TABLE movements (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ts           TEXT NOT NULL,           -- when it was recorded (UTC ISO)
  fecha        TEXT NOT NULL,           -- business date of the movement (YYYY-MM-DD)
  item_id      INTEGER NOT NULL,
  pieza_id     TEXT NOT NULL,
  componente   TEXT,
  tipo         TEXT NOT NULL,           -- IMPORT, ALTA, EDICION, MOVIMIENTO, DIVISION, GUIA_EMITIDA, GUIA_RECIBIDA, GUIA_ANULADA, BAJA
  estado_ant   TEXT, estado_nuevo TEXT,
  ubic_ant     TEXT, ubic_nueva   TEXT,
  cant_ant     REAL, cant_nueva   REAL,
  unidad       TEXT,
  guia_numero  TEXT,
  usuario      TEXT,
  nota         TEXT
);
CREATE INDEX idx_mov_item ON movements(item_id, id);
CREATE INDEX idx_mov_guia ON movements(guia_numero);

-- Transport documents (guias de remision).
CREATE TABLE guias (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  uid              TEXT NOT NULL UNIQUE,                -- server-generated handle: lets the lines be attached in the same transaction
  numero           TEXT UNIQUE,                         -- assigned on issue; never reused
  status           TEXT NOT NULL CHECK (status IN ('BORRADOR','EMITIDA','RECIBIDA','ANULADA')),
  origen           TEXT NOT NULL,
  destino          TEXT,
  estado_destino   TEXT,                                -- state the pieces take on reception
  motivo           TEXT,
  fecha_emision    TEXT,
  fecha_inicio     TEXT,
  fecha_fin        TEXT,
  punto_partida    TEXT,
  punto_llegada    TEXT,
  dest_nombre      TEXT, dest_ruc TEXT,
  transp_nombre    TEXT, transp_ruc TEXT, transp_placa TEXT,
  observaciones    TEXT,
  fecha_recepcion  TEXT,
  nota_recepcion   TEXT,
  motivo_anulacion TEXT,
  usuario          TEXT,
  rev              INTEGER NOT NULL DEFAULT 1,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);

CREATE TABLE guia_lines (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  guia_id        INTEGER NOT NULL REFERENCES guias(id) ON DELETE CASCADE,
  orden          INTEGER NOT NULL,
  item_id        INTEGER NOT NULL,      -- piece that travels (the split piece when the line is partial)
  parent_item_id INTEGER,               -- piece the quantity was taken from, when partial
  pieza_id       TEXT NOT NULL,
  serial         TEXT NOT NULL,
  componente     TEXT NOT NULL,
  unidad         TEXT NOT NULL,
  cantidad       REAL NOT NULL CHECK (cantidad > 0),
  -- snapshot taken on issue so an annulment can restore the piece exactly
  estado_ant     TEXT, fecha_ant TEXT, guia_ant TEXT, valor_reg_mov REAL
);
CREATE INDEX idx_lines_guia ON guia_lines(guia_id, orden);
CREATE INDEX idx_lines_item ON guia_lines(item_id);

-- Editable lists. clase is only used for ubicacion: BASE (almacen), POZO (well), PENDIENTE (unknown).
CREATE TABLE catalogo (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  lista  TEXT NOT NULL CHECK (lista IN ('ubicacion','categoria','tipo')),
  valor  TEXT NOT NULL,
  clase  TEXT,
  orden  INTEGER NOT NULL DEFAULT 0,
  UNIQUE (lista, valor)
);

CREATE TABLE settings (clave TEXT PRIMARY KEY, valor TEXT);

-- Guard table: inserting NULL here aborts the surrounding batch (= transaction), see src/db.js.
CREATE TABLE _assert (ok INTEGER NOT NULL);

INSERT INTO catalogo (lista, valor, clase, orden) VALUES
  ('ubicacion','Base','BASE',1),
  ('ubicacion','Taller','BASE',2),
  ('ubicacion','Por confirmar','PENDIENTE',3);

INSERT INTO settings (clave, valor) VALUES
  ('empresa_nombre',''), ('empresa_ruc',''), ('empresa_direccion',''),
  ('guia_estab','001'), ('guia_pto','001'), ('guia_next','1'), ('guia_digitos','7');

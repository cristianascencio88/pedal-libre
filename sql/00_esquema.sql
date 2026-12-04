-- Esquema de pedal_libre: tablas, llaves, reglas y trigger. SIN datos.
-- Es copia fiel de la base original (.\SQLEXPRESS) y se puede ejecutar
-- varias veces: solo crea lo que falta.
-- La base debe usar la intercalación Modern_Spanish_CI_AS.

USE pedal_libre;
GO

IF OBJECT_ID('dbo.clientes', 'U') IS NULL
CREATE TABLE dbo.clientes (
  id_cliente INT          NOT NULL CONSTRAINT PK_clientes PRIMARY KEY,
  nombre     VARCHAR(50)  NOT NULL,
  apellidos  VARCHAR(50)  NOT NULL,
  correo     VARCHAR(50)  NOT NULL,
  celular    BIGINT       NOT NULL
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_clientes' AND object_id = OBJECT_ID('dbo.clientes'))
CREATE UNIQUE NONCLUSTERED INDEX IX_clientes ON dbo.clientes (celular);
GO

IF OBJECT_ID('dbo.mecanicos', 'U') IS NULL
CREATE TABLE dbo.mecanicos (
  id_mecanico INT         NOT NULL CONSTRAINT PK_mecanicos PRIMARY KEY,
  nombre      VARCHAR(50) NOT NULL,
  apellido    VARCHAR(50) NOT NULL
);
GO

-- id_bicicleta es el serial
IF OBJECT_ID('dbo.bicicletas', 'U') IS NULL
CREATE TABLE dbo.bicicletas (
  id_bicicleta VARCHAR(50) NOT NULL CONSTRAINT PK_bicicletas PRIMARY KEY,
  marca        VARCHAR(50) NOT NULL,
  id_cliente   INT         NOT NULL
               CONSTRAINT FK_bicicletas_clientes REFERENCES dbo.clientes (id_cliente),
  color        VARCHAR(50) NULL,
  modelo       VARCHAR(50) NULL
);
GO

-- cantidad_stock es NULL en la mano de obra
IF OBJECT_ID('dbo.items_servicio', 'U') IS NULL
CREATE TABLE dbo.items_servicio (
  id_item         INT          NOT NULL CONSTRAINT PK_items_servicio PRIMARY KEY,
  nombre          VARCHAR(50)  NOT NULL,
  referencia      VARCHAR(50)  NULL,
  descripcion     VARCHAR(150) NULL,
  cantidad_stock  INT          NULL CONSTRAINT CK_items_stock CHECK (cantidad_stock >= 0),
  tipo            VARCHAR(16)  NOT NULL
                  CONSTRAINT CK_items_servicio CHECK (tipo = 'Repuestos' OR tipo = 'Mano de Obra'),
  precio_unitario INT          NOT NULL
);
GO

IF OBJECT_ID('dbo.ordenes', 'U') IS NULL
CREATE TABLE dbo.ordenes (
  id_orden         INT         NOT NULL CONSTRAINT PK_ordenes PRIMARY KEY,
  id_mecanico      INT         NOT NULL
                   CONSTRAINT FK_ordenes_mecanicos REFERENCES dbo.mecanicos (id_mecanico),
  fecha_aprobacion DATE        NULL,
  fecha_entrega    DATE        NULL,
  estado           VARCHAR(50) NOT NULL,
  id_bicicleta     VARCHAR(50) NOT NULL
                   CONSTRAINT FK_ordenes_bicicletas REFERENCES dbo.bicicletas (id_bicicleta),
  fecha_ingreso    DATE        NULL CONSTRAINT DF_ordenes_ingreso DEFAULT (GETDATE()),

  -- El estado y las fechas siempre cuadran
  CONSTRAINT CK_ordenes_estado CHECK (
       (estado = 'En diagnóstico' AND fecha_aprobacion IS NULL     AND fecha_entrega IS NULL)
    OR (estado = 'En reparación'  AND fecha_aprobacion IS NOT NULL AND fecha_entrega IS NULL)
    OR (estado = 'Entregada'      AND fecha_aprobacion IS NOT NULL AND fecha_entrega IS NOT NULL
                                  AND fecha_entrega >= fecha_aprobacion)
  )
);
GO

-- precio_cobrado es el precio del día del presupuesto (histórico)
IF OBJECT_ID('dbo.detalle_ordenes', 'U') IS NULL
CREATE TABLE dbo.detalle_ordenes (
  id_detalle_orden INT NOT NULL CONSTRAINT PK_detalle_ordenes PRIMARY KEY,
  id_orden         INT NOT NULL
                   CONSTRAINT FK_detalle_ordenes_ordenes REFERENCES dbo.ordenes (id_orden),
  id_item          INT NOT NULL
                   CONSTRAINT FK_detalle_ordenes_items_servicio REFERENCES dbo.items_servicio (id_item),
  precio_cobrado   INT NOT NULL,
  cantidad         INT NOT NULL CONSTRAINT CK_detalle_cantidad CHECK (cantidad > 0),
  subtotal AS (cantidad * precio_cobrado)
);
GO

-- Al agregar repuestos a una orden se descuenta su stock
CREATE OR ALTER TRIGGER dbo.trg_detalle_stock
ON dbo.detalle_ordenes
AFTER INSERT
AS
BEGIN
    UPDATE items_servicio
    SET cantidad_stock = cantidad_stock - (
        SELECT SUM(n.cantidad)
        FROM inserted n
        WHERE n.id_item = items_servicio.id_item
    )
    WHERE tipo = 'Repuestos'
      AND id_item IN (SELECT id_item FROM inserted);
END;
GO

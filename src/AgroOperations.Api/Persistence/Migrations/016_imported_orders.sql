-- Additive: historical work orders imported from the workbook's Registros sheet. Runs after 001 and 003-015 in one
-- transaction. Every statement is safe to rerun and keeps existing rows.

-- An imported order keeps its original number and is read-only: it is neither pending nor editable, cancelable or completable.
ALTER TABLE work_orders DROP CONSTRAINT IF EXISTS work_orders_status_check;
ALTER TABLE work_orders ADD CONSTRAINT work_orders_status_check
    CHECK (status IN ('emitida', 'realizada', 'cancelada', 'importada'));

-- Provenance can now trace an imported work order back to its workbook rows.
ALTER TABLE import_records DROP CONSTRAINT IF EXISTS import_records_entity_type_check;
ALTER TABLE import_records ADD CONSTRAINT import_records_entity_type_check
    CHECK (entity_type IN ('client', 'field', 'plot', 'contractor', 'input', 'work_order'));

-- The field notebook lists a plot's orders by plot id; 008 created this index, kept here for databases that lack it.
CREATE INDEX IF NOT EXISTS work_order_plots_plot_id_idx ON work_order_plots (plot_id);

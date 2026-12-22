-- An approved invoice is in the books: its row and line items can no longer
-- change or be deleted. Corrections are made with new entries.
CREATE FUNCTION reject_approved_invoice_change() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'APPROVED' THEN
    RAISE EXCEPTION 'Invoice % is approved and locked', OLD.id;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER invoice_locked_when_approved
  BEFORE UPDATE OR DELETE ON "Invoice"
  FOR EACH ROW EXECUTE FUNCTION reject_approved_invoice_change();

CREATE FUNCTION reject_approved_invoice_line_change() RETURNS trigger AS $$
DECLARE
  parent_status "InvoiceStatus";
BEGIN
  SELECT status INTO parent_status FROM "Invoice"
    WHERE id = CASE WHEN TG_OP = 'INSERT' THEN NEW."invoiceId" ELSE OLD."invoiceId" END;
  IF parent_status = 'APPROVED' THEN
    RAISE EXCEPTION 'Line items of an approved invoice can''t be changed';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER invoice_line_locked_when_approved
  BEFORE INSERT OR UPDATE OR DELETE ON "InvoiceLine"
  FOR EACH ROW EXECUTE FUNCTION reject_approved_invoice_line_change();

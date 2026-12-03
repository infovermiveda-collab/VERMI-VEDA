-- Monthly sequential customer bill numbers: VVMMYYYYNNN.
-- Historical bills are backfilled by India-local creation date. OMS order_no remains unchanged.

ALTER TABLE public.oms_orders
  ADD COLUMN IF NOT EXISTS bill_no text;

CREATE TABLE IF NOT EXISTS public.oms_bill_sequences (
  month_start date PRIMARY KEY,
  last_number integer NOT NULL CHECK (last_number >= 0)
);

ALTER TABLE public.oms_bill_sequences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.oms_bill_sequences FROM PUBLIC, anon, authenticated;

WITH ranked_orders AS (
  SELECT
    id,
    (created_at AT TIME ZONE 'Asia/Kolkata')::date AS bill_date,
    row_number() OVER (
      PARTITION BY date_trunc('month', created_at AT TIME ZONE 'Asia/Kolkata')
      ORDER BY created_at, id
    ) AS serial_no
  FROM public.oms_orders
)
UPDATE public.oms_orders AS o
SET bill_no = 'VV' || to_char(r.bill_date, 'MMYYYY') || lpad(r.serial_no::text, 3, '0')
FROM ranked_orders AS r
WHERE o.id = r.id
  AND o.bill_no IS NULL;

INSERT INTO public.oms_bill_sequences (month_start, last_number)
SELECT
  date_trunc('month', created_at AT TIME ZONE 'Asia/Kolkata')::date,
  count(*)::integer
FROM public.oms_orders
GROUP BY 1
ON CONFLICT (month_start) DO UPDATE
SET last_number = GREATEST(public.oms_bill_sequences.last_number, EXCLUDED.last_number);

CREATE UNIQUE INDEX IF NOT EXISTS oms_orders_bill_no_key
  ON public.oms_orders (bill_no);

ALTER TABLE public.oms_orders
  ALTER COLUMN bill_no SET NOT NULL;

CREATE OR REPLACE FUNCTION public.oms_assign_bill_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_bill_date date;
  v_month_start date;
  v_next_number integer;
BEGIN
  v_bill_date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_month_start := date_trunc('month', v_bill_date)::date;

  INSERT INTO public.oms_bill_sequences (month_start, last_number)
  VALUES (v_month_start, 1)
  ON CONFLICT (month_start) DO UPDATE
    SET last_number = public.oms_bill_sequences.last_number + 1
  RETURNING last_number INTO v_next_number;

  NEW.bill_no := 'VV' || to_char(v_bill_date, 'MMYYYY') || lpad(v_next_number::text, 3, '0');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS oms_orders_assign_bill_number ON public.oms_orders;
CREATE TRIGGER oms_orders_assign_bill_number
BEFORE INSERT ON public.oms_orders
FOR EACH ROW
EXECUTE FUNCTION public.oms_assign_bill_number();

-- 0012 · Keep the QR text, so a reloaded page can still open the banking app with it.
alter table public.pay_orders add column if not exists qr_payload text null;

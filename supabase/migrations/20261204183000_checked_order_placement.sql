-- Atomic checkout returning the persisted server-validated receipt.
-- Existing BEFORE INSERT triggers check store schedule, active products,
-- active addons, active delivery areas, and recompute item totals and fees.
-- When a displayed total becomes stale, the exception rolls back the insert.
create or replace function public.place_order_checked(
  p_customer_name text,
  p_phone text,
  p_fulfillment text,
  p_delivery_area text,
  p_delivery_address text,
  p_payment_method text,
  p_items jsonb,
  p_expected_total numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $body$
declare
  v_order public.orders%rowtype;
  v_whatsapp text;
begin
  if p_expected_total is null or p_expected_total < 0 or p_expected_total > 100000 then
    raise exception 'Valor do pedido inválido' using errcode = 'P0001';
  end if;
  insert into public.orders
   (customer_name,phone,fulfillment,delivery_area,delivery_address,payment_method,items,delivery_fee,total,status)
  values
   (p_customer_name,p_phone,p_fulfillment,p_delivery_area,p_delivery_address,p_payment_method,p_items,0,p_expected_total,'novo')
  returning * into v_order;
  if round(v_order.total,2) is distinct from round(p_expected_total,2) then
    raise exception 'O preço ou frete mudou. Atualize o carrinho antes de finalizar.'
      using errcode = 'P0001';
  end if;
  select whatsapp_number into v_whatsapp from public.store_settings where id=1;
  if length(regexp_replace(coalesce(v_whatsapp,''),'[^0-9]','','g')) < 12 then
    raise exception 'WhatsApp da loja ainda não está configurado'
      using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'id',v_order.id,
    'items',v_order.items,
    'total',v_order.total,
    'delivery_fee',v_order.delivery_fee,
    'fulfillment',v_order.fulfillment,
    'delivery_area',v_order.delivery_area,
    'delivery_address',v_order.delivery_address,
    'whatsapp_number',v_whatsapp
  );
end
$body$;
revoke all on function public.place_order_checked(text,text,text,text,text,text,jsonb,numeric) from public;
grant execute on function public.place_order_checked(text,text,text,text,text,text,jsonb,numeric) to anon, authenticated;
comment on function public.place_order_checked(text,text,text,text,text,text,jsonb,numeric) is
'Atomic order placement: validates live availability by existing triggers and rejects stale expected totals before commit; returns server-approved receipt.';

-- RIFA NAVIDEÑA 2026
-- Ejecutar completo en Supabase > SQL Editor > New query.
create extension if not exists pgcrypto;

create table if not exists public.raffle_orders (
  id uuid primary key default gen_random_uuid(),
  buyer_name text not null,
  buyer_phone text not null,
  total_tickets integer not null check (total_tickets between 1 and 50),
  total_amount numeric(10,2) not null,
  status text not null default 'pending_payment'
    check (status in ('pending_payment','paid','rejected','expired')),
  payment_reference text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  paid_at timestamptz
);

create table if not exists public.raffle_ticket_pairs (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.raffle_orders(id) on delete cascade,
  number_1 integer not null check (number_1 between 100 and 2099),
  number_2 integer not null check (number_2 between 100 and 2099),
  check (number_1 <> number_2),
  unique(order_id, number_1),
  unique(order_id, number_2)
);

create table if not exists public.raffle_numbers (
  number integer primary key check (number between 100 and 2099),
  status text not null default 'available'
    check (status in ('available','reserved','sold')),
  order_id uuid references public.raffle_orders(id),
  reserved_until timestamptz
);

insert into public.raffle_numbers(number)
select generate_series(100,2099)
on conflict (number) do nothing;

create table if not exists public.raffle_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

alter table public.raffle_numbers enable row level security;
alter table public.raffle_orders enable row level security;
alter table public.raffle_ticket_pairs enable row level security;
alter table public.raffle_admins enable row level security;

-- Permisos SQL además de las políticas RLS.
grant select on public.raffle_numbers to anon, authenticated;
grant select on public.raffle_orders, public.raffle_ticket_pairs, public.raffle_admins to authenticated;

-- Los visitantes pueden leer únicamente el tablero de números.
drop policy if exists "Public can view number status" on public.raffle_numbers;
create policy "Public can view number status" on public.raffle_numbers
for select to anon, authenticated using (true);

-- Función auxiliar: validar administradores sin exponer la tabla de admins.
create or replace function public.is_raffle_admin()
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists(select 1 from public.raffle_admins where user_id = auth.uid());
$$;

-- Solo administradores pueden consultar órdenes, pares de boletos y admins.
drop policy if exists "Admins read orders" on public.raffle_orders;
create policy "Admins read orders" on public.raffle_orders
for select to authenticated using (public.is_raffle_admin());

drop policy if exists "Admins read ticket pairs" on public.raffle_ticket_pairs;
create policy "Admins read ticket pairs" on public.raffle_ticket_pairs
for select to authenticated using (public.is_raffle_admin());

drop policy if exists "Admins read admins" on public.raffle_admins;
create policy "Admins read admins" on public.raffle_admins
for select to authenticated using (user_id = auth.uid());

-- Liberar reservas cuyo plazo terminó.
create or replace function public.refresh_expired_reservations()
returns void language plpgsql security definer
set search_path = public
as $$
begin
  update public.raffle_numbers
     set status='available', order_id=null, reserved_until=null
   where status='reserved' and reserved_until < now();

  update public.raffle_orders
     set status='expired'
   where status='pending_payment' and expires_at < now();
end;
$$;
grant execute on function public.refresh_expired_reservations() to anon, authenticated;

-- Reserva atómica: los números quedan bloqueados 10 minutos.
create or replace function public.reserve_raffle_numbers(
  p_buyer_name text,
  p_buyer_phone text,
  p_pairs jsonb,
  p_payment_reference text default null
)
returns jsonb language plpgsql security definer
set search_path = public
as $$
declare
  v_numbers integer[];
  v_count integer;
  v_order_id uuid;
  v_pair jsonb;
  v_expiry timestamptz := now() + interval '10 minutes';
begin
  perform public.refresh_expired_reservations();

  if length(trim(coalesce(p_buyer_name,''))) < 3 then
    raise exception 'Ingresa el nombre completo del comprador.';
  end if;
  if length(trim(coalesce(p_buyer_phone,''))) < 7 then
    raise exception 'Ingresa un teléfono válido.';
  end if;
  if jsonb_typeof(p_pairs) <> 'array' or jsonb_array_length(p_pairs) < 1 or jsonb_array_length(p_pairs) > 50 then
    raise exception 'Selecciona entre 1 y 50 boletos.';
  end if;

  select array_agg(x.n::integer)
    into v_numbers
  from (
    select value::text::integer as n
    from jsonb_array_elements(p_pairs) pair,
         jsonb_array_elements_text(pair.value) value
  ) x;

  v_count := cardinality(v_numbers);
  if v_count <> jsonb_array_length(p_pairs)*2
     or (select count(distinct n) from unnest(v_numbers) n) <> v_count
     or exists(select 1 from unnest(v_numbers) n where n < 100 or n > 2099) then
    raise exception 'Cada boleto debe tener dos números distintos entre 0100 y 2099.';
  end if;

  -- Bloquea filas en orden consistente para evitar reservas simultáneas.
  perform 1 from public.raffle_numbers
   where number = any(v_numbers)
   order by number for update;

  if (select count(*) from public.raffle_numbers
       where number = any(v_numbers) and status='available') <> v_count then
    raise exception 'Uno o más números ya no están disponibles. Actualiza la página e intenta nuevamente.';
  end if;

  insert into public.raffle_orders(buyer_name,buyer_phone,total_tickets,total_amount,payment_reference,expires_at)
  values(trim(p_buyer_name),trim(p_buyer_phone),jsonb_array_length(p_pairs),
         jsonb_array_length(p_pairs)*2.00,nullif(trim(coalesce(p_payment_reference,'')),''),v_expiry)
  returning id into v_order_id;

  for v_pair in select value from jsonb_array_elements(p_pairs)
  loop
    insert into public.raffle_ticket_pairs(order_id,number_1,number_2)
    values(v_order_id,(v_pair->>0)::integer,(v_pair->>1)::integer);
  end loop;

  update public.raffle_numbers
     set status='reserved',order_id=v_order_id,reserved_until=v_expiry
   where number = any(v_numbers);

  return jsonb_build_object('order_id',v_order_id,'expires_at',v_expiry);
end;
$$;
grant execute on function public.reserve_raffle_numbers(text,text,jsonb,text) to anon, authenticated;

-- Confirmar o rechazar el pago desde el panel privado.
create or replace function public.admin_set_order_payment(p_order_id uuid,p_paid boolean)
returns void language plpgsql security definer
set search_path = public
as $$
declare v_status text;
begin
  if not public.is_raffle_admin() then
    raise exception 'No tienes permisos de administrador.';
  end if;

  select status into v_status from public.raffle_orders where id=p_order_id for update;
  if v_status is null then raise exception 'Orden no encontrada.'; end if;
  if v_status <> 'pending_payment' then raise exception 'Esta orden ya no está pendiente.'; end if;

  if p_paid then
    update public.raffle_orders set status='paid',paid_at=now() where id=p_order_id;
    update public.raffle_numbers set status='sold',reserved_until=null
      where order_id=p_order_id and status='reserved';
  else
    update public.raffle_orders set status='rejected' where id=p_order_id;
    update public.raffle_numbers set status='available',order_id=null,reserved_until=null
      where order_id=p_order_id and status='reserved';
  end if;
end;
$$;
grant execute on function public.admin_set_order_payment(uuid,boolean) to authenticated;

-- Realtime para sincronizar el tablero en los navegadores.
alter table public.raffle_numbers replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.raffle_numbers;
exception when duplicate_object then null;
when undefined_object then null;
end $$;

-- IMPORTANTE: crea primero el usuario administrador en Authentication > Users.
-- Luego copia su UUID y ejecuta esta sentencia reemplazando el valor:
-- insert into public.raffle_admins(user_id) values ('UUID-DEL-USUARIO-ADMIN');

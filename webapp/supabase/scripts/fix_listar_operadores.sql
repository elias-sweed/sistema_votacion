-- ============================================================
-- FIX: listar_operadores - Permitir admin fijo O rol operador
-- Ejecutar en: Supabase → SQL Editor → Run
-- ============================================================

-- 1. Reemplazamos la función para que acepte admin fijo O rol operador
-- y forzosamente casteamos email a text para evitar el error de tipo.
create or replace function public.listar_operadores()
returns table (
  id uuid,
  email text,
  banned_until timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_rol text;
begin
  -- Permitir: admin fijo O cualquier usuario con raw_app_meta_data.role = 'operador'
  if not public.es_admin_uuid() then
    -- Verificamos el rol en raw_app_meta_data
    select lower(coalesce(u.raw_app_meta_data ->> 'role', ''))
    from auth.users u
    where u.id = auth.uid()
    into v_rol;

    if v_rol != 'operador' then
      raise exception 'Acceso denegado: se requiere rol de administrador o operador' using errcode = 'P0008';
    end if;
  end if;

  return query
    select u.id, u.email::text, u.banned_until, u.last_sign_in_at
    from auth.users u
    where lower(coalesce(u.raw_app_meta_data ->> 'role', '')) = 'operador'
    order by lower(u.email);
end;
$$;

-- 2. Forzamos recarga del schema en el cliente
notify pgrst, 'reload schema';

-- 3. Verificación: debe retornar la lista de operadores (o vacío si ninguno tiene el rol)
select * from public.listar_operadores();

-- 4. Verificación de permisos: probar como admin fijo
select id, email from auth.users where lower(coalesce(raw_app_meta_data ->> 'role', '')) = 'operador';
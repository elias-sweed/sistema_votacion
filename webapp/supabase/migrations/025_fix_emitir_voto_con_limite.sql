

-- 1. Eliminar la firma antigua (la que no recibe p_mesa_id).
drop function if exists public.emitir_voto_con_limite(text, uuid, inet, text);

-- 2. Recrear la firma correcta que espera voting-proxy.
create or replace function public.emitir_voto_con_limite(
  p_dni text,
  p_candidato_id uuid,
  p_mesa_id uuid,
  p_client_ip inet,
  p_dni_hash text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  -- Rate limit estricto para emisión de voto: 5 intentos / 3 s por IP y DNI.
  if not public.verificar_rate_limit(p_client_ip, p_dni_hash, 'emitir_voto', 5, 3, 1) then
    raise exception 'Demasiados intentos. Espere un momento.' using errcode = 'P0007';
  end if;

  perform public.registrar_intento_rate_limit(p_client_ip, p_dni_hash, 'emitir_voto');

  -- El padrón es global; la mesa se registra según el enlace usado.
  perform public.emitir_voto_en_mesa(p_dni, p_candidato_id, p_mesa_id);
end;
$$;

-- 3. Permisos: solo service_role (la Edge Function con clave de servicio).
revoke execute on function public.emitir_voto_con_limite(text, uuid, uuid, inet, text)
  from public, anon, authenticated;
grant execute on function public.emitir_voto_con_limite(text, uuid, uuid, inet, text)
  to service_role;

-- 4. Recargar el schema cache para que PostgREST vea la firma nueva.
notify pgrst, 'reload schema';

-- Verificación en SQL Editor: debe mostrar 5 argumentos y la firma (text, uuid, uuid, inet, text).
--   select p.proname, pg_get_function_arguments(p.oid)
--   from pg_proc p
--   join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public' and p.proname = 'emitir_voto_con_limite';

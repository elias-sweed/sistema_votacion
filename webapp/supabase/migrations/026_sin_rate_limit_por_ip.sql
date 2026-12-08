-- ============================================================
-- MIGRACIÓN 026: SIN LÍMITE DE INTENTOS POR IP
--
-- El voto sigue siendo único por DNI: emitir_voto_en_mesa bloquea
-- la fila del votante (FOR UPDATE) y exige ha_votado = false antes
-- de insertar el voto. Esa es la única restricción necesaria.
--
-- Se eliminan los límites por IP/DNI que bloqueaban a varias
-- máquinas del mismo colegio cuando comparten la misma IP pública.
-- ============================================================

create or replace function public.verificar_votante_con_limite(
  p_dni text,
  p_mesa_id uuid,
  p_client_ip inet,
  p_dni_hash text
) returns table (nombre text, mesa text, puede_votar boolean, rate_limited boolean)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_dni text;
  v_mesa text;
begin
  v_dni := regexp_replace(coalesce(p_dni, ''), '\D', '', 'g');

  if length(v_dni) <> 8 then
    return query select null::text, null::text, false, false;
    return;
  end if;

  select m.nombre into v_mesa
  from public.mesas m
  where m.id = p_mesa_id and m.activo = true;

  if v_mesa is null then
    return query select null::text, null::text, false, false;
    return;
  end if;

  return query
    select v.nombre, v_mesa, coalesce(not v.ha_votado, false), false
    from public.votantes v
    where v.dni = v_dni;
end;
$$;

create or replace function public.emitir_voto_con_limite(
  p_dni text,
  p_candidato_id uuid,
  p_mesa_id uuid,
  p_client_ip inet,
  p_dni_hash text
) returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  -- Sin rate limit. El voto único lo garantiza emitir_voto_en_mesa.
  perform public.emitir_voto_en_mesa(p_dni, p_candidato_id, p_mesa_id);
end;
$$;

revoke execute on function public.verificar_votante_con_limite(text, uuid, inet, text)
  from public, anon, authenticated;
grant execute on function public.verificar_votante_con_limite(text, uuid, inet, text)
  to service_role;

revoke execute on function public.emitir_voto_con_limite(text, uuid, uuid, inet, text)
  from public, anon, authenticated;
grant execute on function public.emitir_voto_con_limite(text, uuid, uuid, inet, text)
  to service_role;

-- Limpia los intentos acumulados para empezar sin bloqueos pendientes.
delete from public.rate_limit_intentos where true;

notify pgrst, 'reload schema';

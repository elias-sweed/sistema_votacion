-- ============================================================
-- MIGRACIÓN 019: Fix verificar_votante_con_limite y emitir_voto_con_limite
-- Objetivo: Asegurar que las funciones existen con la firma correcta
--           (4 parámetros) y usen verificar_votante_en_mesa en lugar
--           de verificar_votante (que hace JOIN con mesa_id removido).
-- ============================================================

-- ------------------------------------------------------------
-- 1. ELIMINAR TODAS LAS VERSIONES ANTERIORES de verificar_votante_con_limite
--    Esto es crítico: diferentes migraciones (001, 006) crearon versiones
--    con firmas distintas. Debemos removerlas todas antes de crear la nueva.
-- ------------------------------------------------------------

-- Versión de migración 001: 3 parámetros (text, inet, text)
drop function if exists public.verificar_votante_con_limite(text, inet, text);

-- Versión de migración 006: 4 parámetros con uuid (text, uuid, inet, text)
drop function if exists public.verificar_votante_con_limite(text, uuid, inet, text);

-- Versión posible híbrida o alternativa
drop function if exists public.verificar_votante_con_limite(text, inet, text, uuid);

drop function if exists public.verificar_votante_con_limite;

-- ------------------------------------------------------------
-- 2. CREAR LA VERSIÓN CORRECTA DE 4 PARÁMETROS
--    Esta versión usa verificar_votante_en_mesa() en lugar de
--    verificar_votante(), lo cual es esencial ya que la columna
--    mesa_id fue removida de la tabla votantes en la migración 008.
-- ------------------------------------------------------------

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
begin
  -- Verificar rate limit (10 req/min por IP, 5 req/min por DNI hash)
  if not public.verificar_rate_limit(p_client_ip, p_dni_hash, 'verificar_votante') then
    return query select null::text, null::text, false, true;
    return;
  end if;

  -- Registrar intento de verificación
  perform public.registrar_intento_rate_limit(p_client_ip, p_dni_hash, 'verificar_votante');

  -- Ejecutar verificación usando verificar_votante_en_mesa
  -- Esta función verifica el padrón global; la mesa proviene del enlace activo.
  return query
    select v.nombre, m.nombre, not v.ha_votado, false
    from public.verificar_votante_en_mesa(p_dni, p_mesa_id) v
    join public.mesas m on m.id = p_mesa_id and m.activo = true;
end;
$$;

-- ------------------------------------------------------------
-- 3. CORREGIR emitir_voto_con_limite para consistencia
--    Igual que verificar, esta función debe ser consistente con
--    la nueva firma y usar emitir_voto en lugar de depender de
--    firmas antiguas.
-- ------------------------------------------------------------

drop function if exists public.emitir_voto_con_limite(text, uuid, inet, text);
drop function if exists public.emitir_voto_con_limite;

create or replace function public.emitir_voto_con_limite(
  p_dni text,
  p_candidato_id uuid,
  p_client_ip inet,
  p_dni_hash text
) returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  -- Verificar rate limit más estricto para emisión de voto:
  -- Máximo 5 intentos por 3 segundos por IP/DNI hash
  if not public.verificar_rate_limit(p_client_ip, p_dni_hash, 'emitir_voto', 5, 3, 1) then
    raise exception 'Demasiados intentos. Espere un momento.' using errcode = 'P0007';
  end if;

  -- Registrar intento de emisión
  perform public.registrar_intento_rate_limit(p_client_ip, p_dni_hash, 'emitir_voto');

  -- Ejecutar voto original en una transacción atómica
  perform public.emitir_voto(p_dni, p_candidato_id);
end;
$$;

-- ------------------------------------------------------------
-- 4. ASEGURAR PERMISOS CORRECTOS
--    Solo service_role (Edge Function con clave de servicio) debe
--    tener ejecútalo directo. Las llamadas desde anon autenticado
--    deben pasar por la Edge Function voting-proxy que verifica admin.
-- ------------------------------------------------------------

-- Otorgar a service_role (uso directo en migraciones/backups)
grant execute on function public.verificar_votante_con_limite(text, uuid, inet, text) to service_role;
grant execute on function public.emitir_voto_con_limite(text, uuid, inet, text) to service_role;

-- Revocar de públicos/anon autenticado (deben usar la Edge Function)
revoke execute on function public.verificar_votante_con_limite(text, uuid, inet, text) from public, anon, authenticated;
revoke execute on function public.emitir_voto_con_limite(text, uuid, inet, text) from public, anon, authenticated;

-- Nota: La Edge Function voting-proxy usa service_role internamente,
-- así que el frontend/jamas llama a estas RPCs directamente.
-- El flujo es: Frontend → voting-proxy Edge Function → estas RPCs.
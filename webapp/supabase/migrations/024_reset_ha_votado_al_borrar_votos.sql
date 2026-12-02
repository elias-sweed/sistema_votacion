-- ============================================================
-- MIGRACIÓN 024: AL BORRAR VOTOS, REINICIAR ha_votado DEL PADRÓN
--
-- Aplicar DESPUÉS de 023. Idempotente.
-- CÓMO APLICARLO: pegar en Supabase -> SQL Editor -> Run.
--
-- PROBLEMA
--  Al borrar votos desde el panel (borrar todos / borrar por tabla),
--  se eliminan registros de public.votos pero no se cambia
--  public.votantes.ha_votado. El kiosco sigue mostrando "Ya votó"
--  aunque no haya votos registrados.
--
-- SOLUCIÓN
--  Cada función que borra votos también pone ha_votado = false para
--  todos los votantes. Si solo se borran votos de una mesa/candidato,
--  no podemos saber con certeza quiénes votaron (los votos son
--  anónimos), así que se reinician todos: es lo más seguro para
--  permitir una nueva votación limpia.
-- ============================================================

-- Borrar todos los votos
create or replace function public.borrar_todos_votos()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.es_admin_uuid() then
    raise exception 'Acceso denegado: se requiere rol de administrador' using errcode = 'P0008';
  end if;

  delete from public.votos where true;
  update public.votantes set ha_votado = false where ha_votado = true;
end;
$$;

-- Borrar votos por mesa
create or replace function public.borrar_mesa(p_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.es_admin_uuid() then
    raise exception 'Acceso denegado: se requiere rol de administrador' using errcode = 'P0008';
  end if;

  if p_id is null then
    raise exception 'Mesa inválida' using errcode = 'P0009';
  end if;

  delete from public.votos where mesa_id = p_id;
  update public.votantes set ha_votado = false where ha_votado = true;
  delete from public.mesas where id = p_id;
end;
$$;

-- Borrar votos por candidato
create or replace function public.borrar_candidato(p_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.es_admin_uuid() then
    raise exception 'Acceso denegado: se requiere rol de administrador' using errcode = 'P0008';
  end if;

  if p_id is null then
    raise exception 'Candidato inválido' using errcode = 'P0009';
  end if;

  delete from public.votos where candidato_id = p_id;
  update public.votantes set ha_votado = false where ha_votado = true;
  delete from public.candidatos where id = p_id;
end;
$$;

-- Borrar tabla genérica
create or replace function public.borrar_tabla(p_tabla text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_tabla text := lower(trim(coalesce(p_tabla, '')));
begin
  if not public.es_admin_uuid() then
    raise exception 'Acceso denegado: se requiere rol de administrador' using errcode = 'P0008';
  end if;

  if v_tabla = 'votos' then
    delete from public.votos where true;
    update public.votantes set ha_votado = false where ha_votado = true;

  elsif v_tabla = 'votantes' then
    delete from public.votantes where true;

  elsif v_tabla = 'candidatos' then
    delete from public.votos where true;
    update public.votantes set ha_votado = false where ha_votado = true;
    delete from public.candidatos where true;

  elsif v_tabla = 'mesas' then
    delete from public.votos where true;
    update public.votantes set ha_votado = false where ha_votado = true;
    delete from public.mesas where true;

  elsif v_tabla = 'configuracion' then
    update public.configuracion
    set
      eleccion_abierta = false,
      titulo = 'Elección de Municipios Escolares',
      centro = 'I.E. Jimenez Pimentel',
      logo_url = null,
      actualizado_en = now()
    where id = 1;

  elsif v_tabla = 'rate_limit_intentos' then
    if to_regclass('public.rate_limit_intentos') is not null then
      delete from public.rate_limit_intentos where true;
    end if;

  else
    raise exception 'Tabla no permitida: %', coalesce(p_tabla, '(vacío)') using errcode = 'P0009';
  end if;
end;
$$;

-- Borrar todo
create or replace function public.borrar_todo()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.es_admin_uuid() then
    raise exception 'Acceso denegado: se requiere rol de administrador' using errcode = 'P0008';
  end if;

  delete from public.votos where true;
  delete from public.votantes where true;
  delete from public.candidatos where true;
  delete from public.mesas where true;

  update public.configuracion
  set
    eleccion_abierta = false,
    titulo = 'Elección de Municipios Escolares',
    centro = 'I.E. Jimenez Pimentel',
    logo_url = null,
    actualizado_en = now()
  where id = 1;
end;
$$;

notify pgrst, 'reload schema';

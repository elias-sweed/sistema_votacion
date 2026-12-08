-- ============================================================
-- MIGRACIÓN 028: CONTROLES DE LA PANTALLA PÚBLICA
--
-- Agrega a la configuración las opciones que el panel usa para
-- decidir qué se muestra en /resultados-publicos:
--   - modo en vivo o resultado final
--   - podio, tabla de posiciones, participación, voto en blanco
--   - confeti del ganador
--   - mensaje breve para el público
--
-- También actualiza la función resultados_publicos() para que
-- devuelva esas opciones sin exponer votantes ni votos individuales.
--
-- Es seguro ejecutarla durante la jornada: no toca votos, votantes,
-- ha_votado ni la lógica de emisión del voto.
-- Idempotente: se puede ejecutar varias veces.
-- ============================================================

alter table public.configuracion
  add column if not exists publico_modo text not null default 'en_vivo',
  add column if not exists publico_mostrar_podio boolean not null default true,
  add column if not exists publico_mostrar_carrera boolean not null default true,
  add column if not exists publico_mostrar_participacion boolean not null default true,
  add column if not exists publico_mostrar_blanco boolean not null default true,
  add column if not exists publico_mostrar_confeti boolean not null default true,
  add column if not exists publico_mensaje text not null default '';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracion_publico_modo_check'
      and conrelid = 'public.configuracion'::regclass
  ) then
    alter table public.configuracion
      add constraint configuracion_publico_modo_check
      check (publico_modo in ('en_vivo', 'final'));
  end if;
end;
$$;

-- La función anterior devolvía menos columnas. Para poder cambiar el
-- tipo de retorno hay que recrearla (drop + create), no replace.
drop function if exists public.resultados_publicos();

create function public.resultados_publicos()
returns table (
  resultados jsonb,
  total_votos bigint,
  total_votantes bigint,
  titulo text,
  centro text,
  logo_url text,
  eleccion_abierta boolean,
  mostrar_podio boolean,
  mostrar_carrera boolean,
  mostrar_participacion boolean,
  mostrar_blanco boolean,
  mostrar_confeti boolean,
  mensaje text,
  modo text
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', c.id,
            'nombre', c.nombre,
            'foto_url', c.foto_url,
            'votos', coalesce(v.votos, 0)
          )
          order by coalesce(v.votos, 0) desc, c.nombre asc
        )
        from public.candidatos c
        left join (
          select candidato_id, count(*)::bigint as votos
          from public.votos
          group by candidato_id
        ) v on v.candidato_id = c.id
        where c.activo = true
      ),
      '[]'::jsonb
    ) as resultados,
    (select count(*)::bigint from public.votos) as total_votos,
    (select count(*)::bigint from public.votantes) as total_votantes,
    coalesce(conf.titulo, '') as titulo,
    coalesce(conf.centro, '') as centro,
    conf.logo_url,
    coalesce(conf.eleccion_abierta, false) as eleccion_abierta,
    coalesce(conf.publico_mostrar_podio, true) as mostrar_podio,
    coalesce(conf.publico_mostrar_carrera, true) as mostrar_carrera,
    coalesce(conf.publico_mostrar_participacion, true) as mostrar_participacion,
    coalesce(conf.publico_mostrar_blanco, true) as mostrar_blanco,
    coalesce(conf.publico_mostrar_confeti, true) as mostrar_confeti,
    coalesce(conf.publico_mensaje, '') as mensaje,
    coalesce(conf.publico_modo, 'en_vivo') as modo
  from (select 1) as uno
  left join public.configuracion conf on conf.id = 1;
$$;

comment on function public.resultados_publicos() is
  'Agregados públicos para /resultados-publicos. No devuelve DNI, votantes ni votos individuales.';

-- Es una lectura pública: cualquier visitante puede ejecutarla.
revoke all on function public.resultados_publicos() from public;
grant execute on function public.resultados_publicos() to anon, authenticated, service_role;

notify pgrst, 'reload schema';

-- Verificación rápida (debe devolver una fila):
--   select * from public.resultados_publicos();

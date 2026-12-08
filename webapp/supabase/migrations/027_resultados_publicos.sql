-- ============================================================
-- MIGRACIÓN 027: RESULTADOS PÚBLICOS SIN SESIÓN
--
-- La vista `resultados` usa security_invoker y las tablas base no
-- tienen permisos para `anon`. Por eso la página pública fallaba al
-- abrirse desde un navegador sin sesión.
--
-- Esta función devuelve SOLO agregados públicos:
--   - nombre, foto y cantidad de votos por opción
--   - total de votos
--   - total del padrón (para la participación)
--   - título, centro, logo y estado de la elección
--
-- No expone DNI, nombres de votantes ni votos individuales.
-- Es de solo lectura y no modifica ninguna tabla.
-- ============================================================

create or replace function public.resultados_publicos()
returns table (
  resultados jsonb,
  total_votos bigint,
  total_votantes bigint,
  titulo text,
  centro text,
  logo_url text,
  eleccion_abierta boolean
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
      ),
      '[]'::jsonb
    ) as resultados,
    (select count(*)::bigint from public.votos) as total_votos,
    (select count(*)::bigint from public.votantes) as total_votantes,
    coalesce((select titulo from public.configuracion where id = 1), '') as titulo,
    coalesce((select centro from public.configuracion where id = 1), '') as centro,
    (select logo_url from public.configuracion where id = 1) as logo_url,
    coalesce((select eleccion_abierta from public.configuracion where id = 1), false) as eleccion_abierta;
$$;

-- Es una lectura pública: cualquier visitante puede ejecutarla.
revoke all on function public.resultados_publicos() from public;
grant execute on function public.resultados_publicos() to anon, authenticated, service_role;

notify pgrst, 'reload schema';

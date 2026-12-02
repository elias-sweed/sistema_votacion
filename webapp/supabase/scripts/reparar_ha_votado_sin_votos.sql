-- ============================================================
-- REPARACIÓN: PADRÓN MARCADO COMO "YA VOTÓ" PERO SIN VOTOS
--
-- Úsalo UNA VEZ cuando ya borraste votos y el kiosco sigue diciendo
-- "Ya votó". La migración 024 evita el problema hacia adelante, pero
-- no repara el estado que quedó mal antes de aplicarla.
--
-- CÓMO APLICARLO: Supabase -> SQL Editor -> pegar -> Run.
-- ============================================================

-- Solo repara si no hay ningún voto registrado.
update public.votantes
set ha_votado = false
where ha_votado = true
  and (select count(*) from public.votos) = 0;

notify pgrst, 'reload schema';

-- Verificación: debe quedar votos = 0 y ya_votaron = 0.
select
  (select count(*) from public.votos) as votos,
  (select count(*) from public.votantes where ha_votado) as ya_votaron,
  (select count(*) from public.votantes where not ha_votado) as pendientes;

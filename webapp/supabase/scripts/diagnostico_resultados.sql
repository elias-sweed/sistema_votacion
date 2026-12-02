-- Pegar en Supabase -> SQL Editor -> Run después del script de marcado.
-- Copia y pega aquí la salida de las 5 consultas para saber dónde está el corte.

-- 1) ¿Cuántos alumnos del padrón quedaron marcados?
select
  count(*) as total_padron,
  count(*) filter (where ha_votado) as ya_votaron,
  count(*) filter (where not ha_votado) as pendientes
from public.votantes;

-- 2) ¿Cuántos votos hay y con qué candidato?
select c.nombre, count(v.id) as votos
from public.candidatos c
left join public.votos v on v.candidato_id = c.id
group by c.id, c.nombre
order by votos desc;

-- 3) ¿Hay mesa activa?
select id, nombre, activo from public.mesas order by nombre;

-- 4) ¿Dejó el script rastro en la auditoría?
select creado_en, detalle
from public.auditoria_operador
where detalle ->> 'motivo' like 'Marcado masivo para ensayo%'
order by creado_en desc
limit 3;

-- 5) RPC de Resultados. En SQL Editor falla sin claims de admin (P0008),
--    así que simulamos la sesión del administrador solo para diagnosticar.
set request.jwt.claims = '{"sub":"1fbf5137-09fa-404f-8232-e21788a047f8","role":"authenticated","email":"votacion@jimenezpimentel.edu.pe","app_metadata":{"role":"admin"}}';
select * from public.obtener_estadisticas_padron();
reset request.jwt.claims;

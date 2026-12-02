import { useEffect, useState, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { RevealSection } from '../../components/ui/RevealSection'

export default function ResultadosEnTiempoReal({
  adminId,
}: { adminId?: string } = {}) {
  const [candidatos, setCandidatos] = useState<Array<{
    id: string
    nombre: string
    votos: number
    porcentaje: string
  }>>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [ultimaActualizacion, setUltimaActualizacion] = useState<string>('')

  // Interval reference for polling
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // --- 1. Cargar datos iniciales y empezar polling ---
  useEffect(() => {
    setCargando(true)
    setError(null)
    setUltimaActualizacion('')

    // Cargar datos iniciales
    fetchResults()

    // Empezar polling cada 10 segundos (10000 ms)
    intervalRef.current = setInterval(() => {
      fetchResults()
    }, 10000)

    // Limpieza al desmontar el componente
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }
    }
  }, [adminId])

  // --- 2. Función para cargar resultados ---
  const fetchResults = async () => {
    try {
      const { data, error } = await supabase.from('votos').select('candidato_id').eq('eleccion_abierta', true)

      if (error) throw error

      const conteo: Record<string, number> = {}
      data?.forEach((v: any) => {
        const cid = v.candidato_id
        conteo[cid] = (conteo[cid] ?? 0) + 1
      })

      const mapeoNombres: Record<string, string> = {
        '56c5c897-f345-4683-84d3-3febf05a2cd4': 'Brian Jael Isuiza Cachique',
        '9a627fba-d6de-41a3-b377-78234814f42f': 'Dylan Mathws Adriano Satalaya',
        '9df15d45-cf1e-4cbb-bbd8-0b5f0750857f': 'Abyleny Jahel Java Yzquierdo',
        'b1a0c4d2-6f1e-4c8a-9d3f-7e2a5c8b1f04': 'Voto en blanco',
      }

      const resultados = Object.entries(conteo)
        .filter(([cid]) => mapeoNombres[cid])
        .map(([cid, votos]) => {
          const nombre = mapeoNombres[cid]!
          const totalVotos = Object.values(conteo).reduce(
            (sum, v) => sum + v,
            0
          )
          return {
            id: cid,
            nombre,
            votos,
            porcentaje: totalVotos > 0 ? ((votos / totalVotos) * 100).toFixed(1) : '0',
          }
        })
        .sort((a, b) => b.votos - a.votos)

      setCandidatos(resultados)

      setUltimaActualizacion(
        new Date().toLocaleTimeString('es-PE', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
      )
    } catch (err: any) {
      console.error('Error al cargar resultados:', err)
      setError(
        err?.message ?? err?.details ?? 'No se pudieron cargar los resultados.'
      )
    }
  }

  // --- 3. Renderizado ---
  if (cargando) {
    return (
      <RevealSection>
        <p className="text-sm text-slate-500">Cargando resultados...</p>
      </RevealSection>
    )
  }

  if (error) {
    return (
      <RevealSection>
        <p role="alert" className="text-sm text-red-400">{error}</p>
      </RevealSection>
    )
  }

  if (candidatos.length === 0) {
    return (
      <RevealSection>
        <p className="text-sm text-slate-500">
          Aún no hay votos registrados. El gráfico aparecerá cuando comiencen las votaciones.
        </p>
      </RevealSection>
    )
  }

  // --- 4. Gráfico de barras ---
  const maxVotos = Math.max(...candidatos.map((c) => c.votos), 1)
  const barraMaxHeight = 260

  const Barras = () => (
    <div
      className="relative h-[360px] w-full rounded-lg overflow-hidden bg-white shadow-sm"
      style={{
        border: '1px solid #e2e8f0',
      }}
    >
      <div className="p-4 border-b border-gray-200 flex justify-between items-center">
        <h3 className="text-sm font-medium text-slate-600">
          Resultados {'\u2014'} {new Date().toLocaleDateString('es-PE')} {ultimaActualizacion}
        </h3>
        <span className="text-xs text-slate-400">{maxVotos} votos máximos</span>
      </div>

      <div className="p-4 pt-0">
        {candidatos.map((candidato, indice) => {
          const porcentaje = (candidato.votos / maxVotos) * 100
          const alturaPx = Math.max(20, (porcentaje / 100) * barraMaxHeight)

          const color =
            candidato.votos > 0
              ? indice === 0
                ? 'rgba(34, 197, 94, 0.8)'
                : 'rgba(245, 158, 11, 0.6)'
              : 'rgba(100, 100, 100, 0.3)'

          return (
            <div
              key={candidato.id}
              className="flex items-baseline gap-3 mb-2"
              style={{ marginBottom: '2px' }}
            >
              <div className="flex-1 text-xs text-slate-400">
                <span className="font-medium text-slate-100">
                  {candidato.nombre}
                </span>
                <span className="ml-1 text-xxs opacity-60">
                  {candidato.porcentaje}%
                </span>
              </div>
              <span className="text-right text-xs font-mono text-slate-300">
                {candidato.votos.toLocaleString('es-PE')}
              </span>
              <div
                className="flex-1 h-0 bg-white rounded-s"
                style={{
                  height: `${alturaPx}px`,
                  transition: 'height 0.3s ease',
                  backgroundColor: color,
                }}
              />
            </div>
          )
        })}
      </div>

      <div className="p-3 text-xs text-slate-500 border-t border-gray-200">
        <div className="flex justify-between">
          <span>Total emitido:</span>
          <span className="font-medium text-slate-200">
            {maxVotos.toLocaleString('es-PE')}
          </span>
        </div>
        <div className="mt-1 flex">
          <span className="mr-2">
            <span
              className="inline-block h-1 w-1 rounded-full"
              style={{ background: 'rgba(34, 197, 94, 0.8)' }}
              aria-hidden="true"
            />
            {candidatos[0]?.nombre}
          </span>
          <span className="mr-2">
            <span
              className="inline-block h-1 w-1 rounded-full"
              style={{ background: 'rgba(245, 158, 11, 0.6)' }}
              aria-hidden="true"
            />
            {candidatos.slice(1, 4).map((c) => c.nombre).join(', ')}
          </span>
          <span>
            <span
              className="inline-block h-1 w-1 rounded-full"
              style={{ background: 'rgba(100, 100, 100, 0.3)' }}
              aria-hidden="true"
            />
            {candidatos.slice(4)?.map((c) => c.nombre).join(', ') || 'Sin datos'}
          </span>
        </div>
      </div>
    </div>
  )

  return (
    <RevealSection>
      <div className="space-y-4">
        {candidatos.length > 0 && <Barras />}
        {ultimaActualizacion && (
          <p className="text-xs text-slate-400">
            Actualizado {ultimaActualizacion}
          </p>
        )}
      </div>
    </RevealSection>
  )
}
import imagenVotoBlanco from '../assets/boto_blanco.png'

/**
 * Opción reservada "Voto en blanco". Se crea en la migración 019 con este ID
 * fijo para que siempre esté disponible en el kiosco sin tener que darla de
 * alta a mano. El panel la oculta: no se puede editar ni eliminar desde ahí.
 */
export const ID_VOTO_BLANCO = 'b1a0c4d2-6f1e-4c8a-9d3f-7e2a5c8b1f04'
export const NOMBRE_VOTO_BLANCO = 'Voto en blanco'
export const IMAGEN_VOTO_BLANCO = imagenVotoBlanco

function normalizarNombre(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase()
}

/**
 * Detecta el voto en blanco por su ID reservado o por su nombre. Algunas bases
 * antiguas tienen la opción creada a mano con otro ID ("VOTO EN BLANCO"), así
 * que el nombre nos permite seguir tratándola como opción reservada sin tocar
 * votos ni padrón.
 */
export function esVotoBlanco(id: string | null | undefined, nombre?: string | null): boolean {
  if (id === ID_VOTO_BLANCO) return true
  return typeof nombre === 'string' && normalizarNombre(nombre) === normalizarNombre(NOMBRE_VOTO_BLANCO)
}

/** Coloca el voto en blanco al final, después de los candidatos reales. */
export function ordenarOpciones<T extends { id: string; nombre?: string | null }>(opciones: T[]): T[] {
  return [...opciones].sort((a, b) => {
    if (esVotoBlanco(a.id, a.nombre)) return esVotoBlanco(b.id, b.nombre) ? 0 : 1
    if (esVotoBlanco(b.id, b.nombre)) return -1
    return 0
  })
}

// Sectores de una bodega. Se eligen al registrarla; con «Otro» se escribe el sector.
// El asistente usa el sector para dar ejemplos que tengan sentido para esa bodega
// (a una heladería no se le habla de pechuga) mientras aún no tenga productos propios.

export const OTRO_SECTOR = "Otro";

type Sector = {
  nombre: string;
  /** Producto típico, en minúscula, para los ejemplos del asistente */
  producto: string;
  /** Zona donde suele estar ese producto */
  zona: "congelados" | "refrigerados" | "secos";
  /** Lo que guarda una bodega de este sector, para el saludo y la bodega vacía */
  guarda: string;
};

export const SECTORES: Sector[] = [
  { nombre: "Helados", producto: "helado de vainilla", zona: "congelados", guarda: "helados, paletas y postres congelados" },
  { nombre: "Lácteos", producto: "yogur", zona: "refrigerados", guarda: "leche, yogures, quesos y derivados lácteos" },
  { nombre: "Avícola", producto: "pechuga", zona: "congelados", guarda: "pollo, pechugas, alas y huevos" },
  { nombre: "Cárnicos", producto: "carne molida", zona: "refrigerados", guarda: "carne de res, cerdo y embutidos" },
  { nombre: "Frutas y verduras", producto: "aguacate", zona: "refrigerados", guarda: "frutas, verduras y hortalizas" },
  { nombre: "Pesca y mariscos", producto: "camarón", zona: "congelados", guarda: "pescados y mariscos" },
  { nombre: "Farmacéutico", producto: "vacunas", zona: "refrigerados", guarda: "medicamentos y productos de cadena de frío" },
  { nombre: "Alimentos procesados", producto: "salchicha", zona: "refrigerados", guarda: "alimentos procesados y empacados" },
  { nombre: "Multisector", producto: "un producto", zona: "congelados", guarda: "productos de varios sectores" },
];

/** Opciones del selector de sector, con «Otro» al final. */
export const NOMBRES_SECTORES = [...SECTORES.map((s) => s.nombre), OTRO_SECTOR];

/** Datos del sector para los ejemplos; un sector escrito a mano usa ejemplos genéricos. */
export function datosSector(sector: string | null | undefined): Sector & { conocido: boolean } {
  const s = SECTORES.find((x) => x.nombre.toLowerCase() === (sector ?? "").trim().toLowerCase());
  if (s) return { ...s, conocido: true };
  const nombre = (sector ?? "").trim();
  return {
    nombre,
    producto: "un producto",
    zona: "congelados",
    guarda: nombre ? `productos de ${nombre.toLowerCase()}` : "tu mercancía",
    conocido: false,
  };
}

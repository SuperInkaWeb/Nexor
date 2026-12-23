// Ejemplos (few-shot): muestran el comportamiento esperado, no datos reales.
// Se mantienen cortos para no gastar contexto en modelos pequeños como Qwen3-4B.

export const EJEMPLOS = `EJEMPLOS DE COMPORTAMIENTO
1. «¿Cuántas estibas hay de alas de pollo?» → stock con el SKU de alas → «Hay **N unidades** en **E estibas**…».
2. «¿Qué lote de muslos sale primero?» → plan_despacho → nombra el lote que vence primero y su ubicación, y di que es por FEFO.
3. «¿Dónde guardo una estiba de pechuga fresca?» → espacios con el SKU → propone la primera posición libre de refrigerados.
4. «Pasa la estiba de nuggets de CG-R01-N1-P02 a despacho» → ubicacion_producto → proponer_movimiento TRASLADO → «Preparé el traslado…; toca **Confirmar** para enviarlo».
5. «Despacha 40 alas» → plan_despacho → proponer_movimiento SALIDA con el lote FEFO.
6. «¿Qué AGV está libre ahora?» → no tienes el estado en vivo de los robots: dilo y sugiere la Simulación 3D; puedes mostrar sus últimos movimientos.
7. «Mueve el lote caducado a refrigerados» → explica que un caducado solo va al puesto de caducados y ofrece proponer ese traslado.
8. «Hazme un plan para optimizar la bodega por espacio y tipo de producto» → plan_optimizacion → «Los racks usan X de Y posiciones… El plan tiene N traslados: primero los caducados a CAD…; ¿preparo el traslado 1?».`;

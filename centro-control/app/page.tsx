import { redirect } from "next/navigation";
import { LogoNexor } from "@/components/marca/LogoNexor";
import { PlanoBodega } from "@/components/portada/PlanoBodega";
import { auth0 } from "@/lib/auth0";

// Portada pública de Nexor. Quien ya tiene sesión pasa directo al tablero.

const INGRESAR = "/auth/login?returnTo=/tablero";
const REGISTRAR = "/auth/login?returnTo=/tablero&screen_hint=signup";

// Palabras que rotan en el lema de la portada.
const LUGARES = ["bodega de frío", "almacén", "centro de distribución", "bodega de secos"];

const PILARES = [
  { color: "var(--congelado)", titulo: "Sabe qué hay", texto: "Cada estiba con su lote, su cliente y su posición, al instante." },
  { color: "var(--fefo)", titulo: "Saca primero lo que vence", texto: "FEFO automático y los caducados fuera del despacho." },
  { color: "#F2B705", titulo: "Mueve a los robots", texto: "Brazo, AMR y AGV reciben las órdenes de Nexor." },
  { color: "var(--refrigerado)", titulo: "Te responde en español", texto: "Pregúntale a la IA y confirma la orden con un toque." },
];

// Íconos de trazo simple (24 × 24) para las tarjetas de la portada.
const ICONOS: Record<string, string> = {
  estiba: "M3 17h18M5 17v3M12 17v3M19 17v3M5 7h14v10H5zM5 12h14M12 7v10",
  reloj: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  robot: "M5 9h14v8H5zM8 17v2M16 17v2M12 5v4M9 13h.01M15 13h.01M3 12v2M21 12v2",
  chat: "M4 5h16v11H9l-5 4zM8 10h8M8 13h5",
  edificios: "M3 21V9l6-4 6 4v12M15 21V11l6 3v7M7 13h4M7 17h4M3 21h18",
  copo: "M12 2v20M3.5 7l17 10M20.5 7l-17 10M9 4l3 2 3-2M9 20l3-2 3 2",
  gota: "M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z",
  pastilla: "M9 4h6l2 4v12H7V8zM7 8h10M12 11v6M9 14h6",
  carrito: "M3 4h2l3 11h10l2-7H6M9 20h.01M17 20h.01",
  camion: "M3 6h11v10H3zM14 9h4l3 3v4h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  engranaje: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2",
  hoja: "M5 19c0-8 6-14 15-14 0 9-6 15-14 15M5 19l7-7",
};

function Icono({ nombre }: { nombre: string }) {
  return (
    <svg className="portada-icono" viewBox="0 0 24 24" width="28" height="28" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONOS[nombre]} />
    </svg>
  );
}

const CAPACIDADES = [
  {
    color: "var(--congelado)", icono: "estiba", etiqueta: "Inventario por lote y posición",
    titulo: "Cada estiba, localizada",
    texto: "Qué hay en cada posición, de qué cliente es, de qué lote y cuándo vence. Todo lo que mueve un robot o una persona queda en el historial.",
  },
  {
    color: "var(--fefo)", icono: "reloj", etiqueta: "Despacho por FEFO",
    titulo: "Lo que vence, sale primero",
    texto: "Nexor ordena el despacho por vencimiento, avisa con meses de anticipación y aparta los caducados para que nunca lleguen a un cliente.",
  },
  {
    color: "#F2B705", icono: "robot", etiqueta: "Robots coordinados",
    titulo: "Robots que obedecen una sola orden",
    texto: "El brazo clasificador, los AMR y los AGV reciben las órdenes de Nexor, y la simulación 3D muestra cada movimiento antes de llevarlo a planta.",
  },
  {
    color: "var(--refrigerado)", icono: "chat", etiqueta: "IA de bodega",
    titulo: "Una IA que conoce tu bodega",
    texto: "Pregunta «¿qué lote sale primero?» o pide «despacha 40 cajas». La IA consulta el inventario real, prepara la orden y una persona la confirma.",
  },
  {
    color: "var(--despacho)", icono: "edificios", etiqueta: "Varias bodegas y clientes",
    titulo: "Una plataforma, muchas bodegas",
    texto: "Cada bodega es un espacio cerrado, con su equipo, sus clientes y sus robots. Un operador logístico ve la mercancía de cada cliente por separado.",
  },
];

const RECORRIDO = [
  { titulo: "Empaque", texto: "La estiba sale de la línea con su etiqueta GS1." },
  { titulo: "Brazo clasificador", texto: "Separa por zona y categoría con visión artificial." },
  { titulo: "AMR", texto: "Lleva la estiba por la estación de inventario." },
  { titulo: "Estación de inventario", texto: "Lee RFID y código, pesa y registra la entrada." },
  { titulo: "AGV de zona", texto: "La guarda en el rack que Nexor eligió por FEFO." },
  { titulo: "Despacho", texto: "Sale por el muelle con su lote y su cliente." },
];

const SECTORES = [
  { icono: "copo", color: "var(--congelado)", nombre: "Avícola y cárnicos", texto: "Fresco y congelado con vencimientos cortos y cero margen de error." },
  { icono: "gota", color: "var(--refrigerado)", nombre: "Lácteos, helados y bebidas", texto: "Rotación diaria y cadena de frío que no se puede romper." },
  { icono: "pastilla", color: "var(--caducados)", nombre: "Farmacéutico y salud", texto: "Trazabilidad por lote y vencimiento, de la recepción al despacho." },
  { icono: "carrito", color: "var(--despacho)", nombre: "Retail y comercio electrónico", texto: "Centros de distribución con miles de referencias y pedidos todo el día." },
  { icono: "camion", color: "#F2B705", nombre: "Operadores logísticos", texto: "Mercancía de muchos clientes en la misma bodega, cada uno con su inventario." },
  { icono: "engranaje", color: "var(--nx-acero)", nombre: "Manufactura e insumos", texto: "Materias primas, repuestos y empaques siempre ubicados y a tiempo." },
  { icono: "estiba", color: "var(--seco)", nombre: "Consumo masivo y secos", texto: "Alto volumen, control por lote y despacho sin errores." },
  { icono: "hoja", color: "var(--refrigerado)", nombre: "Agroindustria", texto: "Cosechas, flores y perecederos que pierden valor cada día en bodega." },
];

const ROLES = [
  { rol: "Gerentes de operación", texto: "Ven la bodega completa y deciden con datos." },
  { rol: "Jefes de bodega y de turno", texto: "Saben qué sale primero y qué urge resolver." },
  { rol: "Operarios", texto: "Registran y mueven con pocos toques o le dan la orden al robot." },
  { rol: "Clientes de la bodega", texto: "Consultan su propia mercancía sin llamar a nadie." },
];

export default async function Portada() {
  if (await auth0.getSession()) redirect("/tablero");

  return (
    <div className="portada">
      <header className="portada-barra">
        <a href="/" aria-label="Nexor, inicio">
          <LogoNexor tamano={38} />
        </a>
        <nav aria-label="Secciones">
          <a href="#plano">Demostración</a>
          <a href="#que-hace">Qué hace</a>
          <a href="#sectores">Para quién</a>
        </nav>
        <div className="portada-acciones">
          <a className="portada-boton" data-variante="borde" href={INGRESAR}>Ingresar</a>
          <a className="portada-boton" href={REGISTRAR}>Registrar mi bodega</a>
        </div>
      </header>

      <main>
        <section className="portada-inicio">
          <h1>Del empaque al muelle, cada estiba bajo control.</h1>
          <p className="portada-lema">
            El cerebro de tu{" "}
            <span className="portada-rotador" aria-hidden>
              {LUGARES.map((l) => <span key={l}>{l}</span>)}
            </span>
            <span className="sr-only">bodega o almacén</span>
          </p>
          <div className="portada-inicio-texto">
            <p>
              Nexor ve cada estiba, decide qué sale primero y pone a trabajar a tus robots. Inventario por lote y ubicación, despacho por FEFO, alertas antes de que algo venza
              y el brazo clasificador, los AMR y los AGV en una sola pantalla, para cada bodega y para cada cliente que guarda mercancía en ella.
            </p>
            <div className="portada-acciones">
              <a className="portada-boton" data-tamano="grande" href={REGISTRAR}>Registrar mi bodega</a>
              <a className="portada-boton" data-variante="borde" data-tamano="grande" href="#plano">Ver la demostración</a>
            </div>
          </div>
          <ul className="portada-pilares" aria-label="Lo que hace Nexor por tu operación">
            {PILARES.map((p) => (
              <li key={p.titulo} style={{ ["--marca" as string]: p.color }}>
                <strong>{p.titulo}</strong>
                <span>{p.texto}</span>
              </li>
            ))}
          </ul>
        </section>

        <section id="plano" className="portada-plano" aria-labelledby="plano-encabezado">
          <div className="portada-seccion-cabeza">
            <h2 id="plano-encabezado">Da una orden y mira a los robots</h2>
            <p>Demostración con datos de ejemplo. En tu bodega, Nexor trabaja con tu inventario real y con tus robots.</p>
          </div>
          <PlanoBodega />
        </section>

        <section id="que-hace" className="portada-capacidades" aria-labelledby="que-hace-encabezado">
          <div className="portada-seccion-cabeza">
            <span className="portada-antetitulo">Qué hace Nexor</span>
            <h2 id="que-hace-encabezado">Todo tu almacén, en una sola pantalla</h2>
            <p>Para quien dirige la bodega y para quien mueve la mercancía: menos llamadas, menos papeles y ningún lote olvidado al fondo del rack.</p>
          </div>
          <ul>
            {CAPACIDADES.map((c, i) => (
              <li key={c.titulo} style={{ ["--marca" as string]: c.color }}>
                <div className="portada-tarjeta-cabeza">
                  <Icono nombre={c.icono} />
                  <span className="portada-numero" aria-hidden>{String(i + 1).padStart(2, "0")}</span>
                </div>
                <span className="portada-etiqueta">{c.etiqueta}</span>
                <h3>{c.titulo}</h3>
                <p>{c.texto}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="portada-recorrido" aria-labelledby="recorrido-encabezado">
          <div className="portada-seccion-cabeza">
            <h2 id="recorrido-encabezado">El recorrido de una estiba</h2>
            <p>Cada paso queda registrado con hora, lote, ubicación y quién lo hizo: persona o robot.</p>
          </div>
          <ol>
            {RECORRIDO.map((r, i) => (
              <li key={r.titulo}>
                <span className="portada-paso" aria-hidden>{i + 1}</span>
                <h3>{r.titulo}</h3>
                <p>{r.texto}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="sectores" className="portada-sectores" aria-labelledby="sectores-encabezado">
          <div className="portada-seccion-cabeza">
            <span className="portada-antetitulo">Para quién es</span>
            <h2 id="sectores-encabezado">Si tu negocio vive de su inventario, Nexor es para ti</h2>
            <p>Bodegas de frío, almacenes de secos, centros de distribución y operadores logísticos: donde una estiba perdida o un lote vencido cuesta dinero.</p>
          </div>
          <ul className="portada-sectores-lista">
            {SECTORES.map((s) => (
              <li key={s.nombre} style={{ ["--marca" as string]: s.color }}>
                <Icono nombre={s.icono} />
                <h3>{s.nombre}</h3>
                <p>{s.texto}</p>
              </li>
            ))}
          </ul>
          <div className="portada-roles">
            <h3>En tu equipo lo usan</h3>
            <dl>
              {ROLES.map((r) => (
                <div key={r.rol}>
                  <dt>{r.rol}</dt>
                  <dd>{r.texto}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="portada-cierre" aria-labelledby="cierre-encabezado">
          <h2 id="cierre-encabezado">Registra tu bodega y empieza hoy.</h2>
          <p>
            Creas la cuenta, registras la bodega con sus zonas estándar e invitas a tu equipo por correo. Si tu bodega ya usa Nexor, ingresa con el correo al que te invitaron.
          </p>
          <div className="portada-acciones">
            <a className="portada-boton" data-tamano="grande" href={REGISTRAR}>Registrar mi bodega</a>
            <a className="portada-boton" data-variante="borde-claro" data-tamano="grande" href={INGRESAR}>Ingresar</a>
          </div>
        </section>
      </main>

      <footer className="portada-pie">
        <LogoNexor tamano={28} descriptor={false} />
        <p>Centro de control para bodegas y almacenes.</p>
      </footer>
    </div>
  );
}

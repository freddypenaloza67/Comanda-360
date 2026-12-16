import { CierreDia, MenuItem, Mesa, Pedido, RestaurantState } from '../types/restaurant';
import { calcularDesgloseIva, formatFechaCorta, getFechaHoyISO } from '../utils/formatters';

export const MENU_INICIAL: MenuItem[] = [
  {
    id: 'entrada-tequenos',
    nombre: 'Tequeños de Queso Blanco (6 und.)',
    categoria: 'entradas',
    descripcion: 'Deditos crujientes de masa artesanal rellenos con queso llanero semi-duro, acompañados con guasacaca de aguacate.',
    precioBs: 480,
    imagenUrl: '/src/assets/images/dish_tequenos_guasacaca_1797360324796.jpg',
    tiempoPrepMin: 8,
    agotado: false,
  },
  {
    id: 'entrada-empanadas',
    nombre: 'Trío de Empanadas Criollas',
    categoria: 'entradas',
    descripcion: 'Tres empanadas de maíz pilado: carne mechada, cazón margariteño y queso telita, servidas con picante de ají dulce.',
    ilustracionKey: 'empanadas',
    precioBs: 520,
    tiempoPrepMin: 10,
    agotado: false,
  },
  {
    id: 'entrada-tostones',
    nombre: 'Tostones Playeros con Queso',
    categoria: 'entradas',
    descripcion: 'Canastillas crujientes de plátano verde coronadas con ensalada rallada de repollo, queso blanco rallado y suero criollo.',
    ilustracionKey: 'tostones',
    precioBs: 410,
    tiempoPrepMin: 9,
    agotado: false,
  },
  {
    id: 'fuerte-pabellon',
    nombre: 'Pabellón Criollo Tradicional',
    categoria: 'platos_fuertes',
    descripcion: 'Carne mechada jugosa en sofrito de ají dulce, caraotas negras guisadas, arroz blanco suelto, tajadas dulces y queso rallado.',
    imagenUrl: '/src/assets/images/dish_pabellon_criollo_1797360325639.jpg',
    tiempoPrepMin: 16,
    precioBs: 980,
    agotado: false,
  },
  {
    id: 'fuerte-asado',
    nombre: 'Asado Negro en Salsa de Papelón',
    categoria: 'platos_fuertes',
    descripcion: 'Muchacho redondo sellado a fuego lento y bañado en reducción oscura de papelón y vino tinto sobre puré cremoso de papa.',
    imagenUrl: '/src/assets/images/dish_asado_negro_1797360325537.jpg',
    tiempoPrepMin: 18,
    precioBs: 1120,
    agotado: false,
  },
  {
    id: 'fuerte-reina',
    nombre: 'Arepa Reina Pepiada Suprema',
    categoria: 'platos_fuertes',
    descripcion: 'Arepa asada de concha dorada y centro suave, rellena con ensalada de pollo desmenuzado, aguacate maduro y cilantro fresco.',
    imagenUrl: '/src/assets/images/dish_arepa_reina_pepiada_1797360324426.jpg',
    tiempoPrepMin: 12,
    precioBs: 640,
    agotado: false,
  },
  {
    id: 'postre-quesillo',
    nombre: 'Quesillo Artesanal de la Casa',
    categoria: 'postres',
    descripcion: 'Flan venezolano de textura sedosa con leche condensada y toque de ron añejo, bañado en caramelo ámbar dorado.',
    imagenUrl: '/src/assets/images/dish_quesillo_caramel_1797360326202.jpg',
    tiempoPrepMin: 5,
    precioBs: 350,
    agotado: false,
  },
  {
    id: 'postre-golfeado',
    nombre: 'Golfeado con Queso de Mano',
    categoria: 'postres',
    descripcion: 'Espiral horneado al momento, glaseado con melao de papelón y semillas de anís dulce, cubierto con queso de mano fresco.',
    ilustracionKey: 'golfeado',
    tiempoPrepMin: 7,
    precioBs: 340,
    agotado: false,
  },
  {
    id: 'postre-tres-leches',
    nombre: 'Torta Tres Leches con Merengue',
    categoria: 'postres',
    descripcion: 'Bizcocho esponjoso embebido en mezcla cremosa de tres leches y coronado con merengue flameado y canela.',
    ilustracionKey: 'tres_leches',
    tiempoPrepMin: 5,
    precioBs: 390,
    agotado: false,
  },
  {
    id: 'bebida-papelon',
    nombre: 'Papelón con Limón Bien Frío',
    categoria: 'bebidas',
    descripcion: 'Infusión fría de caña de azúcar artesanal con jugo de limón recién exprimido y abundante hielo picado.',
    imagenUrl: '/src/assets/images/dish_papelon_limon_1797360325567.jpg',
    tiempoPrepMin: 3,
    precioBs: 220,
    agotado: false,
  },
  {
    id: 'bebida-cocada',
    nombre: 'Cocada Cremosa con Canela',
    categoria: 'bebidas',
    descripcion: 'Batido espeso de pulpa y agua de coco tierno con hielo frappé, toque de leche condensada y canela en polvo.',
    ilustracionKey: 'cocada',
    tiempoPrepMin: 4,
    precioBs: 290,
    agotado: false,
  },
  {
    id: 'bebida-chicha',
    nombre: 'Chicha Criolla Tradicional',
    categoria: 'bebidas',
    descripcion: 'Bebida cremosa de arroz cocido a fuego lento con vainilla, leche condensada y lluvia de canela dulce.',
    ilustracionKey: 'chicha',
    tiempoPrepMin: 4,
    precioBs: 260,
    agotado: true,
  },
];

export function crearMesasIniciales(): Mesa[] {
  const zonas = [
    'Salón Principal',
    'Salón Principal',
    'Salón Principal',
    'Salón Principal',
    'Terraza',
    'Terraza',
    'Terraza',
    'Barra Alta',
    'Barra Alta',
    'Salón Privado',
  ];

  return Array.from({ length: 10 }, (_, idx) => {
    const numero = idx + 1;
    return {
      numero,
      capacidad: numero >= 8 ? 2 : numero >= 5 ? 4 : 4,
      zona: zonas[idx],
      estado: numero === 2 || numero === 5 ? 'ocupada' : 'libre',
      pedidoActivoId: numero === 2 ? 'ord-demo-rev' : numero === 5 ? 'ord-demo-cocina' : null,
    };
  });
}

function buildCierresEjemplo(): CierreDia[] {
  const d3 = getFechaHoyISO(-3);
  const d2 = getFechaHoyISO(-2);
  const d1 = getFechaHoyISO(-1);

  return [
    {
      id: `cierre-${d3}`,
      fechaISO: d3,
      fechaEtiqueta: formatFechaCorta(d3),
      totalVentasBs: 24860,
      cantidadPedidos: 18,
      ticketPromedioBs: 1381.11,
      desgloseMetodos: {
        pago_movil: 13420,
        tarjeta: 7840,
        biopago: 3600,
      },
      platosVendidos: [
        { menuItemId: 'fuerte-pabellon', nombre: 'Pabellón Criollo Tradicional', cantidad: 11, totalBs: 10780 },
        { menuItemId: 'entrada-tequenos', nombre: 'Tequeños de Queso Blanco (6 und.)', cantidad: 9, totalBs: 4320 },
        { menuItemId: 'bebida-papelon', nombre: 'Papelón con Limón Bien Frío', cantidad: 14, totalBs: 3080 },
        { menuItemId: 'fuerte-reina', nombre: 'Arepa Reina Pepiada Suprema', cantidad: 6, totalBs: 3840 },
        { menuItemId: 'postre-quesillo', nombre: 'Quesillo Artesanal de la Casa', cantidad: 8, totalBs: 2840 },
      ],
      mesasAtendidas: { 1: 3, 2: 2, 3: 3, 4: 2, 5: 3, 6: 2, 7: 1, 8: 1, 9: 1 },
      cerradoEn: Date.now() - 3 * 86400000,
    },
    {
      id: `cierre-${d2}`,
      fechaISO: d2,
      fechaEtiqueta: formatFechaCorta(d2),
      totalVentasBs: 31450,
      cantidadPedidos: 22,
      ticketPromedioBs: 1429.55,
      desgloseMetodos: {
        pago_movil: 16900,
        tarjeta: 10350,
        biopago: 4200,
      },
      platosVendidos: [
        { menuItemId: 'fuerte-pabellon', nombre: 'Pabellón Criollo Tradicional', cantidad: 14, totalBs: 13720 },
        { menuItemId: 'fuerte-asado', nombre: 'Asado Negro en Salsa de Papelón', cantidad: 7, totalBs: 7840 },
        { menuItemId: 'entrada-tequenos', nombre: 'Tequeños de Queso Blanco (6 und.)', cantidad: 10, totalBs: 4800 },
        { menuItemId: 'bebida-papelon', nombre: 'Papelón con Limón Bien Frío', cantidad: 16, totalBs: 3520 },
        { menuItemId: 'postre-golfeado', nombre: 'Golfeado con Queso de Mano', cantidad: 5, totalBs: 1570 },
      ],
      mesasAtendidas: { 1: 3, 2: 3, 3: 4, 4: 3, 5: 3, 6: 2, 7: 2, 8: 1, 10: 1 },
      cerradoEn: Date.now() - 2 * 86400000,
    },
    {
      id: `cierre-${d1}`,
      fechaISO: d1,
      fechaEtiqueta: formatFechaCorta(d1),
      totalVentasBs: 38920,
      cantidadPedidos: 26,
      ticketPromedioBs: 1496.92,
      desgloseMetodos: {
        pago_movil: 21400,
        tarjeta: 12120,
        biopago: 5400,
      },
      platosVendidos: [
        { menuItemId: 'fuerte-pabellon', nombre: 'Pabellón Criollo Tradicional', cantidad: 16, totalBs: 15680 },
        { menuItemId: 'fuerte-asado', nombre: 'Asado Negro en Salsa de Papelón', cantidad: 9, totalBs: 10080 },
        { menuItemId: 'entrada-tequenos', nombre: 'Tequeños de Queso Blanco (6 und.)', cantidad: 12, totalBs: 5760 },
        { menuItemId: 'fuerte-reina', nombre: 'Arepa Reina Pepiada Suprema', cantidad: 7, totalBs: 4480 },
        { menuItemId: 'bebida-cocada', nombre: 'Cocada Cremosa con Canela', cantidad: 10, totalBs: 2920 },
      ],
      mesasAtendidas: { 1: 4, 2: 3, 3: 4, 4: 3, 5: 4, 6: 3, 7: 2, 8: 1, 9: 1, 10: 1 },
      cerradoEn: Date.now() - 86400000,
    },
  ];
}

function buildPedidosEjemplo(): Pedido[] {
  const ahora = Date.now();

  const pPagado1Total = 980 + 480 + 220 * 2;
  const pPagado2Total = 1120 + 640 + 350 + 290;
  const pRevTotal = 640 * 2 + 480 + 220 * 2;
  const pCocinaTotal = 980 + 1120 + 410 + 220 * 2;

  return [
    {
      id: 'ord-demo-pagado-1',
      codigo: 'C360-101',
      mesaNumero: 3,
      items: [
        { menuItemId: 'fuerte-pabellon', nombre: 'Pabellón Criollo Tradicional', precioUnitarioBs: 980, cantidad: 1, nota: 'Sin queso sobre las caraotas' },
        { menuItemId: 'entrada-tequenos', nombre: 'Tequeños de Queso Blanco (6 und.)', precioUnitarioBs: 480, cantidad: 1, nota: '' },
        { menuItemId: 'bebida-papelon', nombre: 'Papelón con Limón Bien Frío', precioUnitarioBs: 220, cantidad: 2, nota: 'Poco hielo' },
      ],
      ...calcularDesgloseIva(pPagado1Total),
      estado: 'pagado',
      metodoPago: 'pago_movil',
      estadoPago: 'confirmado',
      creadoEn: ahora - 95 * 60000,
      aprobadoEn: ahora - 93 * 60000,
      enPreparacionEn: ahora - 91 * 60000,
      listoEn: ahora - 76 * 60000,
      pagadoEn: ahora - 55 * 60000,
    },
    {
      id: 'ord-demo-pagado-2',
      codigo: 'C360-102',
      mesaNumero: 1,
      items: [
        { menuItemId: 'fuerte-asado', nombre: 'Asado Negro en Salsa de Papelón', precioUnitarioBs: 1120, cantidad: 1, nota: 'Salsa aparte' },
        { menuItemId: 'fuerte-reina', nombre: 'Arepa Reina Pepiada Suprema', precioUnitarioBs: 640, cantidad: 1, nota: '' },
        { menuItemId: 'postre-quesillo', nombre: 'Quesillo Artesanal de la Casa', precioUnitarioBs: 350, cantidad: 1, nota: '' },
        { menuItemId: 'bebida-cocada', nombre: 'Cocada Cremosa con Canela', precioUnitarioBs: 290, cantidad: 1, nota: 'Extra canela' },
      ],
      ...calcularDesgloseIva(pPagado2Total),
      estado: 'pagado',
      metodoPago: 'tarjeta',
      estadoPago: 'confirmado',
      creadoEn: ahora - 65 * 60000,
      aprobadoEn: ahora - 64 * 60000,
      enPreparacionEn: ahora - 62 * 60000,
      listoEn: ahora - 46 * 60000,
      pagadoEn: ahora - 28 * 60000,
    },
    {
      id: 'ord-demo-cocina',
      codigo: 'C360-103',
      mesaNumero: 5,
      items: [
        { menuItemId: 'fuerte-pabellon', nombre: 'Pabellón Criollo Tradicional', precioUnitarioBs: 980, cantidad: 1, nota: 'Tajadas bien doradas' },
        { menuItemId: 'fuerte-asado', nombre: 'Asado Negro en Salsa de Papelón', precioUnitarioBs: 1120, cantidad: 1, nota: 'Término medio' },
        { menuItemId: 'entrada-tostones', nombre: 'Tostones Playeros con Queso', precioUnitarioBs: 410, cantidad: 1, nota: 'Sin suero' },
        { menuItemId: 'bebida-papelon', nombre: 'Papelón con Limón Bien Frío', precioUnitarioBs: 220, cantidad: 2, nota: '' },
      ],
      ...calcularDesgloseIva(pCocinaTotal),
      estado: 'en_preparacion',
      estadoPago: 'pendiente',
      creadoEn: ahora - 11 * 60000,
      aprobadoEn: ahora - 9 * 60000,
      enPreparacionEn: ahora - 7 * 60000,
    },
    {
      id: 'ord-demo-rev',
      codigo: 'C360-104',
      mesaNumero: 2,
      items: [
        { menuItemId: 'fuerte-reina', nombre: 'Arepa Reina Pepiada Suprema', precioUnitarioBs: 640, cantidad: 2, nota: 'Una sin cebolla morada' },
        { menuItemId: 'entrada-tequenos', nombre: 'Tequeños de Queso Blanco (6 und.)', precioUnitarioBs: 480, cantidad: 1, nota: 'Guasacaca extra' },
        { menuItemId: 'bebida-papelon', nombre: 'Papelón con Limón Bien Frío', precioUnitarioBs: 220, cantidad: 2, nota: '' },
      ],
      ...calcularDesgloseIva(pRevTotal),
      estado: 'en_revision',
      estadoPago: 'pendiente',
      creadoEn: ahora - 2 * 60000,
    },
  ];
}

export function createInitialState(): RestaurantState {
  return {
    nombreRestaurante: 'Comanda 360',
    fechaJornadaISO: getFechaHoyISO(0),
    jornadaCerrada: false,
    datosPagoMovil: {
      banco: 'Banesco Banco Universal',
      codigoBanco: '0134',
      telefono: '0412-555-3600',
      rif: 'J-50482910-4',
      titular: 'Comanda 360 Gastronomía C.A.',
    },
    menu: MENU_INICIAL,
    mesas: crearMesasIniciales(),
    pedidos: buildPedidosEjemplo(),
    cierres: buildCierresEjemplo(),
    ultimaNotificacion: null,
  };
}

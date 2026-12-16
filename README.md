# Comanda 360 — Gestión

Aplicación web integral para la gestión operativa de un restaurante venezolano en tiempo real desde el navegador, sin backend ni pasarelas externas. Conecta cuatro vistas sincronizadas entre sí mediante `localStorage` y `BroadcastChannel`: **Cliente (QR por mesa)**, **Caja**, **Cocina (pantalla táctil)** y **Resumen del Dueño**.

---

## Stack Tecnológico

- **Frontend:** React 19, TypeScript, Vite
- **Estilos:** Tailwind CSS v4 (`@tailwindcss/vite`), tipografías `Outfit`, `DM Sans` y `JetBrains Mono` (`tabular-nums`)
- **Iconografía y QR Offline:** `lucide-react` y `qrcode` (generación local de códigos QR vectoriales en SVG)
- **Persistencia y Sincronización:** `localStorage` + `BroadcastChannel` (`comanda360_sync_channel`) con respaldo en evento `storage`
- **Moneda y Fiscalidad:** Bolívares (`Bs.`) con formato venezolano (`es-VE`) y desglose automático de **Base Imponible + IVA (16% incluido)**

---

## Vistas y Rutas

| Vista | Ruta | Dispositivo objetivo | Descripción |
| :--- | :--- | :--- | :--- |
| **Cliente** | `/mesa/:numero` | Teléfono móvil y escritorio | Carta digital por código QR (`1` a `10`) para armar pedidos y seguir el estado en vivo. |
| **Caja** | `/caja` (y `/`) | Tablet, teléfono y escritorio | Bandeja de aprobación/rechazo, cobros, control de mesas, QR imprimibles, agotados y cierre del día. |
| **Cocina (KDS)** | `/cocina` | Pantalla táctil horizontal (modo oscuro) | Comandas aprobadas en orden de llegada (FIFO), cronómetro en vivo y avance de preparación. |
| **Resumen del Dueño** | `/resumen` (y `/dueno`) | Escritorio y tablet | Métricas diarias, gráfico de últimos 7 días, platos líderes, rotación de mesas e historial de cierres. |

---

## Funcionalidades por Módulo

### 1. Vista Cliente (`/mesa/:numero`)
- Muestra el número de mesa, zona y carta filtrable por **Entradas**, **Platos Fuertes**, **Postres** y **Bebidas**.
- Permite agregar platos, ajustar cantidades y añadir notas culinarias por plato (por ejemplo: *"sin cebolla"*, *"término medio"*).
- Los platos marcados como **Agotado** se muestran deshabilitados y no pueden agregarse al pedido.
- Presenta en todo momento el total a pagar con su desglose (**Base imponible** + **IVA 16% incluido**).
- Al confirmar, el pedido pasa a estado **En revisión por caja** y muestra el progreso en vivo: `En revisión por caja` → `Enviado a cocina` → `En preparación` → `Listo para entregar` (o el motivo si caja lo rechazó).
- Una vez que el pedido está listo, habilita la selección del método de pago:
  - **Pago Móvil:** muestra banco, código, teléfono, RIF, titular y monto exacto con botones para copiar cada dato.
  - **Tarjeta:** notifica al cliente que el mesonero llevará el punto de venta inalámbrico a la mesa.
  - **Biopago:** indica al cliente acercarse a caja con el código de su orden.
- Indica explícitamente si el pago está **Pendiente por confirmar** o **Confirmado**.

### 2. Vista Caja (`/caja`)
- **Bandeja de Entrantes:** muestra mesa, código, hora, platos, notas y total, con botones **Aprobar y enviar a cocina** y **Rechazar** (exigiendo un motivo).
- **Pedidos Aprobados y Cobro:** muestra órdenes en cocina y alertas prioritarias cuando cocina marca un pedido como **Listo para entregar**, indicando el método elegido por el cliente.
- **Confirmación de Pago:** permite validar o ajustar el método de pago, marcar la orden como pagada y liberar automáticamente la mesa.
- **Salón (10 Mesas) y QR:** estado en vivo de cada mesa (`Libre` / `Ocupada`), acceso rápido **Vista cliente** para demostraciones desde un mismo dispositivo (en la misma pestaña o en nueva pestaña) y modal para **generar e imprimir códigos QR** individuales o de las 10 mesas.
- **Disponibilidad de Carta:** interruptores para marcar o desmarcar platos como **Agotado** en tiempo real.
- **Cierre del Día:** calcula ventas totales, número de pedidos, ticket promedio y desglose por método de pago; el botón **Cerrar día y guardar resumen** archiva la jornada y bloquea nuevos pedidos/cobros hasta abrir una nueva jornada.

### 3. Vista Cocina (`/cocina`)
- Interfaz táctil horizontal en tema oscuro de alto contraste (`#0B1120` / `#1E293B`).
- Cola estricta por orden de llegada (FIFO) únicamente con pedidos aprobados por caja.
- Cronómetro en tiempo real (`MM:SS`) por comanda y notas culinarias resaltadas.
- Botones táctiles amplios: **En preparación** y **Listo para entregar**, enviando aviso inmediato a Caja y a la vista Cliente de la mesa.

### 4. Vista Resumen del Dueño (`/resumen`)
- Tarjetas de indicadores: ventas de hoy, acumulado de últimos 7 días, ticket promedio y estado de jornada.
- Gráfico de barras de ventas de los últimos 7 días (combinando jornadas cerradas y ventas en vivo del día actual).
- Desglose porcentual y monetario por método de pago (`Pago Móvil`, `Tarjeta`, `Biopago`).
- Tablas de **Platos Más Vendidos**, **Mesas con Más Rotación** e **Historial de Días Cerrados**.
- Opción **Restablecer datos demo** para restaurar el estado inicial de prueba.

---

## Reglas de Negocio Implementadas

1. Cada mesa (`1` a `10`) posee su propio código QR apuntando a `/mesa/:numero`.
2. Ningún pedido llega a Cocina hasta ser aprobado explícitamente por Caja.
3. Una mesa ocupada con un pedido activo no puede crear un segundo pedido abierto simultáneamente.
4. Al marcar un pedido como **Listo para entregar** en Cocina, la notificación aparece en vivo en Caja y en la vista Cliente.
5. Una mesa solo vuelve al estado **Libre** cuando Caja confirma el cobro (o cuando Caja rechaza el pedido en revisión).
6. Un plato marcado como **Agotado** no puede ordenarse desde la carta cliente.
7. Cada cambio se persiste inmediatamente en `localStorage` y se sincroniza al instante en otras pestañas abiertas mediante `BroadcastChannel`.

---

## Datos de Ejemplo Precargados

- **10 mesas** distribuidas entre *Salón Principal*, *Terraza*, *Barra Alta* y *Salón Privado*.
- **12 platos venezolanos en 4 categorías** (3 Entradas, 3 Platos Fuertes, 3 Postres y 3 Bebidas), incluyendo 1 bebida inicialmente agotada (*Chicha Criolla Tradicional*) para demostrar el bloqueo de disponibilidad.
- **3 días previos de ventas cerradas** con totales, métodos de pago, platos vendidos y rotación de mesas para poblar los gráficos históricos desde el primer uso.
- **Datos de Pago Móvil** de ejemplo de *Comanda 360*.
- **Pedidos iniciales de demostración:** 2 pedidos pagados hoy, 1 comanda activa en cocina (Mesa 5) y 1 pedido entrante por revisar en caja (Mesa 2), dejando la Mesa 1 libre para probar un flujo completo desde cero.

---

## Estructura del Proyecto

```text
├── index.html
├── metadata.json
├── package.json
├── vite.config.ts
└── src/
    ├── App.tsx                       # Enrutamiento principal (/mesa/:numero, /caja, /cocina, /resumen)
    ├── index.css                     # Configuración de Tailwind CSS v4, tipografías y estilos de impresión QR
    ├── main.tsx                      # Punto de entrada React
    ├── assets/images/                # Fotografías gastronómicas locales
    ├── components/
    │   ├── DishMedia.tsx             # Imágenes de platos con respaldo editorial SVG sin enlaces externos
    │   ├── OperationalHeader.tsx     # Cabecera compartida para Caja, Cocina y Resumen
    │   ├── QrCodeSvg.tsx             # Generador vectorial SVG local de códigos QR
    │   └── QrPrintModal.tsx          # Modal y hoja imprimible (@media print) para QR de mesas
    ├── data/
    │   └── seedData.ts               # Datos semilla (menú, mesas, Pago Móvil, cierres y pedidos demo)
    ├── store/
    │   └── restaurantStore.ts        # Estado global en localStorage + BroadcastChannel y reglas de negocio
    ├── types/
    │   └── restaurant.ts             # Tipos TypeScript del dominio
    ├── utils/
    │   └── formatters.ts             # Formato de bolívares (Bs.), desglose IVA 16%, fechas y cronómetro
    └── views/
        ├── CajaView.tsx              # Vista operativa de Caja, QR y cierre del día
        ├── ClienteView.tsx           # Vista Cliente por mesa (/mesa/:numero)
        ├── CocinaView.tsx            # Pantalla táctil KDS de Cocina
        └── ResumenView.tsx           # Panel analítico del Dueño
```

---

## Instalación y Uso Local

### Requisitos previos
- Node.js 18 o superior

### Comandos disponibles

```bash
# Instalar dependencias
npm install

# Iniciar servidor de desarrollo en el puerto 3000
npm run dev

# Verificar tipos de TypeScript
npm run lint

# Generar compilación de producción
npm run build
```

### Cómo probar el flujo completo en vivo
1. Abre `/caja` en una pestaña del navegador y `/cocina` en una segunda pestaña.
2. En **Caja**, haz clic en el ícono de enlace externo junto a **Mesa 1** (o abre `/mesa/1` en una tercera pestaña).
3. Agrega platos en `/mesa/1`, escribe una nota culinaria y pulsa **Confirmar pedido**.
4. En **Caja**, aprueba el pedido entrante desde la **Bandeja de Entrantes**.
5. En **Cocina**, pulsa **En preparación** y luego **Listo para entregar**.
6. Observa la actualización en vivo tanto en **Caja** como en `/mesa/1`, selecciona un método de pago desde la vista Cliente y finaliza con **Cobrar y liberar mesa** en **Caja**.
7. Consulta el impacto inmediato en **Resumen del Dueño** (`/resumen`) o ejecuta **Cerrar día y guardar resumen** desde **Caja**.

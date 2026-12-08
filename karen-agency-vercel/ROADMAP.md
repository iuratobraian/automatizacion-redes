# Karen Studio — plan de evolución a gestor de marketing profesional

## Estado actual

- El dominio de producción `karen-agency-vercel.vercel.app` responde por HTTPS con certificado válido desde la verificación del servidor del 4 de diciembre de 2026. Si un móvil muestra una alerta, confirmar primero la URL exacta, ya que los dominios únicos de deployment pueden pedir autenticación de Vercel.
- El panel cliente ahora tiene navegación a sus secciones, un aviso de integridad de datos y reintento cuando falla la carga.
- El panel admin ahora tiene resumen de cartera, búsqueda multi-cuenta, métricas y registro de publicaciones por cuenta, estado vacío guiado y selección persistida durante la sesión.
- Las cifras actuales son registros internos o datos de demostración; no provienen de Meta. El estado de navegador local tampoco equivale a conexión oficial de Instagram.
- La API de producción no tiene variables de entorno configuradas: faltan almacenamiento persistente y credenciales admin/Meta. Los datos demo quedan desactivados por defecto y las escrituras fallan con un error explícito hasta que exista almacenamiento durable.
- El proyecto Vercel mantiene autenticación para dominios de despliegue que no sean dominios personalizados. Antes de anunciar el portal, definir el dominio público de Karen Studio y dejar las vistas previas protegidas.
- El portal público de Vercel y la copia que sirve el puente local (`../public/agency`) son dos versiones distintas; cualquier función nueva debe consolidarse en una sola fuente.

## Trabajo aplicado en esta iteración

- Admin local y Vercel usan sesiones temporales con secretos explícitos y límite de intentos.
- Las escrituras locales usan lock y reemplazo atómico; las escrituras de Vercel fallan si KV no confirma el cambio.
- Los archivos locales requieren token de cliente o sesión admin.
- La fábrica local y la pública están sincronizadas.
- La cola persistente `.agent/automation-jobs.json` recupera publicaciones, rondas DM y Drive Sync después de reinicios.
- Las publicaciones guardan intentos, errores, estado y próxima reejecución.
- El puente expone el estado de bots y trabajos en `/api/agency/bridge/status`.

## Fase 0 — acceso, datos y despliegues

1. Definir el dominio estable de la agencia y separar acceso de producción del acceso a previews.
2. Corregir la integración Git/Vercel para construir desde `karen-agency-vercel`; los despliegues no deben depender de archivos locales sin commit.
3. Provisionar o conectar almacenamiento persistente (KV/Redis o base gestionada) con copias de seguridad y restauración comprobable.
4. Cargar `ADMIN_PASSWORD` y `ADMIN_SESSION_SECRET` en Vercel y en el puente local; las sesiones ya tienen expiración y límite de intentos.
5. Retirar cuentas demo de producción y cargar cada cliente real mediante invitación individual.

**Criterio de salida:** un visitante puede abrir el dominio público; las previews siguen privadas; el admin puede ingresar; clientes y publicaciones sobreviven a un nuevo despliegue y pueden restaurarse desde una copia.

## Fase 1 — experiencia y navegación

1. Unificar el sistema visual de portal, panel cliente y centro de mando: jerarquía, espaciado, color, estados y controles accesibles.
2. Añadir búsqueda y filtros de clientes, navegación por secciones y una vista inicial con tareas prioritarias.
3. Completar estados de carga, error, vacío y éxito en formularios, subidas y acciones admin.
4. Revisar diseño responsive en móvil, tablet y escritorio, incluyendo teclado y movimiento reducido.

**Criterio de salida:** las tareas habituales se pueden completar sin instrucciones externas y sin perder contexto ante errores de red.

## Fase 2 — flujo editorial y calendario

1. Centralizar ideas, solicitudes, archivos, borradores y publicaciones en un flujo con estados claros.
2. Añadir calendario editorial con programación, zona horaria, canal y responsable.
3. Crear aprobación del cliente con comentarios y versiones antes de publicar.
4. Registrar cada acción y resultado, con reintentos seguros para fallos de automatización.

**Criterio de salida:** una pieza puede seguirse desde la solicitud hasta su publicación, con aprobaciones e historial visibles.

## Fase 3 — resultados y reporting

1. Separar métricas reales de valores ingresados manualmente y mostrar su fuente y fecha de actualización.
2. Medir alcance, interacción, crecimiento, publicaciones y objetivos por período y canal.
3. Preparar reportes compartibles para el cliente y exportación mensual.

**Criterio de salida:** cada cifra del panel tiene fuente, período y contexto; el reporte mensual se genera desde los datos del cliente.

## Fase 4 — automatización e integraciones

1. Crear/configurar una app de Meta y el flujo de autorización por cuenta profesional, guardando tokens del lado del servidor.
2. Solicitar permisos adecuados para publicar, consultar insights, responder comentarios y gestionar mensajes; completar revisión de Meta cuando corresponda.
3. Registrar eventos/webhooks con idempotencia para que posts, DMs y comentarios solo cuenten como respondidos tras confirmación de Meta.
4. La cola persistente ya cubre renders HyperFrames; queda añadir cancelación desde el panel y una vista de progreso para el operador.
5. Añadir monitoreo de disponibilidad y alertas para desconexiones, publicaciones fallidas y vencimiento de credenciales.

**Criterio de salida:** cada automatización se puede inspeccionar, detener y recuperar sin duplicar publicaciones ni mezclar datos entre clientes.

## Fase 5 — operación comercial

1. Estandarizar alta de clientes, planes, límites, pagos y cambios de suscripción.
2. Definir roles y permisos para administración, equipo creativo y cliente.
3. Añadir políticas de privacidad, retención y eliminación de archivos y datos.

**Criterio de salida:** el equipo puede incorporar clientes y colaboradores sin compartir credenciales ni operar fuera del gestor.

## Orden recomendado

Resolver la Fase 0 antes de ampliar automatizaciones o sumar clientes; luego completar Fases 1 y 2. Las métricas y automatizaciones deben crecer sobre almacenamiento persistente, permisos claros y un flujo editorial auditable.

---
screen: acceso-local
title: Acceso local y administración
summary: Ingreso con cuenta personal o con el administrador local, contraseña temporal, sistema local, importación y respaldos.
video:
reviewed: 2026-12-16
related: [usuarios, procedencia, personal]
---

# Acceso local y administración

## Para qué sirve

Explica cómo se ingresa al backoffice, en el servidor de staging con una cuenta personal o en la computadora local con
el administrador temporal, cómo se cambia la contraseña y cómo se pone en marcha el sistema local (credenciales, datos
y respaldos). Quien solo usa el backoffice necesita los pasos de "Ingresar con tu cuenta" y "Cambiar la contraseña".

## Conceptos

**Cuenta personal**: en el servidor de staging cada persona ingresa con su email y su contraseña. Las cuentas las crea
un administrador en **Administración › Usuarios** (ver Usuarios); no hay registro abierto.

**Contraseña temporal**: la genera el sistema al crear la cuenta o al restablecer la contraseña, y el administrador la
entrega por un canal privado. Sirve solo para el primer ingreso: antes de abrir el backoffice se pide elegir una propia.

**Sistema local**: tres piezas que corren solo en esta computadora (dirección `127.0.0.1`, no accesibles desde la red):

| Pieza | Dónde | Qué hace |
| --- | --- | --- |
| Base de datos privada | PostgreSQL en Docker, proyecto `agro-operations-local`, puerto 5433 | Guarda los datos reales. Persiste entre reinicios. |
| API protegida | `http://127.0.0.1:5081` (o el siguiente puerto libre hasta 5099) | Atiende al backoffice; exige sesión. |
| Vista web | `http://127.0.0.1:3200/backoffice` (o el siguiente puerto libre hasta 3299) | El backoffice. En `/` hay una demostración con datos inventados que nunca usa la base privada. |

**Administrador local temporal**: un único usuario de desarrollo para ingresar en la computadora local, con una sola
contraseña. Solo funciona en modo desarrollo y en esta computadora; en el servidor se usan cuentas personales. No es el personal de la empresa (ver Personal).

**Credenciales**: se generan solas la primera vez y se guardan protegidas para el usuario de Windows que las creó
(DPAPI) en `.local/backoffice-credentials.json`, dentro de la carpeta del repositorio e ignoradas por git.

**Sesión**: dura ocho horas. Hay un límite de intentos de ingreso. Cerrar sesión la termina en el acto.

**Respaldos**: copias completas de la base privada en `.local/backups/`, con un nombre que indica el momento, por
ejemplo `before-011-012.dump` (antes de aplicar las migraciones 011 y 012).

## Cómo se hace

**Ingresar con tu cuenta (servidor de staging)**

1. Abre la dirección del backoffice que te dio el administrador.
2. Escribe tu **Email** y tu **Contraseña** y pulsa **Ingresar al backoffice**. El backoffice se abre en
   **Órdenes de trabajo**.
3. Si es tu primer ingreso o te restablecieron la contraseña, se abre "Cambia tu contraseña temporal": escribe la
   **Contraseña temporal**, la **Contraseña nueva** y repítela, y pulsa **Cambiar y entrar**. La nueva necesita al
   menos 12 caracteres, con mayúsculas, minúsculas y un número, y debe ser distinta de la temporal.
4. Arriba a la derecha ves tu nombre y tu rol (Administrador o Ingeniero).

**Cambiar la contraseña**

1. Abre el menú de tu usuario (arriba a la derecha) y elige **Mi cuenta**.
2. En **Cambiar contraseña**, escribe la actual, la nueva y repítela, y pulsa **Cambiar contraseña**.

**Si olvidaste la contraseña**

1. Pídele a un administrador que la restablezca en **Administración › Usuarios**. Te entregará una contraseña
   temporal nueva; al ingresar con ella, elige una propia.

**Iniciar el sistema local**

1. Ejecuta `C:\shortcuts\run-agro-operations-local.bat` (o el acceso directo del menú Inicio). Es el único lanzador.
2. El lanzador ejecuta `tools/start-local.ps1`, que inicia Docker Desktop si hace falta, levanta la base de datos,
   aplica solo las migraciones que faltan, abre la API en su propia ventana, inicia la vista web y abre el
   backoffice en el navegador.
3. Deja abierta la ventana de la API mientras trabajas.

**Ingresar en el sistema local**

1. Si no conoces la contraseña, abre PowerShell **como el mismo usuario de Windows** y ejecuta en forma interactiva
   `tools/show-backoffice-login.ps1`. Muestra el usuario y la contraseña en pantalla.
2. Escribe la contraseña en **Contraseña local** y pulsa **Ingresar al backoffice**. El backoffice se abre en
   **Órdenes de trabajo**.
3. Para salir, abre el menú de tu usuario (arriba a la derecha) y pulsa **Cerrar sesión**. Al volver a ingresar, se
   abre otra vez en Órdenes de trabajo.

**Moverse por el menú lateral**

1. Arriba del menú están las secciones de uso diario: **Órdenes de trabajo**, **Buscar lote**, **Cuaderno de campo**,
   **Clientes** e **Insumos**. Debajo, los grupos **Catálogos** (con **Proveedores** y **Contratistas** primero),
   **Planificación** (con **Comparación de presupuestos** primero), **Auditoría**, **Administración** y
   **Documentación**. **Cuaderno de campo** se abre en su
   propia página, /cuaderno; para volver usa **Volver al sistema**.
2. Pulsa el nombre de un grupo para abrirlo o cerrarlo. Al abrir uno se cierran los demás; puedes cerrar todos, también
   el que contiene la sección abierta.
3. Para ganar espacio, pulsa **Contraer menú** (el botón junto a la marca): el menú queda como una columna de íconos.
   Al pasar el puntero sobre un ícono se ve su nombre. Un ícono de grupo abre la lista de sus secciones; Escape o un
   clic afuera la cierran. **Expandir menú** lo vuelve a mostrar completo.
4. El navegador recuerda si el menú está contraído y qué grupo dejaste abierto.
5. En el celular o la tablet la barra de arriba tiene el botón **Abrir menú** (las tres rayas, a la izquierda), la
   marca y, a la derecha, los íconos de ayuda, tema y tu usuario. El botón abre el menú como un panel desde la
   izquierda: elige una sección y el panel se cierra. Para cerrarlo sin elegir toca **Cerrar menú**, toca afuera del
   panel o pulsa Escape.

**Hacer un respaldo antes de un cambio de esquema**

1. Con el sistema en marcha y desde la carpeta del repositorio, genera el respaldo dentro del contenedor:
   `docker compose -p agro-operations-local -f compose.yaml exec -T postgres pg_dump -U agro_dev -d agro_operations -Fc -f /tmp/respaldo.dump`
2. Cópialo a `.local/backups/`:
   `docker compose -p agro-operations-local -f compose.yaml cp postgres:/tmp/respaldo.dump .local/backups/before-<migración>.dump`
3. Comprueba que el archivo existe y no está vacío antes de aplicar la migración.

**Importar datos de la planilla**

1. Con el sistema en marcha, ejecuta `tools/import-workbook.ps1 -Workbook <ruta> -DryRun` y revisa los conteos.
2. Ejecuta sin `-DryRun` para importar (ver Procedencia).

## Reglas y validaciones

| Situación | Mensaje |
| --- | --- |
| Email o contraseña incorrectos (staging) | Email o contraseña incorrectos. |
| Contraseña local incorrecta | Contraseña incorrecta. Inténtalo de nuevo. |
| Demasiados intentos de ingreso seguidos | Demasiados intentos. Espera un minuto e inténtalo de nuevo. |
| La contraseña nueva no cumple la política | Al menos 12 caracteres, con mayúsculas, minúsculas y un número. |
| Las dos contraseñas nuevas no coinciden | Las contraseñas nuevas no coinciden. |
| La nueva es igual a la actual | La nueva contraseña debe ser distinta de la actual. |
| La contraseña actual no es la correcta | La contraseña actual no es correcta. |
| Falta cambiar la contraseña temporal | Se abre la pantalla "Cambia tu contraseña temporal". |
| La sesión venció o se cerró | Vuelve la pantalla de ingreso con "Tu sesión venció. Ingresa de nuevo."; al ingresar se abre la misma pantalla. |
| La API no está corriendo | La API privada no responde. Inicia el servidor local. |
| El token de seguridad no coincide | No se pudo validar la solicitud. Actualiza la sesión. |
| Otro programa usa el puerto 3200 o 5081 | No es un error: el lanzador avisa "El puerto ... está ocupado por otra aplicación" y usa el siguiente libre. Los puertos elegidos quedan en `.local/local-ports.json`. |

- Nunca copies la contraseña en chats, tickets, capturas ni registros; `show-backoffice-login.ps1` se ejecuta solo en
  forma interactiva y se niega si su salida se redirige.
- El lanzador nunca borra ni reinicia datos: si la base existe sin credenciales o con un esquema incompleto, se detiene
  con un error en lugar de resetear.
- No hay borrado de datos desde el backoffice. Restaurar un respaldo reemplaza la base completa: es una acción
  destructiva y requiere una decisión explícita.
- El administrador local temporal es solo para desarrollo local; nunca se habilita en un servidor público. En el
  servidor de staging se ingresa solo con cuentas personales.
- El mensaje de ingreso fallido es el mismo para un email desconocido y para una contraseña equivocada.

## Preguntas abiertas

Ninguna por ahora. Las invitaciones por email llegarán cuando exista un dominio de correo verificado
(`docs/identity-contract.md`).

## Notas técnicas

- Requisitos de la API: `ASPNETCORE_ENVIRONMENT=Development`, `AGRO_LOCAL_ADMIN_EMAIL`, `AGRO_LOCAL_ADMIN_PASSWORD` (24
  caracteres o más) y `AGRO_LOCAL_DATABASE` apuntando a un PostgreSQL en `127.0.0.1`; los arma
  `tools/start-backoffice-api.ps1`.
- Modo de ingreso: `GET /api/v1/session/options` responde `accounts` (email y contraseña) o `local-admin` (solo la
  contraseña local); la pantalla de ingreso se arma según eso.
- Sesión: `POST /api/v1/session` (email y contraseña), `GET /api/v1/session` (identidad, rol, `mustChangePassword` y
  token CSRF), `POST /api/v1/session/logout` y `POST /api/v1/session/password` (con `X-Agro-CSRF`). Mientras falte
  cambiar la contraseña temporal, la API responde 403 "Password change required" a todo lo demás. Cookie HttpOnly, SameSite=Strict, ocho horas. Las claves de
  protección de datos viven en `.local/keys`.
- Toda escritura requiere la cabecera `X-Agro-CSRF`; sin sesión, la API responde 401.
- Las migraciones se aplican en orden (`001`, `003` en adelante), solo las que faltan, enviadas a `psql` como UTF-8 para
  conservar los acentos.
- Servidor de staging (Railway): el servicio web (`web/Dockerfile`) habilita el backoffice con `AGRO_BACKOFFICE=1` y
  envía `/api/v1` a la API por la red privada (`AGRO_API_URL`); la demostración de `/` no existe ahí. La cookie de
  sesión es HttpOnly, Secure y SameSite=Strict, a través del mismo origen.
- Contratos: `docs/local-access-contract.md`, `docs/local-preview-contract.md`, `docs/platform-contract.md`.

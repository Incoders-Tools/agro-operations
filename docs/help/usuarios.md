---
screen: usuarios
title: Usuarios
summary: Cuentas personales para ingresar al backoffice; el administrador las crea, les asigna un rol y restablece contraseñas.
video:
reviewed: 2026-12-17
related: [acceso-local, personal, ingresar]
---

# Usuarios

## Para qué sirve

Da acceso al backoffice a cada persona con su propia cuenta: email y contraseña. Solo una cuenta con rol
**Administrador** ve esta pantalla. Desde aquí se crean las cuentas, se cambia su nombre o rol, se desactivan y se
restablece la contraseña de quien la olvidó.

Una cuenta **no es** una persona del Personal: el Personal es quien aparece en las órdenes de trabajo; la cuenta es
quien ingresa. Una cuenta puede vincularse con su persona del Personal.

## Conceptos

| Campo | Significado y reglas |
| --- | --- |
| Email | Obligatorio y único. Es el usuario para ingresar; no se cambia después de crear la cuenta. Un texto, un único `@` y un dominio con al menos un punto que termina en dos o más letras, sin espacios (por ejemplo `nombre@empresa.com.ar`). |
| Nombre | Obligatorio. Se muestra arriba a la derecha, en el menú de la cuenta. |
| Rol | **Administrador** (gestiona las cuentas y usa todo el backoffice) o **Ingeniero** (usa el backoffice, sin esta pantalla). |
| Persona del Personal | Opcional. Vincula la cuenta con su persona del Personal. |
| Activa | Solo al editar. Una cuenta inactiva no puede ingresar. Las cuentas no se borran: se desactivan. |

**Contraseña temporal**: el sistema la genera al crear la cuenta y al restablecer la contraseña. Se muestra **una sola
vez**, en un cuadro con el botón **Copiar**. Al cerrar el cuadro ya no se puede volver a ver; si se pierde, se
restablece otra vez.

**Primer ingreso**: con la contraseña temporal, la persona ve solo la pantalla "Cambia tu contraseña temporal" y no
entra al backoffice hasta elegir una propia.

**Al menos un administrador**: siempre debe quedar una cuenta activa con rol Administrador.

## Cómo se hace

**Abrir la pantalla**

1. En el menú lateral, abre el grupo **Administración** y elige **Usuarios**. Si no lo ves, tu cuenta no es de
   administrador.

**Crear una cuenta**

1. Completa el formulario "Nueva cuenta": email, nombre, rol y, si corresponde, la persona del Personal.
2. Pulsa **Crear cuenta**.
3. Se abre el cuadro con la contraseña temporal. Pulsa **Copiar** y entrégasela a la persona por un canal privado.
4. Pulsa **Listo** para cerrar el cuadro.

**Buscar una cuenta**

1. Escribe en **Buscar** parte del nombre o del email.
2. Acota con **Rol** y **Activa** si hace falta.

**Cambiar el nombre, el rol o la persona vinculada**

1. Pulsa **Editar** en la cuenta.
2. Cambia los datos y pulsa **Guardar cambios**.

**Desactivar una cuenta**

1. Pulsa **Editar** en la cuenta.
2. Desmarca **Activa** y guarda. La persona ya no puede ingresar.

**Restablecer la contraseña**

1. Pulsa **Editar** en la cuenta y luego **Restablecer contraseña**.
2. Confirma. Se genera una contraseña temporal nueva, las sesiones abiertas de esa cuenta se cierran y se muestra el
   cuadro con la contraseña, como al crearla.

## Reglas y validaciones

Mientras escribes un email, el formulario avisa si el formato no es válido; el aviso se va cuando el email queda bien.
Si al guardar aparece "Revisa el campo marcado antes de guardar." (o "Revisa los N campos marcados..."), el aviso se ve
debajo de la barra del formulario y puedes cerrarlo con la × ("Cerrar aviso"): se borran el aviso y los mensajes de los campos, y lo que escribiste queda como
estaba.

| Situación | Mensaje |
| --- | --- |
| Email vacío | Indica el email. |
| Email inválido (se muestra mientras escribes) | Escribe un email válido, por ejemplo nombre@empresa.com.ar. |
| Email ya usado por otra cuenta | Ya existe una cuenta con ese email. |
| Nombre vacío | Indica el nombre. |
| Se quitaría el último administrador activo | Debe quedar al menos un administrador activo. |
| Otra persona guardó antes | Otra persona modificó este registro. Actualiza antes de guardar. |
| Una cuenta que no es de administrador intenta usar la pantalla | Solo un administrador puede gestionar usuarios. |

- Nunca copies una contraseña en chats públicos, tickets, capturas ni registros. El sistema no la guarda a la vista:
  solo la muestra una vez.
- La persona debe cambiar la contraseña temporal al ingresar; la nueva necesita al menos 12 caracteres, con
  mayúsculas, minúsculas y un número.

## Preguntas abiertas

Ninguna por ahora. Las invitaciones por email llegarán cuando exista un dominio de correo verificado.

## Notas técnicas

- Rutas (solo rol `administrador`; si no, 403 "Administrator role required"): `GET /accounts`, `POST /accounts`
  (devuelve la cuenta y `temporaryPassword`), `PUT /accounts/{id}` con `revision`,
  `POST /accounts/{id}/reset-password` con `revision` (devuelve `temporaryPassword`). Escrituras con `X-Agro-CSRF`.
- En el modo de administrador local (desarrollo) estas rutas responden 404 y la pantalla no aparece.
- La contraseña temporal no se guarda en el estado de la pantalla después de cerrar el cuadro ni se escribe en registros.
- Pantalla: `web/app/backoffice/users.jsx`; cuerpos de las solicitudes y filtros en `accounts.mjs`. Contrato de identidad:
  `docs/identity-contract.md`.

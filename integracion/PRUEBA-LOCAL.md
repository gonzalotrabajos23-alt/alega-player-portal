# Prueba local del Ordenador Central

Esta guía permite ejecutar el cargador de la rama de integración en tu propio ordenador. **No tienes que enviarme el HTML original**: el archivo se selecciona directamente desde el navegador y permanece en tu equipo.

## 1. Descargar la rama de integración

Abre este enlace y descarga el ZIP:

https://github.com/gonzalotrabajos23-alt/alega-player-portal/archive/refs/heads/integracion-ordenador-central.zip

Descomprime el ZIP en una carpeta fácil de localizar. Dentro encontrarás la carpeta `alega-player-portal-integracion-ordenador-central`.

## 2. Abrir el servidor local

En Windows:

1. Abre la carpeta descomprimida.
2. Entra en esa carpeta (la que contiene `index.html`).
3. Haz clic en la barra de direcciones del Explorador, escribe `powershell` y pulsa Enter.
4. En la ventana que se abre, ejecuta:

```powershell
py -m http.server 8000
```

Si Windows indica que `py` no existe, prueba:

```powershell
python -m http.server 8000
```

No cierres esa ventana mientras uses el cargador.

## 3. Abrir el cargador

En el navegador, abre:

http://localhost:8000/integracion/cargar-ordenador-central.html

Pulsa **Seleccionar archivo**, elige la copia HTML descargada del Artifact original y pulsa **Cargar ordenador central**. El cargador incorpora los adaptadores de esta rama y mantiene el archivo original sin modificar.

Inicia sesión con tu cuenta de preparador.

## 4. Primera comprobación: solo lectura

En esta primera sesión:

- Comprueba que aparece el ordenador central.
- Comprueba que carga la lista de jugadores, ejercicios, hojas y modelos.
- Abre el panel **Alega Player · Registros** y comprueba si permite consultar la información.
- Comprueba que no aparecen errores de carga o de conexión.

**Todavía no pulses Guardar, Borrar, Asignar sesión ni Sincronizar bienestar.** El acceso está conectado al proyecto Supabase existente y esas acciones pueden escribir datos reales. Primero confirmaremos que la lectura y la interfaz funcionan.

## 5. Qué información devolver

No me envíes el HTML ni contraseñas, tokens, claves o datos personales. Envíame solo:

- El texto exacto que aparezca en el estado del cargador o del botón de asignación.
- Si el ordenador central abre correctamente.
- Si aparecen las listas y el panel de registros.
- Una captura de pantalla, ocultando nombres de jugadores y cualquier dato personal, si hay un error visual.

Con eso podré corregir la integración sin acceder a tu archivo original.

## Seguridad y alcance

- Usa únicamente tu Artifact original, no HTML de terceros.
- El cargador se sirve desde `localhost`; no publiques el HTML original en GitHub ni en otra web.
- La autenticación utiliza la clave publicable del proyecto y las políticas RLS de Supabase. Nunca se utiliza ni se debe introducir una clave `service_role`.
- Esta prueba inicial no modifica la base de datos. La asignación y el registro de ejecución se harán después, con un jugador de pruebas identificado y un procedimiento controlado.
- Para detener el servidor local, vuelve a la ventana de PowerShell y pulsa Ctrl+C.

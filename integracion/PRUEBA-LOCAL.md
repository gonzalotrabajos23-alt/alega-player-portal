# Prueba local del Ordenador Central

Esta guía permite ejecutar el cargador de la rama de integración en tu propio ordenador. **No tienes que enviarme el HTML original**: el archivo se selecciona directamente desde el navegador y permanece en tu equipo.

## 1. Descargar la rama de integración

Descarga el ZIP actualizado:

https://github.com/gonzalotrabajos23-alt/alega-player-portal/archive/refs/heads/integracion-ordenador-central.zip

Descomprímelo en una carpeta fácil de localizar.

## 2. Iniciar la prueba con doble clic

Dentro de la carpeta descomprimida, haz doble clic en **INICIAR-PRUEBA.bat**.

Se abrirá una ventana negra. Debe mostrar **«Servidor activo en http://localhost:8000»** y abrir el navegador automáticamente. Deja la ventana negra abierta mientras haces la prueba.

Este método utiliza Windows PowerShell; no necesita Python ni instalar programas adicionales. Si aparece otro error, envíame una captura.

## 3. Cargar tu ordenador central

En el navegador, en el cargador:

1. Pulsa **Seleccionar archivo**.
2. Elige el archivo HTML original descargado de tu Artifact de Claude.
3. Pulsa **Cargar ordenador central**.
4. Inicia sesión con tu cuenta de preparador.

El HTML original permanece en tu ordenador y no se modifica ni se envía a GitHub.

## 4. Primera comprobación: solo lectura

Comprueba si:
- Se abre el ordenador central.
- Aparecen jugadores, ejercicios, hojas y modelos.
- Puedes abrir el panel **Alega Player · Registros**.

**No pulses Guardar, Borrar, Asignar sesión ni Sincronizar bienestar todavía.** La conexión utiliza el proyecto Supabase existente y esas acciones podrían modificar datos reales.

## 5. Qué decirme

Dime simplemente si se ha abierto y qué listas aparecen. Si hay un error, copia el mensaje o envía una captura ocultando nombres y datos personales.

No me envíes el HTML, contraseñas, tokens ni claves.

Para detener el servidor, cierra la ventana negra o pulsa Ctrl+C en ella.

# Prueba manual de las pestañas Entrenamientos y Carga

Esta prueba se realiza en local, sin desplegar cambios a producción. La rama contiene también la integración del Ordenador Central.

## Preparación
1. Descarga el ZIP de la rama `feature/player-entrenamientos-carga`.
2. Extráelo en una carpeta nueva, sin sobrescribir la carpeta de pruebas anterior.
3. Ejecuta `INICIAR-PRUEBA.bat` y deja abierta la ventana de PowerShell.
4. El navegador abrirá el cargador del Ordenador Central. Para probar el Player, abre otra pestaña en `http://localhost:8000/index.html`.

## Comprobación como jugador
1. Inicia sesión con la cuenta ficticia de pruebas ya creada.
2. En **Entrenamientos**, comprueba que aparecen las tareas y que se puede desplegar una.
3. En **Carga**, comprueba que el selector solo incluye ejercicios con series marcadas como realizadas.
4. Selecciona un ejercicio y comprueba los dos gráficos y la tabla de historial.
5. Cambia entre 4 semanas, 3 meses, 6 meses y todo el historial.
6. Vuelve a **Entrenamientos** y comprueba que la navegación conserva la sesión.

## Qué debe considerarse correcto
- Solo se contabilizan series con `realizado === true`.
- El gráfico de peso por sesión representa el mayor kg registrado en una serie completada de cada sesión; no se presenta como 1RM.
- La evolución individual muestra los kg de cada serie completada.
- La tabla muestra fecha, entrenamiento, serie, kg, repeticiones y RIR.
- Un ejercicio sin kilos registrados puede aparecer en el historial, pero no genera puntos en los gráficos de kg.
- Si no hay series completadas, la pestaña Carga muestra un estado vacío explicativo.

## Fotografías y vídeos
La interfaz busca los campos `foto` y `v` del catálogo de ejercicios. En la última inspección, los siete documentos de ejercicios existentes tenían ambos campos vacíos. Por tanto, la visualización multimedia requiere que se añada contenido al catálogo antes de poder comprobarla con material real.

## Límites de la prueba
- No uses cuentas ni fichas de jugadores reales.
- No asignes tareas nuevas ni guardes ejecuciones durante esta comprobación visual.
- No borres la ficha, cuenta o tarea ficticia existente.
- No fusiones el PR ni despliegues a Render. Esta prueba solo valida la copia local.

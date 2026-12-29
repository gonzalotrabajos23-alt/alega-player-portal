(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const SVG_NS = "http://www.w3.org/2000/svg";

  function normalizarNombre(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("es");
  }

  function numero(value) {
    if (value === null || value === undefined || String(value).trim() === "") return null;
    const parsed = Number(String(value).trim().replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }

  function fechaValor(value) {
    if (!value) return null;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(value))
      ? new Date(String(value) + "T12:00:00")
      : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function fechaTexto(value) {
    const date = fechaValor(value);
    return date ? date.toLocaleDateString("es-ES") : "Fecha no disponible";
  }

  function construirHistorial(tareas, registros) {
    const tareasPorId = new Map((tareas || []).map(task => [task.id, task]));
    const ejercicios = new Map();

    (registros || []).forEach(registro => {
      const tarea = tareasPorId.get(registro.tarea_id);
      if (!tarea || !Array.isArray(registro.series)) return;

      const plan = Array.isArray(registro.plan)
        ? registro.plan
        : (Array.isArray(tarea.ejercicios) ? tarea.ejercicios : []);

      registro.series.forEach(serie => {
        if (serie.realizado !== true) return;
        const ejercicioPlan = plan[Number(serie.orden)] || null;
        const nombre = String(serie.ejercicio || ejercicioPlan?.ejercicio || "").trim();
        if (!nombre) return;

        const key = normalizarNombre(nombre);
        if (!key) return;
        if (!ejercicios.has(key)) ejercicios.set(key, { key, nombre, series: [], sesiones: [] });
        const item = ejercicios.get(key);
        const fecha = tarea.fecha || registro.completado_en || registro.updated_at || "";
        const kg = numero(serie.kg);
        const reps = numero(serie.reps);
        const rir = numero(serie.rir);
        item.series.push({
          tareaId: tarea.id,
          fecha,
          fechaMs: fechaValor(fecha)?.getTime() ?? 0,
          sesion: tarea.nombre || "Entrenamiento",
          numeroSerie: Number(serie.serie) || 0,
          kg,
          reps,
          rir,
          volumen: kg !== null && reps !== null ? kg * reps : null
        });
      });
    });

    return Array.from(ejercicios.values()).map(item => {
      const sesiones = new Map();
      item.series.forEach(serie => {
        const key = serie.tareaId || (serie.fecha + "|" + serie.sesion);
        if (!sesiones.has(key)) sesiones.set(key, {
          tareaId: serie.tareaId,
          fecha: serie.fecha,
          fechaMs: serie.fechaMs,
          nombre: serie.sesion,
          maxKg: null,
          volumen: 0,
          seriesConCarga: 0,
          numeroSeriesRealizadas: 0
        });
        const sesion = sesiones.get(key);
        sesion.numeroSeriesRealizadas += 1;
        if (serie.kg !== null) {
          sesion.maxKg = sesion.maxKg === null ? serie.kg : Math.max(sesion.maxKg, serie.kg);
          sesion.seriesConCarga += 1;
        }
        if (serie.volumen !== null) sesion.volumen += serie.volumen;
      });
      item.series.sort((a, b) => a.fechaMs - b.fechaMs || a.numeroSerie - b.numeroSerie);
      item.sesiones = Array.from(sesiones.values()).sort((a, b) => a.fechaMs - b.fechaMs);
      return item;
    }).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }

  function urlHttps(value) {
    if (typeof value !== "string" || !value.trim()) return null;
    try {
      const url = new URL(value.trim());
      return url.protocol === "https:" ? url : null;
    } catch {
      return null;
    }
  }

  function videoDestino(value) {
    const url = urlHttps(value);
    if (!url) return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");

    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      return id ? { tipo: "embed", url: "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(id) } : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      const id = url.searchParams.get("v") || url.pathname.match(/^\/embed\/([^/]+)/)?.[1] || url.pathname.match(/^\/shorts\/([^/]+)/)?.[1];
      return id ? { tipo: "embed", url: "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(id) } : null;
    }
    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const id = url.pathname.match(/\/(?:video\/)?(\d+)/)?.[1];
      return id ? { tipo: "embed", url: "https://player.vimeo.com/video/" + encodeURIComponent(id) } : null;
    }
    if (/\.(mp4|m4v|webm|ogv|ogg)$/i.test(url.pathname)) return { tipo: "archivo", url: url.href };
    return { tipo: "enlace", url: url.href };
  }

  function renderMedia(catalogo, nombre, contenedor) {
    if (!catalogo || !contenedor) return;
    const figure = document.createElement("figure");
    figure.className = "exercise-media";
    let hayContenido = false;

    const foto = catalogo.foto;
    let fotoUrl = null;
    if (typeof foto === "string" && /^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(foto)) fotoUrl = foto;
    else fotoUrl = urlHttps(foto)?.href || null;

    if (fotoUrl) {
      const enlace = document.createElement("a");
      enlace.href = fotoUrl;
      enlace.target = "_blank";
      enlace.rel = "noopener noreferrer";
      enlace.setAttribute("aria-label", "Ampliar imagen de " + nombre);
      const img = document.createElement("img");
      img.src = fotoUrl;
      img.alt = "Demostración de " + nombre;
      img.loading = "lazy";
      img.decoding = "async";
      enlace.append(img);
      figure.append(enlace);
      hayContenido = true;
    }

    const video = videoDestino(catalogo.v);
    if (video?.tipo === "archivo") {
      const player = document.createElement("video");
      player.src = video.url;
      player.controls = true;
      player.playsInline = true;
      player.preload = "metadata";
      player.setAttribute("aria-label", "Vídeo demostrativo de " + nombre);
      figure.append(player);
      hayContenido = true;
    } else if (video?.tipo === "embed") {
      const frame = document.createElement("iframe");
      frame.src = video.url;
      frame.title = "Vídeo demostrativo de " + nombre;
      frame.loading = "lazy";
      frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
      frame.allowFullscreen = true;
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      figure.append(frame);
      hayContenido = true;
    } else if (video?.tipo === "enlace") {
      const link = document.createElement("a");
      link.href = video.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Abrir vídeo";
      figure.append(link);
      hayContenido = true;
    }

    if (hayContenido) contenedor.append(figure);
  }

  function crearElemento(tag, texto, parent, className) {
    const node = document.createElement(tag);
    if (texto !== undefined && texto !== null) node.textContent = String(texto);
    if (className) node.className = className;
    if (parent) parent.append(node);
    return node;
  }

  function crearGrafico(datos, titulo, etiquetaX, etiquetaY) {
    const numeric = datos.filter(item => Number.isFinite(item.valor));
    if (!numeric.length) return null;

    const width = 720, height = 270, left = 58, right = 22, top = 24, bottom = 54;
    const min = Math.min(0, ...numeric.map(item => item.valor));
    const maxReal = Math.max(...numeric.map(item => item.valor));
    const max = maxReal === min ? min + 1 : maxReal;
    const x = index => numeric.length === 1 ? (left + width - right) / 2 : left + index * (width - left - right) / (numeric.length - 1);
    const y = value => height - bottom - ((value - min) / (max - min)) * (height - top - bottom);
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + width + " " + height);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", titulo + ". " + numeric.length + " puntos de datos.");
    svg.classList.add("load-chart");

    const axis = document.createElementNS(SVG_NS, "path");
    axis.setAttribute("d", "M" + left + " " + top + " V" + (height - bottom) + " H" + (width - right));
    axis.setAttribute("class", "chart-axis");
    svg.append(axis);

    const points = numeric.map((item, index) => x(index) + "," + y(item.valor)).join(" ");
    const line = document.createElementNS(SVG_NS, "polyline");
    line.setAttribute("points", points);
    line.setAttribute("class", "chart-line");
    svg.append(line);

    numeric.forEach((item, index) => {
      const circle = document.createElementNS(SVG_NS, "circle");
      circle.setAttribute("cx", x(index));
      circle.setAttribute("cy", y(item.valor));
      circle.setAttribute("r", "5");
      circle.setAttribute("class", "chart-point");
      const title = document.createElementNS(SVG_NS, "title");
      title.textContent = item.detalle + ": " + item.valor + " kg";
      circle.append(title);
      svg.append(circle);
    });

    const labelIndexes = numeric.length <= 4
      ? numeric.map((_, index) => index)
      : [0, Math.floor((numeric.length - 1) / 2), numeric.length - 1];
    labelIndexes.forEach(index => {
      const text = document.createElementNS(SVG_NS, "text");
      text.setAttribute("x", x(index));
      text.setAttribute("y", height - 23);
      text.setAttribute("text-anchor", "middle");
      text.setAttribute("class", "chart-label");
      text.textContent = numeric[index].etiqueta;
      svg.append(text);
    });

    const yLabel = document.createElementNS(SVG_NS, "text");
    yLabel.setAttribute("x", "14");
    yLabel.setAttribute("y", String(top + 6));
    yLabel.setAttribute("class", "chart-label");
    yLabel.textContent = etiquetaY;
    svg.append(yLabel);

    const xLabel = document.createElementNS(SVG_NS, "text");
    xLabel.setAttribute("x", String(width / 2));
    xLabel.setAttribute("y", String(height - 3));
    xLabel.setAttribute("text-anchor", "middle");
    xLabel.setAttribute("class", "chart-label");
    xLabel.textContent = etiquetaX;
    svg.append(xLabel);
    return svg;
  }

  function periodoInicio(periodo) {
    if (periodo === "todo") return null;
    const date = new Date();
    if (periodo === "4s") date.setDate(date.getDate() - 28);
    else if (periodo === "3m") date.setMonth(date.getMonth() - 3);
    else if (periodo === "6m") date.setMonth(date.getMonth() - 6);
    return date.getTime();
  }

  function crear() {
    let historial = [];
    let seleccionado = "";

    function seleccionarTab(tab) {
      const entrenamientos = tab !== "carga";
      $("panel-entrenamientos").hidden = !entrenamientos;
      $("panel-carga").hidden = entrenamientos;
      $("tab-entrenamientos").setAttribute("aria-pressed", String(entrenamientos));
      $("tab-carga").setAttribute("aria-pressed", String(!entrenamientos));
    }

    $("tab-entrenamientos")?.addEventListener("click", () => seleccionarTab("entrenamientos"));
    $("tab-carga")?.addEventListener("click", () => seleccionarTab("carga"));
    $("carga-ejercicio")?.addEventListener("change", event => {
      seleccionado = event.target.value;
      renderCarga();
    });
    $("carga-periodo")?.addEventListener("change", renderCarga);

    function establecerDatos(tareas, registros) {
      historial = construirHistorial(tareas, registros);
      const select = $("carga-ejercicio");
      if (!select) return;
      select.textContent = "";
      if (!historial.length) {
        const option = crearElemento("option", "Aún no hay ejercicios realizados", select);
        option.value = "";
        option.disabled = true;
        seleccionado = "";
        renderCarga();
        return;
      }
      historial.forEach(item => {
        const option = crearElemento("option", item.nombre, select);
        option.value = item.key;
      });
      if (!historial.some(item => item.key === seleccionado)) seleccionado = historial[0].key;
      select.value = seleccionado;
      renderCarga();
    }

    function renderCarga() {
      const root = $("carga-contenido");
      if (!root) return;
      root.textContent = "";
      const item = historial.find(entry => entry.key === ($("carga-ejercicio")?.value || seleccionado));
      if (!item) {
        crearElemento("p", "Cuando completes ejercicios y registres las series realizadas, su evolución aparecerá aquí.", root, "empty-state");
        return;
      }
      crearElemento("h2", item.nombre, root, "load-exercise-title");

      const inicio = periodoInicio($("carga-periodo")?.value || "todo");
      const series = item.series.filter(entry => inicio === null || entry.fechaMs >= inicio);
      const sesiones = item.sesiones.filter(entry => inicio === null || entry.fechaMs >= inicio);
      const conCarga = series.filter(entry => entry.kg !== null);
      const sesionesConCarga = sesiones.filter(entry => entry.maxKg !== null);
      if (!series.length) {
        crearElemento("p", "No hay series realizadas de este ejercicio en el periodo seleccionado.", root, "empty-state");
        return;
      }

      const maximo = conCarga.length ? Math.max(...conCarga.map(entry => entry.kg)) : null;
      const ultima = sesiones.length ? sesiones[sesiones.length - 1] : null;
      const volumen = series.reduce((sum, entry) => sum + (entry.volumen ?? 0), 0);
      const resumen = crearElemento("div", null, root, "load-summary");
      const metricas = [
        ["Mayor peso utilizado", maximo === null ? "—" : maximo + " kg"],
        ["Última sesión", ultima ? fechaTexto(ultima.fecha) : "—"],
        ["Volumen registrado", volumen ? Math.round(volumen * 100) / 100 + " kg·reps" : "—"]
      ];
      metricas.forEach(([label, value]) => {
        const card = crearElemento("div", null, resumen, "load-metric");
        crearElemento("span", label, card);
        crearElemento("strong", value, card);
      });

      crearElemento("h3", "Peso máximo utilizado por sesión", root);
      crearElemento("p", "Mayor carga externa registrada en una serie completada de cada sesión. No es un 1RM estimado.", root, "helper-text");
      const maxChart = crearGrafico(
        sesionesConCarga.map(session => ({
          valor: session.maxKg,
          etiqueta: fechaTexto(session.fecha),
          detalle: fechaTexto(session.fecha) + " · " + session.nombre
        })),
        "Peso máximo utilizado por sesión",
        "Sesiones",
        "kg"
      );
      if (maxChart) crearElemento("div", null, root, "chart-wrap").append(maxChart);
      else crearElemento("p", "No hay kilos registrados en este periodo.", root, "empty-state");

      crearElemento("h3", "Evolución de todas las series", root);
      crearElemento("p", "Cada punto representa una serie completada con kilos registrados.", root, "helper-text");
      const allChart = crearGrafico(
        conCarga.map(entry => ({
          valor: entry.kg,
          etiqueta: fechaTexto(entry.fecha) + " S" + entry.numeroSerie,
          detalle: fechaTexto(entry.fecha) + " · " + entry.sesion + " · serie " + entry.numeroSerie
        })),
        "Evolución de todas las series",
        "Series realizadas",
        "kg"
      );
      if (allChart) crearElemento("div", null, root, "chart-wrap").append(allChart);
      else crearElemento("p", "No hay kilos registrados en este periodo.", root, "empty-state");

      crearElemento("h3", "Historial de series", root);
      const tableWrap = crearElemento("div", null, root, "table-wrap");
      const table = crearElemento("table", null, tableWrap, "load-table");
      const head = crearElemento("thead", null, table);
      const headRow = crearElemento("tr", null, head);
      ["Fecha", "Entrenamiento", "Serie", "Kg", "Reps", "RIR"].forEach(label => crearElemento("th", label, headRow));
      const body = crearElemento("tbody", null, table);
      series.slice().sort((a, b) => b.fechaMs - a.fechaMs || b.numeroSerie - a.numeroSerie).forEach(entry => {
        const row = crearElemento("tr", null, body);
        [
          fechaTexto(entry.fecha),
          entry.sesion,
          entry.numeroSerie || "—",
          entry.kg === null ? "—" : entry.kg,
          entry.reps === null ? "—" : entry.reps,
          entry.rir === null ? "—" : entry.rir
        ].forEach(value => crearElemento("td", value, row));
      });
    }

    return Object.freeze({ establecerDatos, seleccionarTab, renderCarga });
  }

  window.AlegaPlayerExperience = Object.freeze({ crear, construirHistorial, renderMedia });
})();
# Pulso Doña Blanca

Web estática que analiza las reseñas de Google Maps de los locales de Delicias Doña Blanca y las muestra en gráficas. Se actualiza sola: no hay servidor propio ni nada que tener encendido. Funciona igual en el móvil (desde 360 px) que en el ordenador, y se puede añadir a la pantalla de inicio del móvil como si fuera una app.

## Cómo funciona

1. **Cada dos días** GitHub Actions (`.github/workflows/update.yml`) pide a Apify las reseñas nuevas de cada local. Las que ya estaban se conservan: solo se añaden las nuevas, sin duplicados.
2. **Cada reseña se clasifica** como positiva, neutra o negativa y se detectan sus temas (sabor, servicio, precio, espera, ambiente, porciones).
   - Si existe el secreto `ANTHROPIC_API_KEY`, la clasifica Claude leyendo el texto.
   - Si no, se estima con las estrellas y con palabras clave. Esas reseñas se guardan como «estimadas» y Claude las vuelve a clasificar cuando haya clave.
   - En la web, cada reseña indica si la clasificó Claude o si es una estimación.
3. **Antes de publicar se validan los datos** (`scripts/validar_y_resumir.py`): formato, duplicados y que el histórico no pierde ni cambia ninguna reseña. Si algo no cuadra, no se publica nada: la web sigue con la última versión buena y se abre un *issue* en GitHub con el detalle.
4. **Se publica la página** con GitHub Pages (carpeta `docs/`).
5. **Cada trimestre** (`.github/workflows/informe.yml`) se envía por correo un informe con las personas del equipo que nombran los clientes. Una copia **cifrada con contraseña** se guarda en la página de Informes.

### Qué pasa si algo falla

| Problema | Qué hace el sistema |
|---|---|
| Apify no responde o da un error pasajero | Reintenta dos veces (a los 20 s y a los 60 s). |
| Se acaba el saldo de Apify | No reintenta. Los demás locales se guardan, la ejecución sale en rojo y se abre un issue que dice «SALDO AGOTADO». |
| Apify cambia el formato | Si más del 30 % de las reseñas llegan sin identificador o sin fecha, se descarta ese local y se avisa con «POSIBLE CAMBIO DE FORMATO». Nunca se inventa una fecha. |
| Los datos no pasan la validación | No se publica nada y se abre un issue. |
| La web lleva más de 4 días sin actualizarse | La cabecera muestra un aviso en amarillo. |

Si ya hay un issue abierto por el mismo motivo, se añade un comentario en lugar de abrir otro.

## Qué hay en el repositorio

- `config.json`: los locales y el proveedor de reseñas.
- `scripts/update_reviews.py`: descarga, quita duplicados y clasifica.
- `scripts/validar_y_resumir.py`: valida los datos y genera el resumen ligero.
- `scripts/informe_trimestral.py` y `scripts/cifrado.mjs`: informe trimestral y su cifrado.
- `docs/`: la web.
  - `index.html`, `app.js`, `comun.js` y `estilos.css`: las pestañas Resumen, Temas, Evolución y Reseñas.
  - `informes.html` e `informes.js`: los informes protegidos (no los indexan los buscadores).
  - `data/reviews.json`: **el histórico completo de reseñas**. No lo edites a mano.
  - `data/summary.json`: resumen sin textos que la web carga al abrir. Se genera solo.
  - `data/informes.json`: informes cifrados.

## Puesta en marcha

1. Sube el repositorio a GitHub.
2. En Settings → Secrets and variables → Actions, crea estos secretos:
   - `APIFY_TOKEN`: token de Apify (Settings → API & Integrations en apify.com). Usa el actor `compass/google-maps-reviews-scraper`.
   - `ANTHROPIC_API_KEY` (opcional, recomendado): clave de la API de Anthropic.
   - `MAIL_USER`, `MAIL_PASS` y `MAIL_TO`: cuenta de Gmail que envía el informe, su contraseña de aplicación y los destinatarios separados por comas.
   - `INFORME_PASS`: contraseña de la página de informes.
3. En Settings → Pages, elige la rama `main` y la carpeta `/docs`.
4. En Actions → «Actualizar reseñas» → Run workflow, lanza la primera actualización.

Las claves solo viven en GitHub Secrets. No las escribas nunca en ningún archivo del repositorio.

## Cambiar la contraseña de los informes

Los informes ya guardados están cifrados con la contraseña antigua, así que hay que volver a cifrarlos:

1. Crea el secreto `INFORME_PASS_ANTERIOR` con la contraseña **actual**.
2. Cambia el secreto `INFORME_PASS` por la contraseña **nueva**.
3. En Actions → «Informe trimestral» → Run workflow, escribe `1` en «migrar» y lanza. No genera ni envía ningún informe: solo vuelve a cifrarlos todos y comprueba que se abren con la nueva.
4. Cuando termine en verde, borra el secreto `INFORME_PASS_ANTERIOR`.
5. Comunica la nueva contraseña al equipo por un canal privado.

El cifrado es AES-256-GCM, con una clave derivada por PBKDF2-SHA256 (600 000 iteraciones) y una sal y un IV aleatorios en cada informe. Para pasar los informes antiguos (AES-CBC) al formato nuevo sin cambiar la contraseña, haz solo el paso 3.

En la web, la contraseña no se guarda nunca. Solo se recuerda la sesión hasta que se cierra la pestaña o se pulsa «Cerrar sesión».

## Añadir un local nuevo

1. Abre el local en Google Maps, copia el enlace de la barra del navegador y añade una entrada en `config.json`:
   ```json
   { "id": "nuevo", "name": "Calle Ejemplo 12", "url": "https://www.google.com/maps/place/…", "place_id": "" }
   ```
   El `id` debe ser corto, en minúsculas y sin espacios, y **no puede cambiar después**: forma parte del identificador de cada reseña.
2. Opcional: para darle un nombre corto y un orden en la web, añádelo a la lista `ORDEN` de `docs/comun.js` y de `scripts/informe_trimestral.py`. Si no, se muestra con el `name` de `config.json`.
3. Lanza «Actualizar reseñas» a mano. La primera vez se descargan hasta `reviews_limit` reseñas (100) de ese local. En el registro aparece «lugar encontrado: …» con el nombre y la dirección. Comprueba que es el local correcto.

En Evolución, los meses anteriores a la primera descarga del local se marcan como poco fiables, porque solo tienen sus reseñas más recientes.

## Probar en tu ordenador

```
APIFY_TOKEN=tu_token python scripts/update_reviews.py
python scripts/validar_y_resumir.py
python -m http.server 8000 --directory docs
```

Después abre http://localhost:8000. Para ver un informe sin enviarlo: lanza el flujo del informe con `solo_ver` = `1`. Si lo ejecutas en local, el `informe.html` que genera está **en claro** y `.gitignore` impide subirlo.

## Privacidad

- De cada reseña solo se guardan las estrellas, el texto y la fecha. No se guarda el nombre del autor.
- Los nombres de las personas del equipo agrupados por informe solo existen cifrados (`informes.json`) y en el correo trimestral. Ese correo lleva recuentos, una cita corta por persona y el enlace a la página protegida, no las reseñas completas.
- La validación rechaza publicar un `informes.json` con campos que no sean los cifrados.
- El texto de las reseñas es público en Google Maps y, por tanto, también lo es en `reviews.json`.

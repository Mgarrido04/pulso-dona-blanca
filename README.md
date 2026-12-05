# Pulso Doña Blanca (versión automática)

Cada día, GitHub descarga las reseñas de Google Maps de los locales de Delicias Doña Blanca en Palma, las clasifica y actualiza una página web con las gráficas. No necesitas servidor ni tener nada encendido.

## Qué hay aquí

- `config.json`: los locales y el proveedor de reseñas.
- `scripts/update_reviews.py`: descarga las reseñas, quita duplicados y las clasifica.
- `.github/workflows/update.yml`: lo ejecuta una vez al día.
- `docs/index.html`: la página con las gráficas.
- `docs/data/reviews.json`: las reseñas acumuladas (se crea solo en la primera ejecución).

## Puesta en marcha (unos 15 minutos)

1. **Crea un repositorio en GitHub** y sube todo el contenido de esta carpeta. Puede ser privado, pero para publicar la página con GitHub Pages hace falta una cuenta que lo permita para repositorios privados; si no, hazlo público.
2. **Reseñas con Apify (gratis para empezar)**: crea una cuenta en apify.com (el plan gratuito da 5 $ de uso al mes, sin tarjeta). En Settings → API & Integrations copia tu *Personal API token*. Usamos el actor oficial `compass/google-maps-reviews-scraper` (desde unos 0,30 $ por 1.000 reseñas; mira su pestaña Pricing). Si se acaba el crédito del mes, las descargas se detienen hasta el mes siguiente.
3. **Guarda las claves como secretos**: en GitHub, Settings → Secrets and variables → Actions → New repository secret.
   - `APIFY_TOKEN`: el token de Apify.
   - `ANTHROPIC_API_KEY` (opcional): con ella, Claude clasifica cada reseña nueva, que es más fiable que las palabras clave. Es una clave de la API de Anthropic (console.anthropic.com), distinta de tu suscripción de Claude. Sin ella, la página estima el sentimiento con estrellas y palabras clave.
   - También se puede usar `"provider": "outscraper"` o `"google"` en `config.json`, con `OUTSCRAPER_API_KEY` o `GOOGLE_PLACES_API_KEY`.
4. **Activa la página**: Settings → Pages → Branch `main`, carpeta `/docs`.
5. **Lanza la primera actualización**: pestaña Actions → «Actualizar reseñas» → Run workflow. Cuando termine en verde, la página mostrará los datos en la dirección que indique Settings → Pages.

## Comprueba que cada local es el correcto

En `config.json`, cada local lleva un campo `url`: abre el local en Google Maps, copia el enlace de la barra del navegador y pégalo ahí. El local de Jaume Balmes 33 aparece con el nombre «Doña Blanca», así que puede no ser el mismo negocio. En el registro de la primera ejecución (Actions → ejecución → «Descargar y clasificar reseñas») cada local muestra el nombre y la dirección que se encontró. Si alguno no coincide, cambia su `url`. Si lo prefieres, puedes poner el identificador del local (`ChIJ…`) en `place_id`.

Para probar en tu ordenador (con Python 3):

```
APIFY_TOKEN=tu_token python scripts/update_reviews.py
```

## Privacidad

Solo se guarda estrellas, texto y fecha de cada reseña. No se guardan los nombres de los autores.

## Si algo falla

- La ejecución sale en rojo pero el resto de locales se guardan igualmente. El mensaje de error indica el local y la causa (clave incorrecta, local no encontrado, saldo agotado).
- Los campos que devuelve cada proveedor pueden cambiar con el tiempo. Si una descarga devuelve reseñas vacías, revisa la función `fetch_outscraper` o `fetch_google` del script contra la documentación actual del proveedor.

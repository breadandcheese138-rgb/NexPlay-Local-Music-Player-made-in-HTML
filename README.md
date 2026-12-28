# NexPlay

Reproductor de música local que funciona en el navegador. No necesita instalación ni compilación: es HTML, CSS y JavaScript.

## Cómo usarlo

Con doble clic en `index.html` funciona lo básico. Para YouTube y Google Drive hace falta un servidor local:

```bash
python3 -m http.server 8000
```

Luego abre `http://localhost:8000`.

También se puede publicar con GitHub Pages: **Settings → Pages → Deploy from a branch → main / (root)**.

## Funciones

- Archivos y carpetas locales (MP3, FLAC, M4A, OGG, Opus, WAV, AIFF y video según el navegador)
- Playlists, artistas, álbumes en Cover Flow y videos
- Carátulas desde internet o desde JPG/PNG
- YouTube, Navidrome, Google Drive e importación de Apple Music
- Letras, estado de ánimo, resumen mensual y el asistente Nex (órdenes de texto y voz)
- Temas (incluido Glass), modo claro y oscuro, español e inglés, mascotas
- Pantalla completa, menú lateral en teléfonos y archivo de copia de seguridad

## Estructura

| Archivo | Contenido |
|---|---|
| `index.html` | Estructura de la página |
| `styles.css` | Estilos, temas e iconos |
| `app.js` | Lógica del reproductor |

## Privacidad

La biblioteca se guarda en el navegador (IndexedDB), no en un servidor de NexPlay. Según lo que uses, la app se conecta con:

- YouTube y noembed.com (videos y sus títulos)
- iTunes Search (carátulas)
- LRCLIB (letras)
- Google (Drive) y tu propio servidor Navidrome

Para Google Drive cada persona usa su propio ID de cliente de OAuth, que se escribe dentro de la app.

## Límites

- Las canciones protegidas de la suscripción a Apple Music no se pueden reproducir.
- Algunos formatos (ALAC, CAF, WMA, APE) dependen del navegador.
- Una página `https` no puede conectarse a un servidor Navidrome `http`.

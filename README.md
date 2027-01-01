# NexPlay
# ¡NOTA IMPORTANTE!
DESDE HOY,Jueves 31 de DICIEMBRE MIGRAMOS A LA WEB,PERO SEGUIRA SUBIENDOSE EL HTML AQUI,SOLO QUE YA NO TENDRAS QUE ESTAR TODO EL RATO ACTUALIZANDO,DEBIDO A QUE SE ACTUALIZARA SOLO DESDE LA APP WEB
https://wonderful-profiterole-73b783.netlify.app/ 

Reproductor de música local que funciona en el navegador. No necesita instalación ni compilación: es HTML, CSS y JavaScript.

## Cómo usarlo

Con doble clic en `index.html` funciona lo básico. Para YouTube y Google Drive hace falta un servidor local:

```bash
python3 -m http.server 8000
```

Luego abre `http://localhost:8000`.

También se puede publicar con GitHub Pages: **Settings → Pages → Deploy from a branch → main / (root)**.

## Instalar como app

Necesita estar publicada con `https` (por ejemplo GitHub Pages) o en `localhost`. Con doble clic no se puede instalar.

| Dónde | Cómo |
|---|---|
| Mac con Safari (Sonoma o posterior) | Archivo → Añadir al Dock |
| Chrome o Edge en computadora | Icono de instalar en la barra de direcciones |
| iPhone o iPad | Safari → Compartir → Añadir a pantalla de inicio |
| Android | Chrome → menú ⋮ → Instalar app |

## Versiones y actualizaciones

Esta es la versión **3.0.0 "Ocean" Beta 1**. Al abrirse, NexPlay consulta los releases de este repositorio. Actualizar es opcional. Las betas solo se ofrecen a quien active «Recibir actualizaciones beta» (menú → Configuración).

Para publicar una versión: cambia `VERSION` y `BUILD_DATE` en `app.js`, sube los archivos y crea un release con esa etiqueta (`v3.0.0-beta.1`, `v3.0.0`, `v3.1.0`…). Marca las betas como *pre-release*.

## Primer uso

Video de bienvenida (solo en computadora y tableta), crear una cuenta local con contraseña y añadir al menos 3 canciones.

La contraseña bloquea la pantalla de la app. **No cifra los archivos**: alguien con conocimientos técnicos y acceso a tu dispositivo podría leerlos. Si la olvidas, solo se puede borrar la cuenta junto con la música guardada.

## Nuevo en la 3.0.0 "Ocean" (Beta 1)

- Estética marina: colores de océano, menú con fondo de agua, oleaje y burbujas
- Nuevo video de bienvenida y nuevo wallpaper

## Nuevo en la 2.2.0

- Actualizaciones automáticas cuando NexPlay está publicado en una web (GitHub Pages o tu servidor)
- El archivo `.nexplay` puede llevar tu cuenta y contraseñas, cifradas, para vincular otro dispositivo

## Nuevo en la 2.1.0

- Favoritos: un corazón en cada canción y una vista con todas las marcadas
- Cola de reproducción: ver lo que sigue, reordenar y «Reproducir después»
- Transición suave entre canciones (menú → Configuración; no disponible en iPhone ni iPad)
- Aleatorio ahora reproduce cada canción una vez antes de repetir

## Nuevo en la 2.0.0

- Ecualizador de 10 bandas con ajustes listos (no afecta a YouTube)
- Configuración: apariencia, velocidad, temporizador para dormir, cuenta, datos y actualizaciones
- Modo concentración: temporizador por rondas, música y sonidos de fondo
- Arreglado: borrar la cuenta ya funciona aunque haya otra pestaña abierta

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
| `manifest.webmanifest`, `sw.js`, `icono-*.png` | Instalación como app |
| `bienvenida.mp4`, `fondo.jpg` | Video y fondo de bienvenida |

## Privacidad

La biblioteca se guarda en el navegador (IndexedDB), no en un servidor de NexPlay. Según lo que uses, la app se conecta con:

- YouTube y noembed.com (videos y sus títulos)
- iTunes Search (carátulas)
- LRCLIB (letras)
- GitHub (para saber si hay una versión nueva)
- Google (Drive) y tu propio servidor Navidrome

Para Google Drive cada persona usa su propio ID de cliente de OAuth, que se escribe dentro de la app.

## Límites

- Las canciones protegidas de la suscripción a Apple Music no se pueden reproducir.
- Algunos formatos (ALAC, CAF, WMA, APE) dependen del navegador.
- Una página `https` no puede conectarse a un servidor Navidrome `http`.

# Aetheris

Estudio interactivo de música ambiental generativa y pads en vivo para escritorio y web, construido con **React + TypeScript + Vite** y empaquetado como aplicación nativa mediante **Tauri v2 (Rust)**.

![Aetheris Icon](src-tauri/icons/128x128.png)

## ¿Por qué TypeScript y dónde se usa Rust?

Aetheris combina ambas tecnologías aprovechando lo mejor de cada una de forma sencilla:

### TypeScript (`src/`)
- **Interfaz y experiencia de usuario:** toda la UI, mezclador, biblioteca de canciones, modo en vivo y controles de síntesis están escritos en **React + TypeScript**.
- **Motor de audio en tiempo real:** la generación sonora (osciladores, filtros, envolventes, reverb, delay, voz líder de acordes y grabación) corre sobre la **Web Audio API** del navegador/WebView.
- **Portabilidad:** al estar en TypeScript, la misma aplicación puede ejecutarse tanto en navegador web (junto a `server.ts`) como dentro de la ventana de escritorio de Tauri sin reescribir la interfaz.

### Rust (`src-tauri/`)
- **Contenedor de escritorio nativo (Tauri v2):** convierte el proyecto web en un ejecutable nativo ligero (`.exe` / `.msi`) usando el WebView del sistema en lugar de empaquetar un navegador completo.
- **Biblioteca local de canciones:** implementa los comandos nativos `list_songs`, `save_song` y `delete_song` en `src-tauri/src/lib.rs`, que reemplazan a los endpoints REST (`/api/songs`) cuando la app corre en escritorio.
- **Persistencia segura:** valida los archivos `.json`, evita rutas inseguras y guarda/lee las canciones en `app_data_dir()/songs`. Si la carpeta está vacía en el primer arranque, copia automáticamente las canciones incluidas en `songs/`.

En resumen: **TypeScript** se encarga de lo visual y el sonido interactivo; **Rust** se encarga del sistema operativo, los archivos locales y el empaquetado nativo.

## Estructura del proyecto

```text
Aetheris/
├── songs/                  # Canciones de ejemplo en formato JSON
├── src/
│   ├── audio/              # Motor Web Audio, armonía, presets y cliente songLibrary.ts
│   └── components/         # Interfaz de estudio, mezclador y modo en vivo
├── src-tauri/
│   ├── icons/              # Iconos nativos generados para Windows/macOS/móvil
│   ├── src/lib.rs          # Comandos Rust (list_songs, save_song, delete_song)
│   ├── Cargo.toml          # Dependencias y nombre del binario (aetheris)
│   └── tauri.conf.json     # Configuración de ventana, rutas y recursos
├── server.ts               # Backend Express opcional para modo navegador
└── package.json
```

## Comandos principales

### Desarrollo
```bash
# Instalar dependencias
npm install

# Ejecutar en navegador (con servidor Express + Vite)
npm run dev

# Ejecutar como aplicación de escritorio con Tauri
npx tauri dev
```

### Producción
```bash
# Compilar frontend (dist/)
npm run build

# Compilar binario e instaladores nativos (.exe / .msi)
npx tauri build
```

Los instaladores generados en Windows se guardan en:
- `src-tauri/target/release/bundle/nsis/Aetheris_0.1.0_x64-setup.exe`
- `src-tauri/target/release/bundle/msi/Aetheris_0.1.0_x64_en-US.msi`

## Regenerar iconos

Si deseas cambiar el icono de la app, coloca una imagen cuadrada en alta resolución (idealmente 1024×1024 PNG) y ejecuta:

```bash
npx tauri icon ruta/a/tu-icono.png
```

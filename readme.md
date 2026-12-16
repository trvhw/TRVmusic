# 🎵 TRVmusic

**TRVmusic** es un cliente de streaming y reproductor de música de código abierto para **Android**, diseñado con una interfaz moderna en modo oscuro, reproducción en segundo plano, normalización inteligente de volumen y soporte completo para escucha sin conexión (*offline*).

> **⚠️ Aviso Legal (Disclaimer):**  
> Este proyecto tiene fines estrictamente educativos, de investigación y de uso personal. **TRVmusic** no aloja, almacena ni distribuye archivos de audio ni contenido protegido por derechos de autor en servidores propios. Toda la información de catálogo y flujos de reproducción se obtienen en tiempo real desde fuentes públicas de terceros. Cada usuario es responsable del uso que haga de la aplicación conforme a la legislación vigente en su país.

---

## ✨ Características Principales

* **🎨 Interfaz Moderna en Modo Oscuro:** Navegación fluida dividida en **Inicio** (tendencias), **Buscar**, **Explorar** y **Tu Biblioteca**.
* **🔍 Búsqueda Dual (Catálogo + Inéditos):**
  * **Catálogo Oficial:** Consulta metadatos, discografías completas, carátulas en alta resolución y listas de éxitos internacionales o locales mediante APIs públicas.
  * **YouTube / Inéditos:** Búsqueda directa integrada para encontrar maquetas, *freestyles*, sesiones en directo y temas que no figuran en catálogos comerciales.
  * **Priorización Explícita:** Selección automática de las versiones originales de álbum frente a ediciones censuradas (*Clean/Radio Edit*).
* **🎧 Reproducción en Segundo Plano y Pantalla Bloqueada:** Motor basado en **ExoPlayer** (`react-native-track-player`) con controles multimedia nativos en la barra de notificaciones, pantalla de bloqueo y dispositivos Bluetooth.
* **🚗 Modo Conducción / Bloqueo Táctil y Gestos:**
  * Pantalla OLED negra anti-toques accidentales con gestos amplios (**deslizar** para cambiar de pista, **doble toque** para pausar/reanudar, **pulsación larga** para desbloquear).
  * Control mediante pulsación prolongada en los **botones físicos de volumen** con la pantalla apagada.
* **🔊 Normalización Automática de Volumen:** Nivelación dinámica mediante procesamiento nativo de Android (`DynamicsProcessing` MBC + Limiter) y ajuste por metadatos de sonoridad para evitar saltos bruscos de volumen entre canciones.
* **📥 Modo Offline y Playlists Personalizadas:** Base de datos local en **SQLite** para gestionar favoritos, listas personalizadas y descarga de pistas en almacenamiento interno para escucharlas sin conexión a internet.

---

## 🛠️ Arquitectura y Stack Tecnológico

```text
┌───────────────────────────────────────────────────────────┐
│                 UI (React Native / Expo)                  │
│          TypeScript · SQLite · FileSystem · Gestures      │
└──────────────┬────────────────────────────┬───────────────┘
               │                            │
               ▼                            ▼
┌────────────────────────────┐ ┌────────────────────────────┐
│    Metadatos y Catálogo    │ │   Bridge Nativo (Kotlin)   │
│     Deezer Public API      │ │  NewPipeExtractor + OkHttp │
└────────────────────────────┘ └────────────┬───────────────┘
                                            │
                                            ▼
                               ┌────────────────────────────┐
                               │     Motor de Audio         │
                               │  ExoPlayer (MediaSession)  │
                               │  + DynamicsProcessing EQ   │
                               └────────────────────────────┘
```

* **Frontend & Lógica:** React Native (Expo SDK 52+), TypeScript.
* **Motor de Reproducción:** `react-native-track-player` (ExoPlayer + Android `MediaSession`).
* **Módulo Nativo Android:** Kotlin + `NewPipeExtractor` + `OkHttp` + `android.media.audiofx.DynamicsProcessing`.
* **Almacenamiento Local:** `expo-sqlite` + `expo-file-system`.

---

## 🚀 Instalación y Compilación desde el Código Fuente

### Requisitos previos
* **Node.js** (v18 o superior)
* **JDK 17**
* **Android SDK** (Android Studio o Command Line Tools con `ANDROID_HOME` configurado)

### Pasos para compilar el APK

1. **Clonar el repositorio:**
   ```bash
   git clone https://github.com/TU_USUARIO/TRVmusic.git
   cd TRVmusic
   ```

2. **Instalar dependencias:**
   ```bash
   npm install
   ```

3. **Generar el proyecto nativo de Android (si no existe la carpeta `android/`):**
   ```bash
   npx expo prebuild --platform android
   ```

4. **Compilar el APK (Debug o Release):**
   ```bash
   cd android
   ./gradlew assembleDebug
   ```
   El archivo `.apk` generado se encontrará en:
   `android/app/build/outputs/apk/debug/app-debug.apk`

---

## 📸 Capturas de Pantalla

| Inicio | Buscar | Discografía | Explorar | Rap / Hip-Hop |
| :---: | :---: | :---: | :---: | :---: |
| <img src="images/inicio.jpg" alt="Inicio" width="180" /> | <img src="images/buscar.jpg" alt="Buscar" width="180" /> | <img src="images/discografia.jpg" alt="Discografía del artista" width="180" /> | <img src="images/explorar.jpg" alt="Explorar" width="180" /> | <img src="images/rap.jpg" alt="Categoría Rap / Hip-Hop" width="180" /> |

---

## 📄 Licencia

Este proyecto se distribuye bajo la licencia **GNU General Public License v3.0 (GPL-3.0)** en cumplimiento con los términos de uso de [NewPipeExtractor](https://github.com/TeamNewPipe/NewPipeExtractor).

Puedes consultar el texto completo de la licencia en el archivo [LICENSE](LICENSE).
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{path::BaseDirectory, AppHandle, Manager};
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

const EMBEDDED_SONGS: &[(&str, &str)] = &[
  (
    "adoracion-intima.json",
    include_str!("../../songs/adoracion-intima.json"),
  ),
  (
    "cielo-abierto.json",
    include_str!("../../songs/cielo-abierto.json"),
  ),
  (
    "ejemplo-en-vivo.json",
    include_str!("../../songs/ejemplo-en-vivo.json"),
  ),
  (
    "gracia-sublime.json",
    include_str!("../../songs/gracia-sublime.json"),
  ),
  (
    "oceano-de-paz.json",
    include_str!("../../songs/oceano-de-paz.json"),
  ),
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SongItemDto {
  pub id: String,
  pub file_name: String,
  pub song: Value,
  pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListSongsResponse {
  pub songs: Vec<SongItemDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveSongResponse {
  pub item: SongItemDto,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteSongResponse {
  pub deleted_id: String,
}

fn slugify_id(raw: &str) -> String {
  let decomposed: String = raw
    .nfd()
    .filter(|c| !is_combining_mark(*c))
    .collect::<String>()
    .to_lowercase();

  let without_ext = if decomposed.ends_with(".json") {
    &decomposed[..decomposed.len() - 5]
  } else {
    &decomposed[..]
  };

  let mut slug = String::with_capacity(without_ext.len());
  let mut prev_dash = false;
  for ch in without_ext.chars() {
    if ch.is_ascii_lowercase() || ch.is_ascii_digit() {
      slug.push(ch);
      prev_dash = false;
    } else if !prev_dash {
      slug.push('-');
      prev_dash = true;
    }
  }

  let trimmed = slug.trim_matches('-');
  let truncated: String = trimmed.chars().take(64).collect();
  let final_slug = truncated.trim_matches('-');

  if final_slug.is_empty() {
    "cancion".to_string()
  } else {
    final_slug.to_string()
  }
}

fn is_safe_slug(slug: &str) -> bool {
  let len = slug.len();
  if len == 0 || len > 80 {
    return false;
  }
  let mut chars = slug.chars();
  match chars.next() {
    Some(first) if first.is_ascii_lowercase() || first.is_ascii_digit() => {}
    _ => return false,
  }
  chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
}

fn resolve_safe_song_path(songs_dir: &Path, slug: &str) -> Option<PathBuf> {
  if !is_safe_slug(slug) {
    return None;
  }
  let candidate = songs_dir.join(format!("{slug}.json"));
  if candidate.parent()? != songs_dir {
    return None;
  }
  Some(candidate)
}

fn validate_song_object(candidate: &Value) -> Result<(), String> {
  let obj = candidate
    .as_object()
    .ok_or_else(|| "El JSON de la canción debe ser un objeto válido.".to_string())?;

  let sections = obj
    .get("sections")
    .and_then(|v| v.as_array())
    .filter(|arr| !arr.is_empty())
    .ok_or_else(|| {
      "La canción debe contener al menos una sección en \"sections\".".to_string()
    })?;

  for (idx, sec) in sections.iter().enumerate() {
    let chords_ok = sec
      .as_object()
      .and_then(|s| s.get("chords"))
      .and_then(|c| c.as_array())
      .map(|arr| !arr.is_empty())
      .unwrap_or(false);

    if !chords_ok {
      return Err(format!(
        "La sección #{} debe incluir al menos un acorde.",
        idx + 1
      ));
    }
  }

  Ok(())
}

fn has_any_json_file(dir: &Path) -> bool {
  fs::read_dir(dir)
    .ok()
    .into_iter()
    .flatten()
    .flatten()
    .any(|entry| {
      entry.file_type().map(|ft| ft.is_file()).unwrap_or(false)
        && entry
          .file_name()
          .to_string_lossy()
          .to_lowercase()
          .ends_with(".json")
    })
}

fn copy_json_files_from_dir(source_dir: &Path, target_dir: &Path) -> usize {
  let Ok(entries) = fs::read_dir(source_dir) else {
    return 0;
  };
  let mut copied = 0usize;
  for entry in entries.flatten() {
    let Ok(ft) = entry.file_type() else {
      continue;
    };
    if !ft.is_file() {
      continue;
    }
    let file_name = entry.file_name();
    let file_name_str = file_name.to_string_lossy();
    if !file_name_str.to_lowercase().ends_with(".json") {
      continue;
    }
    let dest = target_dir.join(&file_name);
    if fs::copy(entry.path(), dest).is_ok() {
      copied += 1;
    }
  }
  copied
}

fn ensure_songs_dir(app: &AppHandle) -> Result<PathBuf, String> {
  let app_data_dir = app
    .path()
    .app_data_dir()
    .map_err(|e| format!("No se pudo resolver app_data_dir: {e}"))?;
  let songs_dir = app_data_dir.join("songs");

  fs::create_dir_all(&songs_dir)
    .map_err(|e| format!("No se pudo crear la carpeta de canciones: {e}"))?;

  if !has_any_json_file(&songs_dir) {
    let mut copied = 0usize;

    // 1. Try bundled Tauri resources directory
    if let Ok(resource_songs) = app.path().resolve("songs", BaseDirectory::Resource) {
      if resource_songs.is_dir() {
        copied = copy_json_files_from_dir(&resource_songs, &songs_dir);
      }
    }

    // 2. Try workspace songs/ directory during development
    if copied == 0 {
      let dev_candidates = [
        PathBuf::from("../songs"),
        PathBuf::from("songs"),
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../songs"),
      ];
      for candidate in dev_candidates {
        if candidate.is_dir() {
          copied = copy_json_files_from_dir(&candidate, &songs_dir);
          if copied > 0 {
            break;
          }
        }
      }
    }

    // 3. Fallback to compile-time embedded default songs
    if copied == 0 {
      for (name, content) in EMBEDDED_SONGS {
        let _ = fs::write(songs_dir.join(name), content);
      }
    }
  }

  Ok(songs_dir)
}

fn file_mtime_iso(path: &Path) -> String {
  fs::metadata(path)
    .and_then(|m| m.modified())
    .map(|st| {
      let dt: DateTime<Utc> = st.into();
      dt.to_rfc3339()
    })
    .unwrap_or_else(|_| Utc::now().to_rfc3339())
}

#[tauri::command]
fn list_songs(app: AppHandle) -> Result<ListSongsResponse, String> {
  let songs_dir = ensure_songs_dir(&app)?;
  let entries = fs::read_dir(&songs_dir)
    .map_err(|e| format!("No se pudo leer la carpeta /songs: {e}"))?;

  let mut songs = Vec::new();

  for entry in entries.flatten() {
    let Ok(file_type) = entry.file_type() else {
      continue;
    };
    if !file_type.is_file() {
      continue;
    }

    let file_name_os = entry.file_name();
    let file_name_str = file_name_os.to_string_lossy();
    if !file_name_str.to_lowercase().ends_with(".json") {
      continue;
    }

    let id = file_name_str[..file_name_str.len() - 5].to_string();
    let Some(full_path) = resolve_safe_song_path(&songs_dir, &id) else {
      continue;
    };

    let Ok(raw) = fs::read_to_string(&full_path) else {
      continue;
    };
    let Ok(parsed) = serde_json::from_str::<Value>(&raw) else {
      continue;
    };

    if validate_song_object(&parsed).is_ok() {
      songs.push(SongItemDto {
        file_name: format!("{id}.json"),
        id,
        song: parsed,
        updated_at: file_mtime_iso(&full_path),
      });
    }
  }

  Ok(ListSongsResponse { songs })
}

#[tauri::command]
fn save_song(
  app: AppHandle,
  song: Value,
  id: Option<String>,
) -> Result<SaveSongResponse, String> {
  let songs_dir = ensure_songs_dir(&app)?;
  validate_song_object(&song)?;

  let raw_title = song
    .get("title")
    .and_then(|v| v.as_str())
    .unwrap_or("cancion");

  let raw_id = id
    .as_deref()
    .map(str::trim)
    .filter(|s| !s.is_empty())
    .unwrap_or(raw_title);

  let slug = slugify_id(raw_id);
  let target_path = resolve_safe_song_path(&songs_dir, &slug)
    .ok_or_else(|| "Nombre de archivo JSON inválido.".to_string())?;

  let pretty = serde_json::to_string_pretty(&song)
    .map_err(|e| format!("No se pudo serializar el archivo JSON: {e}"))?;
  let formatted = format!("{pretty}\n");

  fs::write(&target_path, formatted)
    .map_err(|e| format!("No se pudo guardar el archivo JSON: {e}"))?;

  Ok(SaveSongResponse {
    item: SongItemDto {
      id: slug.clone(),
      file_name: format!("{slug}.json"),
      song,
      updated_at: file_mtime_iso(&target_path),
    },
  })
}

#[tauri::command]
fn delete_song(app: AppHandle, id: String) -> Result<DeleteSongResponse, String> {
  let songs_dir = ensure_songs_dir(&app)?;
  let slug = slugify_id(&id);
  let target_path = resolve_safe_song_path(&songs_dir, &slug)
    .ok_or_else(|| "Identificador de canción inválido.".to_string())?;

  match fs::remove_file(&target_path) {
    Ok(()) => Ok(DeleteSongResponse { deleted_id: slug }),
    Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
      Err("El archivo JSON no existe en /songs.".to_string())
    }
    Err(err) => Err(format!("No se pudo eliminar la canción: {err}")),
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      if let Err(err) = ensure_songs_dir(app.handle()) {
        log::warn!("No se pudo inicializar la carpeta songs: {err}");
      }
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      list_songs,
      save_song,
      delete_song
    ])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}

import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs/promises';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SONGS_DIR = path.resolve(__dirname, 'songs');
const DIST_DIR = path.resolve(__dirname, 'dist');
const PORT = Number(process.env.PORT) || 3000;

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9-_]{0,79}$/;

function slugifyId(raw: string): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\.json$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'cancion';
}

function resolveSafeSongPath(slug: string): string | null {
  if (!SAFE_SLUG_RE.test(slug)) return null;
  const resolved = path.resolve(SONGS_DIR, `${slug}.json`);
  if (!resolved.startsWith(SONGS_DIR + path.sep)) return null;
  return resolved;
}

interface RawSongPayload {
  title?: unknown;
  key?: unknown;
  bpm?: unknown;
  timeSignature?: unknown;
  sections?: unknown;
}

function validateSongObject(candidate: unknown): { valid: boolean; error?: string } {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { valid: false, error: 'El JSON de la canción debe ser un objeto válido.' };
  }
  const obj = candidate as RawSongPayload;
  if (!Array.isArray(obj.sections) || obj.sections.length === 0) {
    return { valid: false, error: 'La canción debe contener al menos una sección en "sections".' };
  }
  for (let i = 0; i < obj.sections.length; i++) {
    const sec = obj.sections[i] as { chords?: unknown };
    if (!sec || typeof sec !== 'object' || !Array.isArray(sec.chords) || sec.chords.length === 0) {
      return { valid: false, error: `La sección #${i + 1} debe incluir al menos un acorde.` };
    }
  }
  return { valid: true };
}

async function ensureSongsDir(): Promise<void> {
  await fs.mkdir(SONGS_DIR, { recursive: true });
}

async function startServer(): Promise<void> {
  await ensureSongsDir();

  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // GET /api/songs — list all JSON song files in ./songs/
  app.get('/api/songs', async (_req: Request, res: Response) => {
    try {
      await ensureSongsDir();
      const entries = await fs.readdir(SONGS_DIR, { withFileTypes: true });
      const jsonFiles = entries.filter(
        (e) => e.isFile() && e.name.toLowerCase().endsWith('.json'),
      );

      const songs: Array<{
        id: string;
        fileName: string;
        song: unknown;
        updatedAt: string;
      }> = [];

      for (const entry of jsonFiles) {
        const id = entry.name.replace(/\.json$/i, '');
        const fullPath = resolveSafeSongPath(id);
        if (!fullPath) continue;
        try {
          const [raw, stat] = await Promise.all([
            fs.readFile(fullPath, 'utf-8'),
            fs.stat(fullPath),
          ]);
          const parsed = JSON.parse(raw);
          if (validateSongObject(parsed).valid) {
            songs.push({
              id,
              fileName: `${id}.json`,
              song: parsed,
              updatedAt: stat.mtime.toISOString(),
            });
          }
        } catch {
          // Skip malformed JSON files in folder rather than breaking the whole list
        }
      }

      res.json({ songs });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'No se pudo leer la carpeta /songs.',
      });
    }
  });

  // POST /api/songs — save or update a song JSON file inside ./songs/
  app.post('/api/songs', async (req: Request, res: Response) => {
    try {
      await ensureSongsDir();
      const body = req.body as { id?: unknown; song?: unknown };
      const songObj = body?.song ?? body;
      const check = validateSongObject(songObj);
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }

      const rawTitle =
        typeof (songObj as RawSongPayload).title === 'string'
          ? String((songObj as RawSongPayload).title)
          : 'cancion';
      const rawId = typeof body?.id === 'string' && body.id.trim() ? body.id : rawTitle;
      const slug = slugifyId(rawId);
      const targetPath = resolveSafeSongPath(slug);
      if (!targetPath) {
        res.status(400).json({ error: 'Nombre de archivo JSON inválido.' });
        return;
      }

      const formatted = `${JSON.stringify(songObj, null, 2)}\n`;
      await fs.writeFile(targetPath, formatted, 'utf-8');
      const stat = await fs.stat(targetPath);

      res.status(201).json({
        item: {
          id: slug,
          fileName: `${slug}.json`,
          song: songObj,
          updatedAt: stat.mtime.toISOString(),
        },
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'No se pudo guardar el archivo JSON.',
      });
    }
  });

  // DELETE /api/songs/:id — remove a song JSON file from ./songs/
  app.delete('/api/songs/:id', async (req: Request, res: Response) => {
    try {
      const idParam = String(req.params.id ?? '');
      const slug = slugifyId(idParam);
      const targetPath = resolveSafeSongPath(slug);
      if (!targetPath) {
        res.status(400).json({ error: 'Identificador de canción inválido.' });
        return;
      }

      try {
        await fs.unlink(targetPath);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === 'ENOENT') {
          res.status(404).json({ error: 'El archivo JSON no existe en /songs.' });
          return;
        }
        throw err;
      }

      res.json({ deletedId: slug });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'No se pudo eliminar la canción.',
      });
    }
  });

  const httpServer = http.createServer(app);

  // Mount Vite middleware in development, static dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('/{*path}', (_req: Request, res: Response) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Aetheris server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Aetheris server:', err);
  process.exit(1);
});

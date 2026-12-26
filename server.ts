import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
import { eq, desc } from 'drizzle-orm';
import { z } from 'zod';
import { db, initDatabase } from './server/db/index.ts';
import { buildHistory, pinRules, presets, projects } from './server/db/schema.ts';
import { createZipBuffer } from './server/zip.ts';
import { BUILTIN_PRESETS } from './shared/presets.ts';
import { generateProjectFiles } from './shared/codegen.ts';
import { validateAndAssemblePio } from './shared/pioAssembler.ts';
import type { DiskFileInfo, ProjectGraph, ToolchainStatus } from './shared/types.ts';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 3000);
const PROJECTS_ROOT = path.resolve(process.cwd(), 'projects');

if (!fs.existsSync(PROJECTS_ROOT)) {
  fs.mkdirSync(PROJECTS_ROOT, { recursive: true });
}

const SLUG_REGEX = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const activeBuilds = new Set<string>();

function serverLog(level: 'INFO' | 'WARN' | 'ERROR', scope: string, message: string, meta?: Record<string, unknown>): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    scope,
    message,
    ...(meta || {}),
  };
  const line = JSON.stringify(payload);
  if (level === 'ERROR') console.error(line);
  else if (level === 'WARN') console.warn(line);
  else console.log(line);
}

function resolveProjectDir(slug: string): string | null {
  if (!SLUG_REGEX.test(slug)) return null;
  const resolved = path.resolve(PROJECTS_ROOT, slug);
  if (!resolved.startsWith(PROJECTS_ROOT + path.sep)) return null;
  return resolved;
}

function sanitizeFilename(name: string): string {
  const base = path.basename(name);
  return base.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function listDiskFiles(projectDir: string): DiskFileInfo[] {
  const results: DiskFileInfo[] = [];
  const walk = (current: string) => {
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const ent of entries) {
      if (ent.name === 'build') continue;
      const full = path.join(current, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else if (ent.isFile()) {
        const stat = fs.statSync(full);
        const content = fs.readFileSync(full);
        const sha256 = crypto.createHash('sha256').update(content).digest('hex').slice(0, 12);
        results.push({
          path: path.relative(projectDir, full).replace(/\\/g, '/'),
          sizeBytes: stat.size,
          sha256,
          modifiedAt: stat.mtime.toISOString(),
        });
      }
    }
  };
  if (fs.existsSync(projectDir)) walk(projectDir);
  return results.sort((a, b) => a.path.localeCompare(b.path));
}

function writeProjectToDisk(graph: ProjectGraph): { dir: string; filesWritten: string[] } {
  const dir = resolveProjectDir(graph.slug);
  if (!dir) {
    throw new Error(`Invalid project slug "${graph.slug}"`);
  }
  const srcDir = path.join(dir, 'src');
  const genDir = path.join(srcDir, 'generated');
  const pioDir = path.join(dir, 'pio');
  const buildDir = path.join(dir, 'build');

  fs.mkdirSync(genDir, { recursive: true });
  fs.mkdirSync(pioDir, { recursive: true });
  fs.mkdirSync(buildDir, { recursive: true });

  const generated = generateProjectFiles(graph);

  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(graph, null, 2), 'utf8');
  fs.writeFileSync(path.join(dir, 'CMakeLists.txt'), generated.cmakeLists, 'utf8');
  fs.writeFileSync(path.join(srcDir, 'main.c'), generated.mainC, 'utf8');
  fs.writeFileSync(path.join(srcDir, 'schematic_init.h'), generated.schematicInitH, 'utf8');
  fs.writeFileSync(path.join(genDir, 'peripherals.c'), generated.peripheralsC, 'utf8');

  const filesWritten = [
    'project.json',
    'CMakeLists.txt',
    'src/main.c',
    'src/schematic_init.h',
    'src/generated/peripherals.c',
  ];

  // Remove obsolete .pio files strictly inside pioDir
  const existingPio = fs.readdirSync(pioDir).filter((f) => f.endsWith('.pio'));
  const wantedPio = new Set(generated.pioFiles.map((f) => sanitizeFilename(f.filename)));
  for (const oldFile of existingPio) {
    if (!wantedPio.has(oldFile)) {
      const target = path.resolve(pioDir, oldFile);
      if (target.startsWith(pioDir + path.sep)) {
        fs.unlinkSync(target);
      }
    }
  }

  for (const pf of generated.pioFiles) {
    const safeName = sanitizeFilename(pf.filename);
    const target = path.resolve(pioDir, safeName);
    if (target.startsWith(pioDir + path.sep)) {
      fs.writeFileSync(target, pf.content, 'utf8');
      filesWritten.push(`pio/${safeName}`);
    }
  }

  return { dir, filesWritten };
}

async function seedDatabaseAndFolders(): Promise<void> {
  initDatabase();
  const now = new Date().toISOString();

  for (const preset of BUILTIN_PRESETS) {
    // Always keep built-in preset definitions synced to latest validated PIO templates
    const existing = db.select().from(presets).where(eq(presets.id, preset.id)).get();
    if (!existing) {
      db.insert(presets).values({
        id: preset.id,
        slug: preset.slug,
        name: preset.name,
        description: preset.description,
        category: preset.category,
        architecture: preset.architecture,
        graphJson: JSON.stringify(preset.graph),
        updatedAt: now,
      }).run();
    } else {
      db.update(presets)
        .set({
          name: preset.name,
          category: preset.category,
          architecture: preset.architecture,
          description: preset.description,
          graphJson: JSON.stringify(preset.graph),
          updatedAt: now,
        })
        .where(eq(presets.id, preset.id))
        .run();
    }

    const existingProj = db.select().from(projects).where(eq(projects.slug, preset.slug)).get();
    if (!existingProj) {
      writeProjectToDisk(preset.graph);
      db.insert(projects).values({
        slug: preset.slug,
        name: preset.name,
        description: preset.description,
        architecture: preset.architecture,
        sysClockMhz: preset.graph.sysClockMhz,
        presetId: preset.id,
        nodeCount: preset.graph.nodes.length,
        edgeCount: preset.graph.edges.length,
        lastBuildStatus: 'never',
        createdAt: now,
        updatedAt: now,
      }).run();
      serverLog('INFO', 'seed', `Seeded project ./projects/${preset.slug}/`);
    }
  }
}

async function probeBinary(cmd: string, versionArg = '--version'): Promise<{ installed: boolean; version: string | null; path: string | null }> {
  const isWin = process.platform === 'win32';
  const locator = isWin ? 'where' : 'which';
  try {
    const { stdout: whichOut } = await execFileAsync(locator, [cmd], { timeout: 2500 });
    const binPath = whichOut.trim().split(/\r?\n/)[0]?.trim() || null;
    if (!binPath) return { installed: false, version: null, path: null };
    try {
      const { stdout: verOut, stderr: verErr } = await execFileAsync(cmd, [versionArg], { timeout: 2500 });
      const firstLine = (verOut || verErr || '').trim().split(/\r?\n/)[0]?.trim() || null;
      return { installed: true, version: firstLine, path: binPath };
    } catch {
      return { installed: true, version: null, path: binPath };
    }
  } catch {
    return { installed: false, version: null, path: null };
  }
}

function findFileRecursive(rootDir: string, targetNames: string[], maxDepth = 5): string | null {
  if (!fs.existsSync(rootDir) || maxDepth < 0) return null;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return null;
  }
  const lowerTargets = new Set(targetNames.map((n) => n.toLowerCase()));
  for (const entry of entries) {
    if (entry.isFile() && lowerTargets.has(entry.name.toLowerCase())) {
      return path.join(rootDir, entry.name);
    }
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const hit = findFileRecursive(path.join(rootDir, entry.name), targetNames, maxDepth - 1);
      if (hit) return hit;
    }
  }
  return null;
}

async function findPioasmOnHost(): Promise<{ exePath: string | null; configDir: string | null }> {
  const exeNames = process.platform === 'win32' ? ['pioasm.exe'] : ['pioasm'];
  let exePath: string | null = null;
  let configDir: string | null = null;

  const envDir = process.env.pioasm_DIR || process.env.PIOASM_DIR;
  if (envDir && fs.existsSync(envDir)) {
    const cfg = fs.existsSync(path.join(envDir, 'pioasmConfig.cmake'))
      ? path.join(envDir, 'pioasmConfig.cmake')
      : findFileRecursive(envDir, ['pioasmConfig.cmake'], 2);
    if (cfg) configDir = path.dirname(cfg);
    exePath = findFileRecursive(envDir, exeNames, 2) || findFileRecursive(path.dirname(envDir), exeNames, 3);
  }

  if (!exePath) {
    const pathProbe = await probeBinary('pioasm', '-h');
    if (pathProbe.installed && pathProbe.path) {
      exePath = pathProbe.path;
      if (!configDir) {
        const binDir = path.dirname(exePath);
        const parentDir = path.dirname(binDir);
        const cfg =
          findFileRecursive(binDir, ['pioasmConfig.cmake'], 2) ||
          findFileRecursive(parentDir, ['pioasmConfig.cmake'], 3);
        if (cfg) configDir = path.dirname(cfg);
      }
    }
  }

  const searchRoots = [
    path.join(os.homedir(), 'pico-sdk-tools'),
    path.join(os.homedir(), '.pico-sdk', 'tools'),
  ];
  for (const root of searchRoots) {
    if (!fs.existsSync(root)) continue;
    if (!exePath) {
      exePath = findFileRecursive(root, exeNames, 5);
    }
    if (!configDir) {
      const cfg = findFileRecursive(root, ['pioasmConfig.cmake'], 5);
      if (cfg) configDir = path.dirname(cfg);
    }
    if (exePath && configDir) break;
  }

  return { exePath, configDir };
}

async function detectToolchain(): Promise<ToolchainStatus & { writableProjects: boolean; sdkVersion: string | null }> {
  const [cmake, ninja, make, armGcc, riscvPicoGcc, riscvUnknownGcc, picotool] = await Promise.all([
    probeBinary('cmake', '--version'),
    probeBinary('ninja', '--version'),
    probeBinary('make', '--version'),
    probeBinary('arm-none-eabi-gcc', '--version'),
    probeBinary('riscv32-pico-elf-gcc', '--version'),
    probeBinary('riscv32-unknown-elf-gcc', '--version'),
    probeBinary('picotool', 'version'),
  ]);
  const riscvGcc = riscvPicoGcc.installed ? riscvPicoGcc : riscvUnknownGcc;
  const picoSdkPath = process.env.PICO_SDK_PATH || null;
  const picoSdkExists = Boolean(picoSdkPath && fs.existsSync(picoSdkPath));
  let sdkVersion: string | null = null;
  if (picoSdkExists && picoSdkPath) {
    const verFile = path.join(picoSdkPath, 'pico_sdk_version.cmake');
    if (fs.existsSync(verFile)) {
      const text = fs.readFileSync(verFile, 'utf8');
      const major = text.match(/set\s*\(\s*PICO_SDK_VERSION_MAJOR\s+([0-9]+)/i)?.[1];
      const minor = text.match(/set\s*\(\s*PICO_SDK_VERSION_MINOR\s+([0-9]+)/i)?.[1];
      const rev = text.match(/set\s*\(\s*PICO_SDK_VERSION_REVISION\s+([0-9]+)/i)?.[1];
      if (major && minor && rev) {
        sdkVersion = `${major}.${minor}.${rev}`;
      } else {
        const m = text.match(/PICO_SDK_VERSION_STRING\s+"([^"]+)"/);
        if (m && !m[1].includes('${')) sdkVersion = m[1];
      }
    }
  }
  let writableProjects = false;
  try {
    fs.accessSync(PROJECTS_ROOT, fs.constants.W_OK);
    writableProjects = true;
  } catch {
    writableProjects = false;
  }

  const hasCompiler = armGcc.installed || riscvGcc.installed;
  const hasGenerator = ninja.installed || make.installed;
  return {
    cmake,
    ninja,
    make,
    armGcc,
    riscvGcc,
    picotool,
    picoSdkPath,
    picoSdkExists,
    sdkVersion,
    writableProjects,
    canRealBuild: cmake.installed && hasGenerator && hasCompiler && picoSdkExists,
  };
}

const createProjectSchema = z.object({
  slug: z.string().regex(SLUG_REGEX, 'Slug must be lowercase letters, numbers, underscores, or hyphens'),
  name: z.string().min(1).max(80),
  description: z.string().max(600).optional(),
  architecture: z.enum(['rp2350-arm-s', 'rp2350-riscv']).optional(),
  presetId: z.string().optional(),
  sysClockMhz: z.number().int().min(12).max(250).optional(),
  enableUsbStdio: z.boolean().optional(),
  enableUartStdio: z.boolean().optional(),
  nodes: z.array(z.any()).optional(),
  edges: z.array(z.any()).optional(),
});

const saveProjectSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(600).default(''),
  architecture: z.enum(['rp2350-arm-s', 'rp2350-riscv']),
  sysClockMhz: z.number().int().min(12).max(250),
  enableUsbStdio: z.boolean().optional(),
  enableUartStdio: z.boolean().optional(),
  nodes: z.array(z.any()),
  edges: z.array(z.any()),
});

const buildRequestSchema = z.object({
  architecture: z.enum(['rp2350-arm-s', 'rp2350-riscv']).optional(),
});

process.on('unhandledRejection', (reason) => {
  serverLog('ERROR', 'process', 'Unhandled promise rejection', { error: String(reason) });
});

process.on('uncaughtException', (err) => {
  serverLog('ERROR', 'process', 'Uncaught exception', { error: err.message, stack: err.stack });
});

async function startServer(): Promise<void> {
  await seedDatabaseAndFolders();

  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Structured API request logging & correlation ID
  app.use((req, res, next) => {
    const reqId = crypto.randomBytes(6).toString('hex');
    res.setHeader('X-Request-Id', reqId);
    const start = Date.now();
    res.on('finish', () => {
      if (req.path.startsWith('/api/')) {
        const ms = Date.now() - start;
        const level = res.statusCode >= 500 ? 'ERROR' : res.statusCode >= 400 ? 'WARN' : 'INFO';
        serverLog(level, 'http', `${req.method} ${req.path}`, { reqId, status: res.statusCode, ms });
      }
    });
    next();
  });

  // Toolchain pre-check
  app.get('/api/system/toolchain', async (_req, res, next) => {
    try {
      res.json(await detectToolchain());
    } catch (err) {
      next(err);
    }
  });

  // Probe connected RP2350 devices via picotool
  app.get('/api/system/devices', async (_req, res) => {
    const tc = await detectToolchain();
    if (!tc.picotool.installed) {
      res.json({ picotoolInstalled: false, devices: [], note: 'picotool is not installed on this host.' });
      return;
    }
    try {
      const { stdout } = await execFileAsync('picotool', ['info', '-a'], { timeout: 5000 });
      res.json({ picotoolInstalled: true, rawOutput: stdout.trim(), devices: stdout.includes('RP2350') ? ['RP2350'] : [] });
    } catch (err) {
      res.json({ picotoolInstalled: true, devices: [], note: err instanceof Error ? err.message : 'No BOOTSEL device detected.' });
    }
  });

  // Pin conflict rules catalog
  app.get('/api/pin-rules', (_req, res) => {
    const rows = db.select().from(pinRules).all();
    res.json({ rules: rows });
  });

  // Presets
  app.get('/api/presets', (_req, res) => {
    const difficultyById = new Map(BUILTIN_PRESETS.map((p) => [p.id, p.difficulty || 'intermediate']));
    const rows = db.select().from(presets).all();
    res.json({
      presets: rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        description: r.description,
        category: r.category,
        difficulty: difficultyById.get(r.id) || 'intermediate',
        architecture: r.architecture,
        graph: JSON.parse(r.graphJson),
      })),
    });
  });

  // List projects
  app.get('/api/projects', (_req, res) => {
    const rows = db.select().from(projects).orderBy(desc(projects.updatedAt)).all();
    res.json({ projects: rows });
  });

  // Create project
  app.post('/api/projects', (req, res) => {
    const parsed = createProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project payload' });
      return;
    }
    const { slug, name, description, architecture, presetId, sysClockMhz, enableUsbStdio, enableUartStdio, nodes, edges } = parsed.data;
    const existing = db.select().from(projects).where(eq(projects.slug, slug)).get();
    if (existing) {
      res.status(409).json({ error: `Project "${slug}" already exists.` });
      return;
    }

    const preset = presetId
      ? BUILTIN_PRESETS.find((p) => p.id === presetId)
      : undefined;

    const now = new Date().toISOString();
    const graph: ProjectGraph = {
      id: slug,
      slug,
      name,
      description: description || preset?.description || 'Custom RP2350 schematic project',
      architecture: architecture || preset?.architecture || 'rp2350-arm-s',
      sysClockMhz: sysClockMhz ?? preset?.graph.sysClockMhz ?? 150,
      enableUsbStdio: enableUsbStdio ?? preset?.graph.enableUsbStdio ?? true,
      enableUartStdio: enableUartStdio ?? preset?.graph.enableUartStdio ?? false,
      nodes: nodes ? structuredClone(nodes) : preset ? structuredClone(preset.graph.nodes) : [],
      edges: edges ? structuredClone(edges) : preset ? structuredClone(preset.graph.edges) : [],
      updatedAt: now,
    };

    try {
      const { filesWritten } = writeProjectToDisk(graph);
      db.insert(projects).values({
        slug,
        name,
        description: graph.description,
        architecture: graph.architecture,
        sysClockMhz: graph.sysClockMhz,
        presetId: preset?.id || null,
        nodeCount: graph.nodes.length,
        edgeCount: graph.edges.length,
        lastBuildStatus: 'never',
        createdAt: now,
        updatedAt: now,
      }).run();

      res.status(201).json({ slug, graph, filesWritten, files: generateProjectFiles(graph) });
    } catch (err) {
      serverLog('ERROR', 'projects', 'Create failed', { slug, error: err instanceof Error ? err.message : String(err) });
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create project' });
    }
  });

  // Load project + generated files + real disk manifest
  app.get('/api/projects/:slug', (req, res) => {
    const slug = req.params.slug;
    const dir = resolveProjectDir(slug);
    if (!dir) {
      res.status(400).json({ error: 'Invalid project slug' });
      return;
    }
    const projectJsonPath = path.join(dir, 'project.json');
    if (!fs.existsSync(projectJsonPath)) {
      res.status(404).json({ error: `Project "${slug}" not found on disk.` });
      return;
    }
    try {
      const graph = JSON.parse(fs.readFileSync(projectJsonPath, 'utf8')) as ProjectGraph;
      const files = generateProjectFiles(graph);
      const record = db.select().from(projects).where(eq(projects.slug, slug)).get();
      const buildDir = path.join(dir, 'build');
      const hasUf2 = fs.existsSync(buildDir) && fs.readdirSync(buildDir).some((f) => f.endsWith('.uf2'));
      res.json({
        project: record || null,
        graph,
        files,
        diskFiles: listDiskFiles(dir),
        hasUf2,
        folderPath: `./projects/${slug}/`,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to read project' });
    }
  });

  // Real disk file manifest (with byte size & SHA-256)
  app.get('/api/projects/:slug/files', (req, res) => {
    const dir = resolveProjectDir(req.params.slug);
    if (!dir) {
      res.status(400).json({ error: 'Invalid project slug' });
      return;
    }
    if (!fs.existsSync(dir)) {
      res.status(404).json({ error: 'Project directory not found' });
      return;
    }
    res.json({ files: listDiskFiles(dir) });
  });

  // Build history
  app.get('/api/projects/:slug/builds', (req, res) => {
    const slug = req.params.slug;
    if (!resolveProjectDir(slug)) {
      res.status(400).json({ error: 'Invalid project slug' });
      return;
    }
    const rows = db
      .select()
      .from(buildHistory)
      .where(eq(buildHistory.projectSlug, slug))
      .orderBy(desc(buildHistory.id))
      .limit(20)
      .all();
    res.json({ builds: rows });
  });

  // Delete project (SQLite + bounded filesystem directory)
  app.delete('/api/projects/:slug', (req, res) => {
    const slug = req.params.slug;
    const dir = resolveProjectDir(slug);
    if (!dir) {
      res.status(400).json({ error: 'Invalid project slug' });
      return;
    }
    if (activeBuilds.has(slug)) {
      res.status(409).json({ error: 'Cannot delete project while build is in progress.' });
      return;
    }
    const allProjects = db.select().from(projects).all();
    if (allProjects.length <= 1) {
      res.status(400).json({ error: 'Cannot delete the last remaining project in workspace.' });
      return;
    }
    try {
      db.delete(buildHistory).where(eq(buildHistory.projectSlug, slug)).run();
      db.delete(projects).where(eq(projects.slug, slug)).run();
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
      serverLog('INFO', 'projects', `Deleted project ${slug}`);
      res.json({ deleted: true, slug });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete project' });
    }
  });

  // Save project graph & write generated Pico SDK files to disk
  app.put('/api/projects/:slug/save', (req, res) => {
    const slug = req.params.slug;
    const dir = resolveProjectDir(slug);
    if (!dir) {
      res.status(400).json({ error: 'Invalid project slug' });
      return;
    }
    const parsed = saveProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid schematic graph payload' });
      return;
    }

    const now = new Date().toISOString();
    const graph: ProjectGraph = {
      id: slug,
      slug,
      name: parsed.data.name,
      description: parsed.data.description,
      architecture: parsed.data.architecture,
      sysClockMhz: parsed.data.sysClockMhz,
      enableUsbStdio: parsed.data.enableUsbStdio,
      enableUartStdio: parsed.data.enableUartStdio,
      nodes: parsed.data.nodes,
      edges: parsed.data.edges,
      updatedAt: now,
    };

    try {
      const { filesWritten } = writeProjectToDisk(graph);
      const existing = db.select().from(projects).where(eq(projects.slug, slug)).get();
      if (existing) {
        db.update(projects)
          .set({
            name: graph.name,
            description: graph.description,
            architecture: graph.architecture,
            sysClockMhz: graph.sysClockMhz,
            nodeCount: graph.nodes.length,
            edgeCount: graph.edges.length,
            updatedAt: now,
          })
          .where(eq(projects.slug, slug))
          .run();
      } else {
        db.insert(projects).values({
          slug,
          name: graph.name,
          description: graph.description,
          architecture: graph.architecture,
          sysClockMhz: graph.sysClockMhz,
          nodeCount: graph.nodes.length,
          edgeCount: graph.edges.length,
          lastBuildStatus: 'never',
          createdAt: now,
          updatedAt: now,
        }).run();
      }

      const files = generateProjectFiles(graph);
      res.json({
        saved: true,
        updatedAt: now,
        folderPath: `./projects/${slug}/`,
        filesWritten,
        diskFiles: listDiskFiles(dir),
        files,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save project files' });
    }
  });

  // Real Pico SDK 2.x build endpoint with PIO pre-assembly validation, build lock, SSE streaming, and disconnect cleanup
  app.post('/api/projects/:slug/build', async (req, res) => {
    const slug = req.params.slug;
    const dir = resolveProjectDir(slug);
    if (!dir) {
      res.status(400).json({ error: 'Invalid project slug' });
      return;
    }
    if (activeBuilds.has(slug)) {
      res.status(409).json({ error: `A build is already running for "${slug}".` });
      return;
    }

    const bodyCheck = buildRequestSchema.safeParse(req.body || {});
    const requestedArch = bodyCheck.success ? bodyCheck.data.architecture : undefined;
    const projectJsonPath = path.join(dir, 'project.json');
    if (!fs.existsSync(projectJsonPath)) {
      res.status(404).json({ error: `Project "${slug}" does not exist.` });
      return;
    }

    activeBuilds.add(slug);
    let currentChild: ChildProcess | null = null;
    let clientClosed = false;

    const startTime = Date.now();
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    // Listen on `res` (not `req`): express.json() closes `req` as soon as the POST body is consumed.
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
        if (currentChild && !currentChild.killed) {
          serverLog('WARN', 'build', `Client disconnected; terminating child build process for ${slug}`);
          currentChild.kill();
        }
      }
    });

    const sendEvent = (type: string, message: string, extra?: Record<string, unknown>) => {
      if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ type, message, ts: new Date().toISOString(), ...extra })}\n\n`);
        (res as Response & { flush?: () => void }).flush?.();
      }
    };

    const logs: string[] = [];
    const log = (type: string, message: string) => {
      logs.push(message);
      sendEvent(type, message);
    };

    const finishResponse = () => {
      if (!res.writableEnded) res.end();
    };

    try {
      const graph = JSON.parse(fs.readFileSync(projectJsonPath, 'utf8')) as ProjectGraph;
      if (requestedArch) graph.architecture = requestedArch;

      serverLog('INFO', 'build', `Build started for ${slug} (${graph.architecture})`);

      const { filesWritten } = writeProjectToDisk(graph);
      const generated = generateProjectFiles(graph);

      log('info', `[studio] Wrote ${filesWritten.length} source files to ./projects/${slug}/`);
      log('info', `[studio] Target: PICO_BOARD=pico2 PICO_PLATFORM=${graph.architecture} (${graph.sysClockMhz} MHz)`);

      // Real pre-build PIO assembly check
      let pioErrorCount = 0;
      for (const pf of generated.pioFiles) {
        const asm = validateAndAssemblePio(pf.content);
        if (!asm.valid) {
          pioErrorCount += asm.errors.length;
          for (const err of asm.errors) {
            log('error', `[pio-asm] pio/${pf.filename}:${err.line} — ${err.message}`);
          }
        } else {
          log('info', `[pio-asm] pio/${pf.filename} OK (${asm.instructionCount}/32 instructions, side_set=${asm.sideSetBits}b, max_delay=${asm.maxDelay})`);
        }
      }

      if (pioErrorCount > 0) {
        const durationMs = Date.now() - startTime;
        const now = new Date().toISOString();
        db.update(projects).set({ lastBuildStatus: 'failed', lastBuildAt: now }).where(eq(projects.slug, slug)).run();
        db.insert(buildHistory).values({
          projectSlug: slug,
          platform: graph.architecture,
          status: 'failed',
          durationMs,
          uf2Bytes: 0,
          logExcerpt: logs.slice(-20).join('\n'),
          createdAt: now,
        }).run();
        serverLog('WARN', 'build', `Build aborted for ${slug}: ${pioErrorCount} PIO assembly error(s)`);
        sendEvent('done', `Build aborted: ${pioErrorCount} PIO assembly error(s). Fix them in Visual PIO Studio.`, {
          status: 'failed',
          durationMs,
          uf2Available: false,
        });
        finishResponse();
        return;
      }

      log('info', '[toolchain] Probing host build toolchain...');
      const toolchain = await detectToolchain();
      const targetCompiler = graph.architecture === 'rp2350-riscv' ? toolchain.riscvGcc : toolchain.armGcc;
      const detectedRiscvName = toolchain.riscvGcc.path
        ? toolchain.riscvGcc.path.split(/[\\/]/).pop()?.replace(/\.exe$/i, '') || 'riscv32-pico-elf-gcc'
        : 'riscv32-pico-elf-gcc';
      const targetCompilerName = graph.architecture === 'rp2350-riscv' ? detectedRiscvName : 'arm-none-eabi-gcc';
      const formatTool = (label: string, info: { installed: boolean; version: string | null; path: string | null }) =>
        info.installed
          ? `${label}: OK (${info.version || 'detected'} @ ${info.path || 'PATH'})`
          : `${label}: NOT FOUND`;

      log('info', `[toolchain] Host: ${process.platform}/${process.arch} | Node ${process.version}`);
      log('info', `[toolchain] ${formatTool('cmake', toolchain.cmake)}`);
      log('info', `[toolchain] ${formatTool('ninja', toolchain.ninja)}`);
      log('info', `[toolchain] ${formatTool('make', toolchain.make)}`);
      log('info', `[toolchain] ${formatTool(targetCompilerName, targetCompiler)}`);
      log(
        'info',
        toolchain.picoSdkExists
          ? `[toolchain] PICO_SDK_PATH: OK (${toolchain.sdkVersion ? `v${toolchain.sdkVersion} ` : ''}@ ${toolchain.picoSdkPath})`
          : `[toolchain] PICO_SDK_PATH: NOT FOUND (${toolchain.picoSdkPath || 'unset'})`
      );
      log('info', `[toolchain] ${formatTool('picotool', toolchain.picotool)}`);
      const pioasmInfo = await findPioasmOnHost();
      if (pioasmInfo.configDir) {
        log('info', `[toolchain] pioasm: OK (prebuilt @ ${pioasmInfo.exePath || pioasmInfo.configDir}, pioasm_DIR=${pioasmInfo.configDir})`);
      } else if (pioasmInfo.exePath) {
        log('info', `[toolchain] pioasm: OK (${pioasmInfo.exePath})`);
      } else {
        log('info', `[toolchain] pioasm: not found (Pico SDK will compile pioasm from source; requires host C++ compiler)`);
      }

      const buildDir = path.join(dir, 'build');
      fs.mkdirSync(buildDir, { recursive: true });

      const missing: string[] = [];
      if (!toolchain.cmake.installed) missing.push('cmake');
      if (!toolchain.ninja.installed && !toolchain.make.installed) missing.push('ninja/make');
      if (!targetCompiler.installed) missing.push(targetCompilerName);
      if (!toolchain.picoSdkExists) missing.push('PICO_SDK_PATH');

      if (missing.length > 0) {
        log('error', `[toolchain] Cannot compile .uf2 on this host — missing: ${missing.join(', ')}`);
        log('info', `[export] Use "Export ZIP" to download the validated Pico SDK 2.x project and compile locally:`);
        log('info', `         PICO_SDK_PATH=/path/to/pico-sdk cmake -B build -DPICO_PLATFORM=${graph.architecture} && cmake --build build`);

        const durationMs = Date.now() - startTime;
        const now = new Date().toISOString();
        db.update(projects)
          .set({ lastBuildStatus: 'missing_toolchain', lastBuildAt: now, updatedAt: now })
          .where(eq(projects.slug, slug))
          .run();
        db.insert(buildHistory).values({
          projectSlug: slug,
          platform: graph.architecture,
          status: 'missing_toolchain',
          durationMs,
          uf2Bytes: 0,
          logExcerpt: logs.slice(-20).join('\n'),
          createdAt: now,
        }).run();

        serverLog('WARN', 'build', `Build blocked for ${slug}: missing ${missing.join(', ')}`);
        sendEvent('done', `PIO validation passed; native compilation blocked (missing: ${missing.join(', ')}).`, {
          status: 'missing_toolchain',
          missingTools: missing,
          durationMs,
          uf2Available: false,
        });
        finishResponse();
        return;
      }

      const generator = toolchain.ninja.installed ? 'Ninja' : 'Unix Makefiles';
      const cmakeBin = toolchain.cmake.path || 'cmake';
      const cmakeSdkPath = (toolchain.picoSdkPath || '').replace(/\\/g, '/');
      const childEnv: NodeJS.ProcessEnv = {
        ...process.env,
        PICO_SDK_PATH: toolchain.picoSdkPath || process.env.PICO_SDK_PATH,
      };
      if (pioasmInfo.exePath) {
        const pioDir = path.dirname(pioasmInfo.exePath);
        const pathKey = Object.keys(childEnv).find((k) => k.toLowerCase() === 'path') || 'PATH';
        childEnv[pathKey] = childEnv[pathKey] ? `${pioDir}${path.delimiter}${childEnv[pathKey]}` : pioDir;
      }
      if (pioasmInfo.configDir) {
        childEnv.pioasm_DIR = pioasmInfo.configDir;
      }
      const formatCmd = (cmd: string, args: string[]) =>
        [cmd, ...args].map((a) => (a.includes(' ') ? `"${a}"` : a)).join(' ');

      const runStep = (stepName: string, cmd: string, args: string[], cwd: string) =>
        new Promise<number>((resolve) => {
          const stepStart = Date.now();
          let stdoutBuf = '';
          let stderrBuf = '';
          const flushLines = (streamType: 'stdout' | 'stderr', buf: string, isFinal = false): string => {
            const parts = buf.split(/\r?\n/);
            const rest = isFinal ? '' : (parts.pop() ?? '');
            for (const rawLine of parts) {
              const trimmed = rawLine.replace(/\r$/, '');
              if (trimmed.length > 0) log(streamType, trimmed);
            }
            return rest;
          };

          const child = spawn(cmd, args, {
            cwd,
            env: childEnv,
            shell: false,
            stdio: ['ignore', 'pipe', 'pipe'],
          });
          currentChild = child;
          child.stdout?.setEncoding('utf8');
          child.stderr?.setEncoding('utf8');
          child.stdout?.on('data', (chunk: string) => {
            stdoutBuf = flushLines('stdout', stdoutBuf + chunk);
          });
          child.stderr?.on('data', (chunk: string) => {
            stderrBuf = flushLines('stderr', stderrBuf + chunk);
          });
          child.on('close', (code, signal) => {
            flushLines('stdout', stdoutBuf, true);
            flushLines('stderr', stderrBuf, true);
            stdoutBuf = '';
            stderrBuf = '';
            currentChild = null;
            const elapsed = Date.now() - stepStart;
            log(
              code === 0 ? 'info' : 'error',
              `[${stepName}] Exited with code ${code ?? 'null'}${signal ? ` (signal ${signal})` : ''} in ${elapsed}ms`
            );
            resolve(code ?? 1);
          });
          child.on('error', (err) => {
            currentChild = null;
            log('error', `[${stepName}] Failed to spawn "${cmd}": ${err.message}`);
            resolve(1);
          });
        });

      const cfgArgs = [
        '-B', buildDir,
        '-S', dir,
        '-G', generator,
        `-DPICO_PLATFORM=${graph.architecture}`,
        '-DPICO_BOARD=pico2',
        `-DPICO_SDK_PATH=${cmakeSdkPath}`,
      ];
      if (pioasmInfo.configDir) {
        const cmakePioasmDir = pioasmInfo.configDir.replace(/\\/g, '/');
        cfgArgs.push(`-Dpioasm_DIR=${cmakePioasmDir}`);
        // Clear any stale failed source-build pioasm cache so CMake uses the prebuilt package cleanly.
        const stalePioasmBuild = path.join(buildDir, 'pioasm');
        if (fs.existsSync(stalePioasmBuild)) {
          const cacheFile = path.join(buildDir, 'CMakeCache.txt');
          const cacheText = fs.existsSync(cacheFile) ? fs.readFileSync(cacheFile, 'utf8') : '';
          if (!cacheText.includes(cmakePioasmDir)) {
            fs.rmSync(stalePioasmBuild, { recursive: true, force: true });
          }
        }
      }
      log('info', `[cmake] Configuring with "${generator}" (cwd: ${dir})`);
      log('info', `[cmake] $ ${formatCmd(cmakeBin, cfgArgs)}`);

      const cfgCode = await runStep('cmake', cmakeBin, cfgArgs, dir);
      if (cfgCode !== 0) {
        const durationMs = Date.now() - startTime;
        const now = new Date().toISOString();
        db.update(projects).set({ lastBuildStatus: 'failed', lastBuildAt: now }).where(eq(projects.slug, slug)).run();
        db.insert(buildHistory).values({
          projectSlug: slug,
          platform: graph.architecture,
          status: 'failed',
          durationMs,
          uf2Bytes: 0,
          logExcerpt: logs.slice(-20).join('\n'),
          createdAt: now,
        }).run();
        serverLog('ERROR', 'build', `CMake configure failed for ${slug}`, { code: cfgCode, durationMs });
        sendEvent('done', `CMake configuration failed (exit ${cfgCode}) in ${durationMs}ms.`, {
          status: 'failed',
          durationMs,
          uf2Available: false,
        });
        finishResponse();
        return;
      }

      const buildArgs = ['--build', buildDir, '--verbose'];
      log('info', `[build] Compiling RP2350 firmware...`);
      log('info', `[build] $ ${formatCmd(cmakeBin, buildArgs)}`);
      const buildCode = await runStep('build', cmakeBin, buildArgs, dir);
      const durationMs = Date.now() - startTime;
      const now = new Date().toISOString();

      const buildEntries = fs.existsSync(buildDir) ? fs.readdirSync(buildDir) : [];
      const uf2Files = buildEntries.filter((f) => f.endsWith('.uf2'));
      const uf2File = uf2Files[0] ? path.join(buildDir, uf2Files[0]) : null;
      const uf2Bytes = uf2File && fs.existsSync(uf2File) ? fs.statSync(uf2File).size : 0;

      if (buildCode === 0 && uf2File && uf2Bytes > 0) {
        const artifacts = buildEntries.filter((f) => /\.(uf2|elf|bin|hex|map)$/.test(f));
        for (const art of artifacts) {
          const sz = fs.statSync(path.join(buildDir, art)).size;
          log('info', `[artifact] build/${art} (${sz} bytes)`);
        }
        log('info', `[ok] Built ${uf2Files[0]} (${uf2Bytes} bytes)`);
        db.update(projects)
          .set({ lastBuildStatus: 'success', lastBuildAt: now, uf2Path: `/api/projects/${slug}/firmware.uf2` })
          .where(eq(projects.slug, slug))
          .run();
        db.insert(buildHistory).values({
          projectSlug: slug,
          platform: graph.architecture,
          status: 'success',
          durationMs,
          uf2Bytes,
          logExcerpt: logs.slice(-20).join('\n'),
          createdAt: now,
        }).run();
        serverLog('INFO', 'build', `Build succeeded for ${slug}`, { uf2Bytes, durationMs });
        sendEvent('done', `Build succeeded in ${durationMs}ms (${uf2Bytes} bytes).`, {
          status: 'success',
          durationMs,
          uf2Available: true,
          uf2Bytes,
          uf2Url: `/api/projects/${slug}/firmware.uf2`,
        });
      } else {
        if (buildCode === 0 && (!uf2File || uf2Bytes === 0)) {
          log('error', '[build] Compiler exited 0 but no non-empty .uf2 artifact was produced in build/.');
        } else if (logs.some((l) => l.includes('No CMAKE_CXX_COMPILER')) && logs.some((l) => l.includes('pioasm'))) {
          log(
            'error',
            '[hint] Pico SDK tried to build pioasm from source because prebuilt pioasm was not found and no host C++ compiler (MSVC/MinGW g++) is installed. Re-run scripts/install.ps1 to install prebuilt pioasm from pico-sdk-tools (sets pioasm_DIR automatically).'
          );
        }
        db.update(projects).set({ lastBuildStatus: 'failed', lastBuildAt: now }).where(eq(projects.slug, slug)).run();
        db.insert(buildHistory).values({
          projectSlug: slug,
          platform: graph.architecture,
          status: 'failed',
          durationMs,
          uf2Bytes: 0,
          logExcerpt: logs.slice(-20).join('\n'),
          createdAt: now,
        }).run();
        serverLog('ERROR', 'build', `Build failed for ${slug}`, { code: buildCode, durationMs });
        sendEvent('done', `Build failed (exit ${buildCode}) in ${durationMs}ms.`, {
          status: 'failed',
          durationMs,
          uf2Available: false,
        });
      }
      finishResponse();
    } catch (err) {
      serverLog('ERROR', 'build', 'Build threw unexpected error', { slug, error: err instanceof Error ? err.message : String(err) });
      sendEvent('error', err instanceof Error ? err.message : 'Unexpected build error');
      sendEvent('done', 'Build aborted due to error.', { status: 'failed', uf2Available: false });
      finishResponse();
    } finally {
      activeBuilds.delete(slug);
    }
  });

  // Download compiled UF2 firmware
  app.get('/api/projects/:slug/firmware.uf2', (req, res) => {
    const slug = req.params.slug;
    const dir = resolveProjectDir(slug);
    if (!dir) {
      res.status(400).json({ error: 'Invalid project slug' });
      return;
    }
    const buildDir = path.join(dir, 'build');
    if (!fs.existsSync(buildDir)) {
      res.status(404).json({ error: 'No build directory found. Compile with Pico SDK 2.x first.' });
      return;
    }
    const uf2Files = fs.readdirSync(buildDir).filter((f) => f.endsWith('.uf2'));
    if (uf2Files.length === 0) {
      res.status(404).json({ error: 'No compiled .uf2 artifact found on disk.' });
      return;
    }
    const uf2Path = path.resolve(buildDir, path.basename(uf2Files[0]));
    if (!uf2Path.startsWith(buildDir + path.sep)) {
      res.status(403).json({ error: 'Forbidden path' });
      return;
    }
    res.download(uf2Path, `${slug}.uf2`);
  });

  // Attempt picotool flashing in BOOTSEL mode
  function findBootselDrive(): string | null {
    const candidates: string[] = [];
    if (process.platform === 'win32') {
      for (let code = 68; code <= 90; code++) {
        // D:\ through Z:\
        candidates.push(`${String.fromCharCode(code)}:\\`);
      }
    } else if (process.platform === 'darwin') {
      const volRoot = '/Volumes';
      if (fs.existsSync(volRoot)) {
        for (const entry of fs.readdirSync(volRoot)) {
          candidates.push(path.join(volRoot, entry));
        }
      }
    } else {
      const user = os.userInfo().username;
      const roots = [`/media/${user}`, `/run/media/${user}`, '/media', '/mnt'];
      for (const root of roots) {
        if (!fs.existsSync(root)) continue;
        try {
          for (const entry of fs.readdirSync(root)) {
            candidates.push(path.join(root, entry));
          }
        } catch {
          // ignore unreadable mount root
        }
      }
    }

    for (const dirPath of candidates) {
      const infoPath = path.join(dirPath, 'INFO_UF2.TXT');
      try {
        if (!fs.existsSync(infoPath)) continue;
        const text = fs.readFileSync(infoPath, 'utf8');
        if (/RP2350|RPI-RP2|Pico|UF2 Bootloader/i.test(text)) {
          return dirPath;
        }
      } catch {
        // ignore unready/unreadable drives
      }
    }
    return null;
  }

  app.post('/api/projects/:slug/flash', async (req, res) => {
    const slug = req.params.slug;
    const dir = resolveProjectDir(slug);
    if (!dir) {
      res.status(400).json({ error: 'Invalid project slug' });
      return;
    }
    if (activeBuilds.has(slug)) {
      res.status(409).json({ ok: false, error: `Cannot flash "${slug}" while a build is still in progress.` });
      return;
    }
    const buildDir = path.join(dir, 'build');
    const uf2Files = fs.existsSync(buildDir) ? fs.readdirSync(buildDir).filter((f) => f.endsWith('.uf2')) : [];
    if (uf2Files.length === 0) {
      res.status(404).json({ ok: false, error: 'No compiled .uf2 firmware available. Click Build first.' });
      return;
    }
    const uf2Name = path.basename(uf2Files[0]);
    const uf2Path = path.resolve(buildDir, uf2Name);
    if (!uf2Path.startsWith(buildDir + path.sep)) {
      res.status(403).json({ ok: false, error: 'Invalid firmware path' });
      return;
    }

    const uf2Bytes = fs.statSync(uf2Path).size;

    // Stream live flash progress via Server-Sent Events
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let closed = false;
    let currentChild: ChildProcess | null = null;
    res.on('close', () => {
      if (!res.writableEnded) {
        closed = true;
        if (currentChild) {
          currentChild.kill();
          currentChild = null;
        }
      }
    });

    const stripAnsi = (text: string) => text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
    const sendSse = (type: string, data: Record<string, unknown>) => {
      if (closed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
      (res as unknown as { flush?: () => void }).flush?.();
    };
    const logFlash = (level: 'info' | 'warn' | 'error' | 'success' | 'stdout' | 'stderr', message: string, progressKey?: string) => {
      sendSse('log', progressKey ? { level, message, progressKey } : { level, message });
    };
    const finishFlash = (payload: Record<string, unknown>) => {
      sendSse('done', payload);
      if (!res.writableEnded) res.end();
    };

    logFlash('info', `Starting direct flash: ${uf2Name} (${uf2Bytes} bytes)...`);

    const toolchain = await detectToolchain();
    let picotoolErr: string | null = null;

    if (toolchain.picotool.installed) {
      const picotoolBin = toolchain.picotool.path || 'picotool';
      logFlash('info', `Flashing via picotool (load -f -x ${uf2Name})...`);

      const exitCode = await new Promise<number>((resolve) => {
        let stderrTail = '';
        let lineBuf = '';
        let lastWasProgress = false;

        const emitParsedLine = (raw: string, isCarriageReturn: boolean) => {
          const clean = stripAnsi(raw).trimEnd();
          if (!clean.trim()) return;
          const isProgress = isCarriageReturn || /^\s*Loading into Flash:/i.test(clean);
          if (isProgress) {
            lastWasProgress = true;
            logFlash('info', clean.trim(), 'picotool-progress');
          } else {
            lastWasProgress = false;
            logFlash('info', clean.trim());
          }
        };

        const consumeChunk = (chunk: string) => {
          for (let i = 0; i < chunk.length; i++) {
            const ch = chunk[i];
            if (ch === '\r') {
              // Handle CRLF cleanly as a single newline
              if (chunk[i + 1] === '\n') {
                i++;
                emitParsedLine(lineBuf, false);
              } else {
                emitParsedLine(lineBuf, true);
              }
              lineBuf = '';
            } else if (ch === '\n') {
              emitParsedLine(lineBuf, lastWasProgress && /^\s*Loading into Flash:/i.test(lineBuf));
              lineBuf = '';
            } else {
              lineBuf += ch;
            }
          }
          // Flush active in-flight progress bar immediately even before CR/LF arrives
          if (/^\s*Loading into Flash:.*%\s*$/i.test(lineBuf)) {
            emitParsedLine(lineBuf, true);
            lineBuf = '';
          }
        };

        const child = spawn(picotoolBin, ['load', '-f', '-x', uf2Path], {
          stdio: ['ignore', 'pipe', 'pipe'],
          shell: false,
        });
        currentChild = child;
        child.stdout?.setEncoding('utf8');
        child.stderr?.setEncoding('utf8');
        child.stdout?.on('data', (chunk: string) => consumeChunk(chunk));
        child.stderr?.on('data', (chunk: string) => {
          stderrTail = (stderrTail + stripAnsi(chunk)).slice(-400);
          consumeChunk(chunk);
        });
        child.on('error', (err) => {
          currentChild = null;
          picotoolErr = err.message;
          resolve(1);
        });
        child.on('close', (code) => {
          if (lineBuf.trim()) emitParsedLine(lineBuf, false);
          lineBuf = '';
          currentChild = null;
          if (code !== 0 && !picotoolErr) {
            picotoolErr = stderrTail.trim() || `picotool exited with code ${code ?? 'unknown'}`;
          }
          resolve(code ?? 1);
        });
      });

      if (exitCode === 0) {
        finishFlash({ ok: true, method: 'picotool', message: `Flash complete via picotool (${uf2Name}).` });
        return;
      }
      if (closed) return;
      logFlash('warn', `picotool did not finish (${picotoolErr || 'no device found'}); checking for BOOTSEL USB drive...`);
    } else {
      logFlash('warn', 'picotool is not installed on host; checking for RP2350 BOOTSEL USB drive...');
    }

    // Automatic fallback: copy directly to a mounted RP2350 / RPI-RP2 BOOTSEL USB drive (no Zadig driver needed)
    const bootselDrive = findBootselDrive();
    if (bootselDrive) {
      try {
        logFlash('info', `Detected BOOTSEL drive ${bootselDrive}. Copying ${uf2Name}...`);
        const destPath = path.join(bootselDrive, uf2Name);
        fs.copyFileSync(uf2Path, destPath);
        finishFlash({
          ok: true,
          method: 'bootsel',
          target: bootselDrive,
          message: `Copied ${uf2Name} directly to ${bootselDrive}. Pico 2 is flashing & rebooting.`,
        });
        return;
      } catch (err) {
        const copyMsg = err instanceof Error ? err.message : 'Failed to copy .uf2 to BOOTSEL drive.';
        finishFlash({
          ok: false,
          error: `Detected BOOTSEL drive ${bootselDrive}, but copy failed: ${copyMsg}`,
        });
        return;
      }
    }

    if (!toolchain.picotool.installed) {
      finishFlash({
        ok: false,
        error: 'No RP2350 BOOTSEL drive detected and picotool is not installed on the server host. Hold BOOTSEL while plugging in Pico 2, or download .uf2 from the Flash menu.',
      });
      return;
    }

    finishFlash({
      ok: false,
      error: `Direct flash failed (${picotoolErr || 'no device found'}). Hold BOOTSEL while plugging in Pico 2 so the RP2350 drive mounts (auto-copy needs no Zadig driver), or install WinUSB via Zadig for picotool.`,
    });
  });

  // Real binary .zip archive export of the Pico SDK 2.x project
  app.get('/api/projects/:slug/export.zip', (req, res) => {
    const slug = req.params.slug;
    const dir = resolveProjectDir(slug);
    if (!dir) {
      res.status(400).json({ error: 'Invalid project slug' });
      return;
    }
    const projectJsonPath = path.join(dir, 'project.json');
    if (!fs.existsSync(projectJsonPath)) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    try {
      const graph = JSON.parse(fs.readFileSync(projectJsonPath, 'utf8')) as ProjectGraph;
      writeProjectToDisk(graph);
      const generated = generateProjectFiles(graph);
      const readme = [
        `# ${graph.name} (Raspberry Pi Pico 2 / RP2350A)`,
        ``,
        `Target platform: \`${graph.architecture}\``,
        `System clock: \`${graph.sysClockMhz} MHz\``,
        ``,
        `## Build with Pico SDK 2.x`,
        `\`\`\``,
        `export PICO_SDK_PATH=/path/to/pico-sdk`,
        `cmake -B build -DPICO_PLATFORM=${graph.architecture}`,
        `cmake --build build`,
        `\`\`\``,
        ``,
        `## Flash to Pico 2 (BOOTSEL mode)`,
        `\`\`\``,
        `picotool load -f build/${slug}.uf2`,
        `\`\`\``,
      ].join('\n');

      const entries = [
        { path: `${slug}/README.md`, content: readme },
        { path: `${slug}/project.json`, content: JSON.stringify(graph, null, 2) },
        { path: `${slug}/CMakeLists.txt`, content: generated.cmakeLists },
        { path: `${slug}/src/main.c`, content: generated.mainC },
        { path: `${slug}/src/schematic_init.h`, content: generated.schematicInitH },
        { path: `${slug}/src/generated/peripherals.c`, content: generated.peripheralsC },
        ...generated.pioFiles.map((pf) => ({
          path: `${slug}/pio/${sanitizeFilename(pf.filename)}`,
          content: pf.content,
        })),
      ];

      const zipBuf = createZipBuffer(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.zip"`);
      res.setHeader('Content-Length', String(zipBuf.length));
      res.send(zipBuf);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to build ZIP archive' });
    }
  });

  // Global API error handler
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error';
    serverLog('ERROR', 'api', message);
    res.status(500).json({ error: message });
  });

  // Mount Vite in dev or serve built assets in prod
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    serverLog('INFO', 'boot', `RP2350 Creator Studio listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  serverLog('ERROR', 'boot', 'Fatal startup failure', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});

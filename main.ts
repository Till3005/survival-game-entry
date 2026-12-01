import { cpSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

function collectFiles(dir: string, baseDir: string = dir, fileList: Array<{ path: string; size: number }> = []): Array<{ path: string; size: number }> {
    if (!statSync(dir).isDirectory()) return fileList;
    const entries = readdirSync(dir);
    for (const entry of entries) {
        const fullPath = join(dir, entry);
        const stats = statSync(fullPath);
        if (stats.isDirectory()) {
            collectFiles(fullPath, baseDir, fileList);
        } else if (stats.isFile()) {
            fileList.push({
                path: relative(baseDir, fullPath),
                size: stats.size
            });
        }
    }
    return fileList;
}

let dossierWritten = false;

function main() {
    const here = dirname(fileURLToPath(import.meta.url));

    const outDir = process.env.MAKEFUN_OUTPUT_DIR?.trim() ?? '';
    if (outDir === '') throw new Error('MAKEFUN_OUTPUT_DIR is not set');

    const gameDest = join(outDir, 'game');
    const screenshotsDest = join(outDir, 'screenshots');

    cpSync(join(here, 'game'), gameDest, { recursive: true, force: true });
    cpSync(join(here, 'screenshots'), screenshotsDest, { recursive: true, force: true });

    const allFiles: Array<{ path: string; size: number }> = [];
    try {
        allFiles.push(...collectFiles(gameDest, outDir));
    } catch {}
    try {
        allFiles.push(...collectFiles(screenshotsDest, outDir));
    } catch {}

    for (const file of allFiles) {
        console.log(`${file.path}: ${file.size} bytes`);
    }

    const dossierData = buildDossier(outDir, {
        text_max_bytes: 163840,
        screenshots: { max: 4, max_bytes: 262144 },
        game_max_files: 993,
        game_max_bytes: 50331648
    });

    const dossierPath = join(outDir, 'dossier.json');
    try {
        writeFileSync(dossierPath, dossierData);
    } catch {
        rmSync(dossierPath, { force: true });
        writeFileSync(dossierPath, dossierData);
    }
    dossierWritten = true;

    const totalSize = allFiles.reduce((acc, f) => acc + f.size, 0);
    console.log(`Summary: Copied ${allFiles.length} files totaling ${totalSize} bytes to ${outDir}`);
}

try {
    main();
} catch (err) {
    console.error('main failed:', err);
    if (!dossierWritten) throw err;
}

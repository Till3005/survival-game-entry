import { cpSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'fs';
import { join, relative } from 'path';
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

function main() {
    const outDir = process.env.MAKEFUN_OUTPUT_DIR?.trim() || './output';
    mkdirSync(outDir, { recursive: true });

    const gameDest = join(outDir, 'game');
    const screenshotsDest = join(outDir, 'screenshots');

    cpSync('./game', gameDest, { recursive: true, force: true });
    cpSync('./screenshots', screenshotsDest, { recursive: true, force: true });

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
        game_max_files: 64
    });

    writeFileSync(join(outDir, 'dossier.json'), JSON.stringify(dossierData, null, 2), 'utf-8');

    const totalSize = allFiles.reduce((acc, f) => acc + f.size, 0);
    console.log(`Summary: Copied ${allFiles.length} files totaling ${totalSize} bytes to ${outDir}`);
}

main();

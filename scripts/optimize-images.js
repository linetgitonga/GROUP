const path = require('path');
const fs = require('fs');
// sharp is lazy-loaded inside main() after VERCEL check so Vercel build doesn't crash when optional deps are omitted
let sharp = null;

const ROOT = path.join(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'img');
const OUT_DIR = path.join(ROOT, 'img', 'optimized');
const CLASS_JSON = path.join(ROOT, 'data', 'class.json');

const SRC_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const MAX_WIDTH = 800;
const QUALITY = 70;

async function main() {
    // Skip heavy optimization on Vercel — optimized images are already committed
    if (process.env.VERCEL) {
        console.log('VERCEL env detected — skipping image optimization (using prebuilt img/optimized/).');
        return;
    }

    try {
        sharp = require('sharp');
    } catch (e) {
        console.log('sharp not available (' + e.message.split('\n')[0] + ') — skipping optimization, using prebuilt img/optimized/.');
        return;
    }

    if (!fs.existsSync(SRC_DIR)) {
        console.log(`Source dir ${SRC_DIR} not found — skipping.`);
        return;
    }

    fs.mkdirSync(OUT_DIR, { recursive: true });

    const files = fs.readdirSync(SRC_DIR).filter((f) => {
        const full = path.join(SRC_DIR, f);
        return fs.statSync(full).isFile() && SRC_EXTS.has(path.extname(f).toLowerCase());
    });

    let totalIn = 0;
    let totalOut = 0;
    let done = 0;
    const mapping = {};

    for (const file of files) {
        const src = path.join(SRC_DIR, file);
        const base = path.basename(file, path.extname(file));
        const outName = base + '.jpg';
        const out = path.join(OUT_DIR, outName);

        const srcStat = fs.statSync(src);
        totalIn += srcStat.size;

        let skip = false;
        try {
            const outStat = fs.statSync(out);
            if (outStat.size > 0 && outStat.mtimeMs >= srcStat.mtimeMs) {
                skip = true;
                totalOut += outStat.size;
            }
        } catch (e) { /* no output yet */ }

        if (!skip) {
            try {
                try { fs.unlinkSync(out); } catch (e) { /* fresh start */ }
                await sharp(src)
                    .rotate()
                    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
                    .flatten({ background: '#ffffff' })
                    .jpeg({ quality: QUALITY, mozjpeg: true })
                    .toFile(out);
                const outSize = fs.statSync(out).size;
                if (outSize === 0) throw new Error('empty output');
                totalOut += outSize;
                done++;
            } catch (err) {
                try { fs.unlinkSync(out); } catch (e) { /* ignore */ }
                console.log(`  ! skipped ${file}: ${err.message.split('\n')[0]}`);
                continue;
            }
        }
        mapping['img/' + file] = 'img/optimized/' + outName;
    }

    // Point class.json at the optimized files (idempotent).
    if (fs.existsSync(CLASS_JSON)) {
        const people = JSON.parse(fs.readFileSync(CLASS_JSON, 'utf8'));
        let rewrote = 0;
        for (const p of people) {
            if (p.image && mapping[p.image]) {
                p.image = mapping[p.image];
                rewrote++;
            }
        }
        fs.writeFileSync(CLASS_JSON, JSON.stringify(people, null, 2), 'utf8');
        console.log(`Rewrote ${rewrote} image paths → img/optimized/`);
    }

    const inMB = (totalIn / 1048576).toFixed(1);
    const outMB = (totalOut / 1048576).toFixed(1);
    console.log(`Optimized ${done} images (${files.length - done} up-to-date). ${inMB} MB → ${outMB} MB`);
}

main().catch((err) => {
    console.error('optimize-images failed:', err.message);
    process.exit(1);
});

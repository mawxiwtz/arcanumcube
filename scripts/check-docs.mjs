import { readFile, access } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
const { workspaces } = JSON.parse(await readFile('package.json', 'utf8'));
for (const dir of ['.', ...workspaces]) {
    for (const name of ['README', 'docs/SPECS', ...(dir === '.' ? ['docs/README.plugins'] : [])]) {
        for (const lang of ['', '.ja']) {
            const file = resolve(dir, name + lang + '.md');
            const text = await readFile(file, 'utf8');
            if (/resetAnimation:|@arcanumcube\/(core\/(solver|node)|arcanumcube\/scan)/.test(text))
                throw new Error('Retired API in ' + file);
            if (text.split('```').length % 2 === 0) throw new Error('Unclosed code block ' + file);
            for (const [, url] of text.matchAll(/\]\(([^)]+)\)/g)) {
                if (/^[a-z]+:/.test(url)) continue;
                const [path, hash] = url.split('#');
                const target = path ? resolve(dirname(file), path) : file;
                await access(target);
                if (hash) {
                    const headings = (await readFile(target, 'utf8'))
                        .split('\n')
                        .filter((line) => line.startsWith('#'))
                        .map((line) =>
                            line
                                .replace(/^#+ +/, '')
                                .toLowerCase()
                                .replace(/[^\p{L}\p{N} _-]/gu, '')
                                .replaceAll(' ', '-'),
                        );
                    if (!headings.includes(decodeURIComponent(hash))) throw new Error(file + ' broken link ' + url);
                }
            }
        }
    }
}
console.log('Bilingual documentation links verified.');

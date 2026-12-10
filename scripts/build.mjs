import { createHash } from 'node:crypto'
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const destination = new URL('../dist/', import.meta.url)
const root = new URL('../', import.meta.url)
const core = new URL('node_modules/@orca-so/whirlpools-core/dist/browser/', root)

await rm(destination, { recursive: true, force: true })
await mkdir(new URL('vendor/', destination), { recursive: true })

await Promise.all([
  ...['index.html', 'styles.css', 'src', 'fixtures'].map((path) => cp(
    new URL(path, root), new URL(path, destination), { recursive: true },
  )),
  ...['orca_whirlpools_core_js_bindings_bg.js', 'orca_whirlpools_core_js_bindings_bg.wasm'].map((asset) => cp(
    new URL(asset, core), new URL(`vendor/${asset}`, destination),
  )),
])

const output = fileURLToPath(destination)
const files = await readdir(output, { recursive: true, withFileTypes: true })
const shellPaths = files.filter((entry) => entry.isFile())
  .map(({ name, parentPath }) => relative(output, resolve(parentPath, name)).replaceAll('\\', '/'))
  .sort()
const worker = await readFile(new URL('app-shell-worker.js', import.meta.url), 'utf8')
const hash = createHash('sha256').update(worker).update(JSON.stringify(shellPaths))
const assets = await Promise.all(shellPaths.map((path) => readFile(new URL(path, destination))))
for (const asset of assets) hash.update(asset)
const shellVersion = hash.digest('hex')
await writeFile(new URL('sw.js', destination),
  `const shellVersion = ${JSON.stringify(shellVersion)}\nconst shellPaths = ${JSON.stringify(shellPaths)}\n${worker}`)

import { cp, mkdir, rm } from 'node:fs/promises'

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

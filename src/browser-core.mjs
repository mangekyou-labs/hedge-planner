// Load the published Orca core bindings in the browser without an external CDN.
import * as bindings from '../vendor/orca_whirlpools_core_js_bindings_bg.js'

const binary = new URL('../vendor/orca_whirlpools_core_js_bindings_bg.wasm', import.meta.url)
const response = await fetch(binary)
const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {
  './orca_whirlpools_core_js_bindings_bg.js': bindings,
})
bindings.__wbg_set_wasm(instance.exports)

export const { collectFeesQuote, tickIndexToSqrtPrice } = bindings

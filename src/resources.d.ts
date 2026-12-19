declare module '*.wasm' {
  const module: WebAssembly.Module
  export default module
}

// These exact imports use the Wrangler Text/Data rules. Vite uses ?raw and ?url.
declare module '@amansanoj/brand/assets/logo.svg' {
  const logo: string
  export default logo
}
declare module '@fontsource/instrument-sans/files/instrument-sans-latin-600-normal.woff' {
  const bytes: ArrayBuffer
  export default bytes
}
declare module '@fontsource/geist-sans/files/geist-sans-latin-500-normal.woff' {
  const bytes: ArrayBuffer
  export default bytes
}

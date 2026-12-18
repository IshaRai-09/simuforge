
import * as THREE from 'three'

type ProceduralMaterialMaps = {
  map?: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
  roughnessMap: THREE.CanvasTexture
}

const textureCache = new Map<string, ProceduralMaterialMaps>()

function makeCanvas(
  size = 256
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size

  const ctx = canvas.getContext('2d')!

  return [canvas, ctx]
}

function makeBrushedMetalTextures(
  seed = 1
): ProceduralMaterialMaps {
  const key = `metal-${seed}`

  if (textureCache.has(key)) {
    return textureCache.get(key)!
  }

  const size = 256

  const [bumpCanvas, bCtx] = makeCanvas(size)
  const [roughCanvas, rCtx] = makeCanvas(size)

  bCtx.fillStyle = '#808080'
  bCtx.fillRect(0, 0, size, size)

  rCtx.fillStyle = '#555555'
  rCtx.fillRect(0, 0, size, size)

  for (let y = 0; y < size; y++) {
    const v =
      115 +
      ((Math.sin(y * 1.7 + seed) * 43758.5453) % 1) * 28

    const rv =
      70 +
      ((Math.cos(y * 2.3 + seed) * 19341.23) % 1) * 40

    bCtx.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`
    bCtx.fillRect(0, y, size, 1)

    rCtx.fillStyle = `rgb(${rv | 0},${rv | 0},${rv | 0})`
    rCtx.fillRect(0, y, size, 1)
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  const roughnessMap = new THREE.CanvasTexture(roughCanvas)

  for (const texture of [bumpMap, roughnessMap]) {
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    texture.repeat.set(2, 2)
  }

  const entry: ProceduralMaterialMaps = {
    bumpMap,
    roughnessMap,
  }

  textureCache.set(key, entry)

  return entry
}

function makeCarbonFibreTextures(): ProceduralMaterialMaps {
  const key = 'carbon'

  if (textureCache.has(key)) {
    return textureCache.get(key)!
  }

  const size = 128

  const [colCanvas, cCtx] = makeCanvas(size)
  const [bumpCanvas, bCtx] = makeCanvas(size)
  const [roughCanvas, rCtx] = makeCanvas(size)

  const cell = 16

  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const diag = ((x / cell + y / cell) % 2) === 0

      cCtx.fillStyle = diag ? '#1e2430' : '#11161f'
      cCtx.fillRect(x, y, cell, cell)

      bCtx.fillStyle = diag ? '#b0b0b0' : '#606060'
      bCtx.fillRect(x, y, cell, cell)

      rCtx.fillStyle = diag ? '#505050' : '#909090'
      rCtx.fillRect(x, y, cell, cell)
    }
  }

  const map = new THREE.CanvasTexture(colCanvas)
  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  const roughnessMap = new THREE.CanvasTexture(roughCanvas)

  for (const texture of [map, bumpMap, roughnessMap]) {
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    texture.repeat.set(6, 6)
  }

  const entry: ProceduralMaterialMaps = {
    map,
    bumpMap,
    roughnessMap,
  }

  textureCache.set(key, entry)

  return entry
}

function makePolymerTextures(): ProceduralMaterialMaps {
  const key = 'polymer'

  if (textureCache.has(key)) {
    return textureCache.get(key)!
  }

  const size = 128

  const [bumpCanvas, bCtx] = makeCanvas(size)
  const [roughCanvas, rCtx] = makeCanvas(size)

  bCtx.fillStyle = '#808080'
  bCtx.fillRect(0, 0, size, size)

  rCtx.fillStyle = '#999999'
  rCtx.fillRect(0, 0, size, size)

  for (let i = 0; i < 900; i++) {
    const x = (i * 73) % size
    const y = (i * 137) % size

    bCtx.fillStyle = i % 2 === 0 ? '#929292' : '#6e6e6e'
    bCtx.fillRect(x, y, 2, 2)
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  const roughnessMap = new THREE.CanvasTexture(roughCanvas)

  for (const texture of [bumpMap, roughnessMap]) {
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    texture.repeat.set(4, 4)
  }

  const entry: ProceduralMaterialMaps = {
    bumpMap,
    roughnessMap,
  }

  textureCache.set(key, entry)

  return entry
}

export function getProceduralMaterialMaps(
  materialName: string
): ProceduralMaterialMaps | null {
  if (typeof document === 'undefined') {
    return null
  }

  const lower = materialName.toLowerCase()

  if (lower.includes('carbon')) {
    return makeCarbonFibreTextures()
  }

  if (lower.includes('plastic') || lower.includes('polymer')) {
    return makePolymerTextures()
  }

  return makeBrushedMetalTextures(
    lower.includes('steel') ? 2 : 1
  )
}

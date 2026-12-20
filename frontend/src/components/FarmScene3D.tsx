import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { cn } from '@/lib/utils'

/**
 * A live, realistic 3D village farm drawn with three.js.
 * Physical sky with sun and clouds, image-based lighting, soft shadows and haze.
 * Patchwork fields painted with furrows and soil grain, standing crops, trees that sway,
 * a village with water tanks on the roofs, a pond that reflects the sky, and two tractors at work.
 * The camera drifts on its own, leans toward the mouse and rises as the page scrolls.
 * Reduced motion: one still frame. Hidden tab: the loop stops.
 */

// ---------- helpers ----------
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}
const hash2 = (x: number, z: number) => {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return n - Math.floor(n)
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
function vnoise(x: number, z: number) {
  const xi = Math.floor(x)
  const zi = Math.floor(z)
  const xf = x - xi
  const zf = z - zi
  const u = xf * xf * (3 - 2 * xf)
  const v = zf * zf * (3 - 2 * zf)
  const a = hash2(xi, zi)
  const b = hash2(xi + 1, zi)
  const c = hash2(xi, zi + 1)
  const d = hash2(xi + 1, zi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

const WORLD = 220 // terrain size in units
const FIELD_R = 34 // farmland radius; hills rise beyond it

function height(x: number, z: number) {
  const d = Math.hypot(x, z)
  const gentle = (vnoise(x * 0.05, z * 0.05) - 0.5) * 0.8
  const hillMask = smooth(FIELD_R - 2, FIELD_R + 40, d)
  const hills = hillMask * (3 + 8 * vnoise(x * 0.03 + 7, z * 0.03) + 2.5 * vnoise(x * 0.09, z * 0.09))
  return gentle + hills
}

// ---------- fields ----------
type FieldKind = 'wheatGold' | 'wheatGreen' | 'mustard' | 'ploughed' | 'stubble' | 'cane' | 'fallow' | 'paddy'
const FIELD_COLORS: Record<FieldKind, [string, string]> = {
  // [base, furrow shade] in muted, natural tones
  wheatGold: ['#b8933f', '#9a7930'],
  wheatGreen: ['#5f7c2e', '#4c6724'],
  mustard: ['#c4a82a', '#9f8920'],
  ploughed: ['#6b4c33', '#523826'],
  stubble: ['#9c8455', '#836c44'],
  cane: ['#3f6127', '#324f1f'],
  fallow: ['#7a7f45', '#666b38'],
  paddy: ['#557f34', '#456b29'],
}
const KINDS: FieldKind[] = ['wheatGold', 'wheatGreen', 'mustard', 'ploughed', 'stubble', 'cane', 'wheatGreen', 'fallow', 'paddy', 'wheatGold', 'ploughed']
type Field = { x0: number; x1: number; z0: number; z1: number; kind: FieldKind; rowsAlongX: boolean; gap: number }

function makeFields(r: () => number): Field[] {
  const fields: Field[] = []
  let x = -FIELD_R - 4
  while (x < FIELD_R + 4) {
    const w = 6 + r() * 6
    let z = -FIELD_R - 4 - r() * 4
    while (z < FIELD_R + 4) {
      const d = 5 + r() * 7
      const cx = x + w / 2
      const cz = z + d / 2
      if (Math.hypot(cx, cz) < FIELD_R - 1) {
        fields.push({ x0: x, x1: x + w, z0: z, z1: z + d, kind: KINDS[Math.floor(r() * KINDS.length)], rowsAlongX: r() > 0.5, gap: 0.45 + r() * 0.25 })
      }
      z += d
    }
    x += w
  }
  return fields
}

// ---------- textures ----------
function noiseCanvas(size: number, seed: number, scale: number) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = vnoise(x * scale + seed, y * scale) * 0.6 + vnoise(x * scale * 3.1, y * scale * 3.1 + seed) * 0.4
      const g = Math.round(n * 255)
      const i = (y * size + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = g
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}

function paintGround(size: number, fields: Field[], roads: THREE.Curve<THREE.Vector3>[], pond: { x: number; z: number; r: number }) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const k = size / WORLD
  const px = (x: number) => (x + WORLD / 2) * k
  const pz = (z: number) => (z + WORLD / 2) * k

  // Meadow and hill grass
  ctx.fillStyle = '#6c7c3c'
  ctx.fillRect(0, 0, size, size)
  const g = ctx.createRadialGradient(px(0), pz(0), FIELD_R * k, px(0), pz(0), (WORLD / 2) * k)
  g.addColorStop(0, 'rgba(120,140,70,0)')
  g.addColorStop(1, 'rgba(70,95,50,0.55)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)

  // Darker and drier patches across the meadow
  for (let i = 0; i < 160; i++) {
    const x = (hash2(i, 3) - 0.5) * WORLD
    const z = (hash2(7, i) - 0.5) * WORLD
    const rad = (4 + hash2(i, i) * 14) * k
    const pg2 = ctx.createRadialGradient(px(x), pz(z), 0, px(x), pz(z), rad)
    const tone = i % 3 === 0 ? '150,140,80' : '50,70,35'
    pg2.addColorStop(0, `rgba(${tone},0.35)`)
    pg2.addColorStop(1, `rgba(${tone},0)`)
    ctx.fillStyle = pg2
    ctx.fillRect(px(x) - rad, pz(z) - rad, rad * 2, rad * 2)
  }

  // Fields with furrows, inside a ragged boundary
  ctx.save()
  ctx.beginPath()
  for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.05) {
    const rr = (FIELD_R + 2 + (vnoise(Math.cos(a) * 3 + 5, Math.sin(a) * 3) - 0.5) * 6) * k
    const X = px(0) + Math.cos(a) * rr
    const Y = pz(0) + Math.sin(a) * rr
    if (a === 0) ctx.moveTo(X, Y)
    else ctx.lineTo(X, Y)
  }
  ctx.clip()
  for (const f of fields) {
    const [base, row] = FIELD_COLORS[f.kind]
    const x0 = px(f.x0) + 0.35 * k
    const z0 = pz(f.z0) + 0.35 * k
    const w = (f.x1 - f.x0 - 0.7) * k
    const h = (f.z1 - f.z0 - 0.7) * k
    ctx.fillStyle = base
    ctx.fillRect(x0, z0, w, h)
    ctx.strokeStyle = row
    ctx.globalAlpha = 0.75
    ctx.lineWidth = Math.max(1, f.gap * k * 0.45)
    ctx.beginPath()
    if (f.rowsAlongX) {
      for (let z = z0 + f.gap * k * 0.5; z < z0 + h; z += f.gap * k) { ctx.moveTo(x0, z); ctx.lineTo(x0 + w, z) }
    } else {
      for (let x = x0 + f.gap * k * 0.5; x < x0 + w; x += f.gap * k) { ctx.moveTo(x, z0); ctx.lineTo(x, z0 + h) }
    }
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  ctx.restore()

  // Pond bank
  const pg = ctx.createRadialGradient(px(pond.x), pz(pond.z), pond.r * 0.6 * k, px(pond.x), pz(pond.z), pond.r * 1.7 * k)
  pg.addColorStop(0, '#5b4a35')
  pg.addColorStop(1, 'rgba(91,74,53,0)')
  ctx.fillStyle = pg
  ctx.beginPath()
  ctx.ellipse(px(pond.x), pz(pond.z), pond.r * 2.4 * k, pond.r * 1.8 * k, 0, 0, Math.PI * 2)
  ctx.fill()

  // Dirt roads: worn edges, lighter centre, two wheel tracks
  for (const road of roads) {
    const pts = road.getSpacedPoints(400)
    const path = () => {
      ctx.beginPath()
      pts.forEach((p, i) => (i ? ctx.lineTo(px(p.x), pz(p.z)) : ctx.moveTo(px(p.x), pz(p.z))))
      ctx.closePath()
    }
    ctx.lineJoin = 'round'
    path(); ctx.strokeStyle = 'rgba(120,100,70,0.55)'; ctx.lineWidth = 2.6 * k; ctx.stroke()
    path(); ctx.strokeStyle = '#8f7757'; ctx.lineWidth = 1.9 * k; ctx.stroke()
    path(); ctx.strokeStyle = 'rgba(110,90,62,0.7)'; ctx.lineWidth = 1.1 * k; ctx.stroke()
    path(); ctx.strokeStyle = '#9a8262'; ctx.lineWidth = 0.5 * k; ctx.stroke()
  }

  // Two scales of natural variation over everything
  const big = noiseCanvas(256, 3, 0.035)
  ctx.globalCompositeOperation = 'overlay'
  ctx.globalAlpha = 0.4
  ctx.drawImage(big, 0, 0, size, size)
  const fine = noiseCanvas(256, 11, 0.25)
  ctx.globalCompositeOperation = 'multiply'
  ctx.globalAlpha = 0.18
  ctx.fillStyle = ctx.createPattern(fine, 'repeat')!
  ctx.fillRect(0, 0, size, size)
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  return c
}

function skyGradient() {
  const c = document.createElement('canvas')
  c.width = 4
  c.height = 512
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 0, 512)
  g.addColorStop(0, '#6a9fd2')
  g.addColorStop(0.35, '#97bfe0')
  g.addColorStop(0.62, '#bcd5e6')
  g.addColorStop(0.8, '#d9e3e4')
  g.addColorStop(1, '#e6e8de')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 4, 512)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function cloudTexture() {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 192
  const ctx = c.getContext('2d')!
  const r = rng(5)
  for (let i = 0; i < 70; i++) {
    const x = 70 + r() * 372
    const y = 70 + r() * 70 - (Math.abs(x - 256) / 256) * -20
    const rad = 30 + r() * 55
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
    const shade = y > 120 ? '232,236,240' : '255,255,255'
    g.addColorStop(0, `rgba(${shade},0.5)`)
    g.addColorStop(1, `rgba(${shade},0)`)
    ctx.fillStyle = g
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function softSprite(inner: string, outer: string) {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, inner)
  g.addColorStop(1, outer)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// ---------- geometry builders ----------
const std = (color: string, roughness = 0.85, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })

/** A soft, lumpy foliage blob, darker underneath */
function foliageGeometry(seed: number) {
  // Detail 2 keeps the blobs lumpy at a third of the triangles: there are thousands of them
  const geo = new THREE.IcosahedronGeometry(1, 2)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const v = new THREE.Vector3()
  const colors = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const n = vnoise(v.x * 2.2 + seed, v.z * 2.2 + v.y * 1.7) * 0.32 + vnoise(v.x * 4 + seed, v.y * 4) * 0.05
    v.multiplyScalar(0.85 + n)
    pos.setXYZ(i, v.x, v.y, v.z)
    const shade = 0.55 + 0.45 * smooth(-1, 0.9, v.y)
    colors.set([shade, shade, shade], i * 3)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return geo
}

/** Materials that look the same can share one draw call */
function matKey(m: THREE.Material) {
  const s = m as THREE.MeshStandardMaterial
  if (!s.isMeshStandardMaterial || s.map) return m.uuid
  return [s.color.getHex(), s.roughness, s.metalness, s.side, s.transparent, s.opacity, s.emissive.getHex(), s.emissiveIntensity, s.vertexColors].join('|')
}

/**
 * Merges the still parts under `root` into one mesh per material, so a tractor or the whole village is a handful
 * of draw calls instead of hundreds. A child marked `userData.own` (a spinning wheel) is merged on its own.
 */
function mergeStatic(root: THREE.Object3D) {
  root.updateMatrixWorld(true)
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert()
  const sets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; meshes: THREE.Mesh[] }>()
  const visit = (o: THREE.Object3D) => {
    for (const c of [...o.children]) {
      if (c.userData.own) { mergeStatic(c); continue }
      const m = c as THREE.Mesh
      if (m.isMesh && !Array.isArray(m.material) && !m.children.length) {
        const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
        for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k)
        if (!geo.attributes.uv || !geo.attributes.normal) continue
        geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, m.matrixWorld))
        const key = matKey(m.material)
        const set = sets.get(key) ?? { mat: m.material, geos: [], meshes: [] }
        set.geos.push(geo)
        set.meshes.push(m)
        sets.set(key, set)
      } else visit(c)
    }
  }
  visit(root)
  for (const { mat, geos, meshes } of sets.values()) {
    if (meshes.length < 2) continue
    const merged = mergeGeometries(geos)
    if (!merged) continue
    for (const m of meshes) m.removeFromParent()
    const one = new THREE.Mesh(merged, mat)
    one.castShadow = true
    one.receiveShadow = true
    root.add(one)
  }
}

type Tractor = { group: THREE.Group; wheels: { mesh: THREE.Object3D; r: number }[] }

function buildTractor(paint: string, withTrolley: boolean): Tractor {
  const g = new THREE.Group()
  const paintM = std(paint, 0.32, 0.35)
  const darkM = std('#1c1c1c', 0.55, 0.5)
  const tyreM = std('#141414', 0.95)
  const rimM = std('#d7d2c4', 0.4, 0.6)
  const chromeM = std('#cfd3d6', 0.2, 1)
  const glassM = new THREE.MeshStandardMaterial({ color: '#9cc3cf', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.35 })
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z = 0, parent: THREE.Object3D = g) => {
    const mesh = new THREE.Mesh(geo, m)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  const rbox = (w: number, h: number, d: number, r = 0.08) => new RoundedBoxGeometry(w, h, d, 3, r)

  add(rbox(2.2, 0.36, 0.7, 0.06), darkM, 0.05, 0.72) // frame and engine block
  add(rbox(1.3, 0.62, 0.78, 0.14), paintM, 0.62, 1.22) // bonnet
  add(rbox(0.12, 0.5, 0.66, 0.04), darkM, 1.28, 1.15) // grille
  const lampM = new THREE.MeshStandardMaterial({ color: '#fff7e0', emissive: '#fff1c8', emissiveIntensity: 0.6 })
  for (const z of [-0.26, 0.26]) {
    const lamp = add(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 12), lampM, 1.33, 1.3, z)
    lamp.rotation.z = Math.PI / 2
  }
  add(new THREE.CylinderGeometry(0.05, 0.06, 0.9, 10), chromeM, 0.95, 1.85, 0.28) // exhaust
  add(rbox(0.6, 0.12, 0.6, 0.04), darkM, -0.5, 1.12) // floor
  add(rbox(0.42, 0.42, 0.45, 0.06), std('#2a2a2a', 0.9), -0.62, 1.4) // seat
  const steer = add(new THREE.TorusGeometry(0.16, 0.025, 6, 16), darkM, -0.2, 1.62)
  steer.rotation.y = Math.PI / 2
  steer.rotation.x = 0.5
  // Canopy on four posts
  for (const [x, z] of [[-1.0, -0.48], [-1.0, 0.48], [0.05, -0.48], [0.05, 0.48]]) add(new THREE.CylinderGeometry(0.035, 0.035, 1.05, 8), darkM, x, 1.75, z)
  add(rbox(1.25, 0.08, 1.15, 0.04), paintM, -0.48, 2.28)
  add(new THREE.BoxGeometry(0.02, 0.6, 0.9), glassM, 0.07, 1.85) // windscreen
  // Rear fenders
  const fenderM = std(paint, 0.32, 0.35)
  fenderM.side = THREE.DoubleSide
  for (const z of [-0.66, 0.66]) {
    const f = add(new THREE.CylinderGeometry(0.78, 0.78, 0.46, 20, 1, true, -Math.PI / 2, Math.PI), fenderM, -0.55, 0.72, z)
    f.rotation.x = Math.PI / 2
  }

  const wheels: Tractor['wheels'] = []
  const wheel = (r: number, w: number, x: number, z: number, lugs: number) => {
    const holder = new THREE.Group()
    holder.position.set(x, r, z)
    g.add(holder)
    const spin = new THREE.Group()
    spin.userData.own = true
    holder.add(spin)
    const tyreGeo = new THREE.CylinderGeometry(r, r, w, 28)
    tyreGeo.rotateX(Math.PI / 2)
    add(tyreGeo, tyreM, 0, 0, 0, spin)
    const rimGeo = new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 20)
    rimGeo.rotateX(Math.PI / 2)
    add(rimGeo, rimM, 0, 0, 0, spin)
    const hubGeo = new THREE.CylinderGeometry(r * 0.18, r * 0.18, w + 0.06, 12)
    hubGeo.rotateX(Math.PI / 2)
    add(hubGeo, darkM, 0, 0, 0, spin)
    // Tread lugs
    const lugGeo = new THREE.BoxGeometry(r * 0.16, r * 0.1, w * 0.9)
    for (let i = 0; i < lugs; i++) {
      const a = (i / lugs) * Math.PI * 2
      const lug = add(lugGeo, tyreM, Math.cos(a) * r, Math.sin(a) * r, 0, spin)
      lug.rotation.z = a + (i % 2 ? 0.35 : -0.35)
    }
    wheels.push({ mesh: spin, r })
  }
  wheel(0.68, 0.44, -0.55, 0.68, 22)
  wheel(0.68, 0.44, -0.55, -0.68, 22)
  wheel(0.4, 0.24, 0.85, 0.5, 14)
  wheel(0.4, 0.24, 0.85, -0.5, 14)

  if (withTrolley) {
    add(new THREE.BoxGeometry(1.0, 0.08, 0.1), darkM, -1.6, 0.68)
    const trolley = std('#3e5f6f', 0.6, 0.3)
    add(rbox(2.4, 0.12, 1.45, 0.03), trolley, -3.15, 0.95)
    for (const z of [-0.7, 0.7]) add(new THREE.BoxGeometry(2.4, 0.5, 0.06), trolley, -3.15, 1.25, z)
    for (const x of [-1.98, -4.32]) add(new THREE.BoxGeometry(0.06, 0.5, 1.45), trolley, x, 1.25)
    // Straw load, lumpy on top
    const load = new THREE.BoxGeometry(2.3, 0.6, 1.36, 12, 4, 8)
    const lp = load.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < lp.count; i++) if (lp.getY(i) > 0.2) lp.setY(i, lp.getY(i) + vnoise(lp.getX(i) * 3, lp.getZ(i) * 3) * 0.35)
    load.computeVertexNormals()
    add(load, std('#cfae5c', 1), -3.15, 1.55)
    wheel(0.45, 0.26, -3.15, 0.8, 14)
    wheel(0.45, 0.26, -3.15, -0.8, 14)
  } else {
    // Rotavator behind
    add(new THREE.BoxGeometry(0.8, 0.08, 0.1), darkM, -1.45, 0.62)
    add(rbox(0.6, 0.45, 1.7, 0.06), std('#2f5e86', 0.45, 0.4), -1.95, 0.5)
  }
  mergeStatic(g)
  return { group: g, wheels }
}

function buildHouse(r: () => number) {
  const g = new THREE.Group()
  const walls = ['#e8dcc4', '#dccbb0', '#e9e1d2', '#d6c1a4', '#c8d2cf', '#e4c9a8']
  const w = 2.4 + r() * 1.8
  const d = 2.2 + r() * 1.2
  const h = 1.7 + r() * 0.9
  const wallM = std(walls[Math.floor(r() * walls.length)], 0.95)
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallM)
  body.position.y = h / 2
  body.castShadow = body.receiveShadow = true
  g.add(body)
  if (r() > 0.55) {
    const roofM = std(['#8f3f26', '#9c4a2c', '#7e3a24'][Math.floor(r() * 3)], 0.8)
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.75, d * 0.75, w + 0.35, 3, 1), roofM)
    roof.rotation.set(Math.PI / 2, 0, Math.PI / 2)
    roof.scale.set(1, 1, 0.55)
    roof.position.y = h + d * 0.2
    roof.castShadow = true
    g.add(roof)
  } else {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.15, 0.18, d + 0.15), std('#cfc2a8', 0.95))
    slab.position.y = h + 0.09
    slab.castShadow = true
    g.add(slab)
    const par = std('#d9ccb2', 0.95)
    for (const [pw, pd, x, z] of [[w + 0.15, 0.1, 0, d / 2], [w + 0.15, 0.1, 0, -d / 2], [0.1, d + 0.15, w / 2, 0], [0.1, d + 0.15, -w / 2, 0]]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.35, pd), par)
      p.position.set(x, h + 0.35, z)
      p.castShadow = true
      g.add(p)
    }
    if (r() > 0.3) {
      // The black water tank found on most village roofs
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.4, 0.75, 18), std('#1b1b1b', 0.5))
      tank.position.set(w * 0.25, h + 0.56, -d * 0.2)
      tank.castShadow = true
      g.add(tank)
    }
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.15, 0.05), std(['#2f5d50', '#3b4f7a', '#6b3a2a'][Math.floor(r() * 3)], 0.6))
  door.position.set(-w * 0.15, 0.58, d / 2 + 0.02)
  g.add(door)
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.05), std('#2a3236', 0.3))
  win.position.set(w * 0.25, h * 0.6, d / 2 + 0.02)
  g.add(win)
  return g
}

function buildBird(mat: THREE.Material) {
  const g = new THREE.Group()
  const wingGeo = new THREE.BufferGeometry()
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.35, 0, 0.18, 0, 0, 0.75, -0.15, 0, 0.3], 3))
  wingGeo.setIndex([0, 1, 2, 0, 2, 3])
  wingGeo.computeVertexNormals()
  const l = new THREE.Mesh(wingGeo, mat)
  const r = new THREE.Mesh(wingGeo, mat)
  r.scale.z = -1
  g.add(l, r)
  return { group: g, l, r }
}

// ---------- component ----------
export function FarmScene3D({ className }: { className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    } catch {
      host.dataset.fallback = 'true' // CSS gradient shows instead
      return
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const small = window.innerWidth < 700
    // Quality steps. The scene starts at the top step a device can likely hold and steps down by itself
    // when frames come too slowly, so laptops with built-in graphics stay smooth.
    const TIERS = [
      { dpr: 1.25, fps: 60, shadowEvery: 2, windEvery: 2 },
      { dpr: 1, fps: 45, shadowEvery: 4, windEvery: 3 },
      { dpr: 0.8, fps: 30, shadowEvery: 8, windEvery: 4 },
    ]
    // Start one step low and climb when frames are easy, so a weak laptop never stutters at the start.
    // Built-in graphics (Intel, Mali, Adreno) start at the lowest step.
    const cores = navigator.hardwareConcurrency || 8
    let gpu = ''
    try {
      const gl = renderer.getContext()
      const info = gl.getExtension('WEBGL_debug_renderer_info')
      gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))
    } catch { /* unknown GPU: use the middle step */ }
    const builtIn = /intel|uhd|iris|mali|adreno|swiftshader|llvmpipe|basic render/i.test(gpu)
    let tier = builtIn || small || cores <= 4 ? 2 : 1
    let steppedDown = false
    const host3d = host.parentElement
    const applyTier = () => {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, TIERS[tier].dpr))
      if (host3d) host3d.dataset.tier = String(tier)
    }
    applyTier()
    renderer.toneMapping = THREE.NeutralToneMapping
    renderer.toneMappingExposure = 0.8
    renderer.shadowMap.enabled = true
    // Plain PCF with a blur radius looks almost the same as PCFSoft and costs far less
    renderer.shadowMap.type = THREE.PCFShadowMap
    // The sun never moves: shadows are drawn again only every few frames, for the tractors and the wind
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.needsUpdate = true
    renderer.domElement.style.display = 'block'
    renderer.domElement.setAttribute('aria-hidden', 'true')
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 6000)

    // Physical sky with drifting clouds; it also lights the scene
    const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 24), Math.PI + 0.75)
    const sky = new Sky()
    sky.scale.setScalar(4500)
    const su = sky.material.uniforms
    su.turbidity.value = 2.2
    su.rayleigh.value = 2.6
    su.mieCoefficient.value = 0.003
    su.mieDirectionalG.value = 0.82
    su.sunPosition.value.copy(sunDir)
    if (su.cloudCoverage) {
      su.cloudCoverage.value = 0.45
      su.cloudDensity.value = 0.55
      su.cloudScale.value = 0.00025
    }
    const pmrem = new THREE.PMREMGenerator(renderer)
    const envScene = new THREE.Scene()
    envScene.add(sky)
    const envRT = pmrem.fromScene(envScene, 0.02)
    sky.visible = false // lights the scene only; the visible sky is the gradient below
    scene.environment = envRT.texture
    scene.background = skyGradient()
    scene.environmentIntensity = 0.32
    scene.fog = new THREE.FogExp2('#bcd0dc', 0.0028)

    const sun = new THREE.DirectionalLight('#ffd9a6', 3.8)
    sun.position.copy(sunDir).multiplyScalar(120)
    sun.castShadow = true
    sun.shadow.mapSize.set(small ? 1024 : 1536, small ? 1024 : 1536)
    const sc = sun.shadow.camera
    sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 20; sc.far = 300
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.05
    sun.shadow.radius = 3
    scene.add(sun)

    const r = rng(7)
    const fields = makeFields(r)

    const loopA = new THREE.CatmullRomCurve3(
      [[-22, -6], [-8, -20], [14, -17], [24, 0], [12, 20], [-10, 18], [-24, 8]].map(([x, z]) => new THREE.Vector3(x, 0, z)),
      true, 'catmullrom', 0.5,
    )
    const loopB = new THREE.CatmullRomCurve3(
      [[-9, -2], [2, -9], [11, -2], [7, 9], [-4, 9]].map(([x, z]) => new THREE.Vector3(x, 0, z)),
      true, 'catmullrom', 0.5,
    )
    const pondSpot = { x: -18, z: -24, r: 4.5 }

    // Terrain with a painted ground texture
    const texSize = small ? 2048 : 3072
    const groundTex = new THREE.CanvasTexture(paintGround(texSize, fields, [loopA, loopB], pondSpot))
    groundTex.colorSpace = THREE.SRGBColorSpace
    groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy()
    const tgeo = new THREE.PlaneGeometry(WORLD, WORLD, 220, 220)
    tgeo.rotateX(-Math.PI / 2)
    const tp = tgeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < tp.count; i++) tp.setY(i, height(tp.getX(i), tp.getZ(i)))
    tgeo.computeVertexNormals()
    const terrain = new THREE.Mesh(tgeo, new THREE.MeshStandardMaterial({ map: groundTex, bumpMap: groundTex, bumpScale: 0.6, roughness: 0.95 }))
    terrain.receiveShadow = true
    scene.add(terrain)

    // Standing crops: cane, green wheat and mustard as dense instanced plants
    const m4 = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const eul = new THREE.Euler()
    const sV = new THREE.Vector3()
    const pV = new THREE.Vector3()
    const col = new THREE.Color()
    const plantGeo = new THREE.ConeGeometry(0.1, 1, 4)
    plantGeo.translate(0, 0.5, 0)
    const MAXP = small ? 5000 : 11000
    const plants = new THREE.InstancedMesh(plantGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), MAXP)
    plants.castShadow = true
    plants.receiveShadow = true
    let pc = 0
    for (const f of fields) {
      const tall = f.kind === 'cane'
      if (!tall && f.kind !== 'wheatGreen') continue
      const step = tall ? 0.55 : 0.5
      for (let x = f.x0 + 0.8; x < f.x1 - 0.6 && pc < MAXP; x += f.rowsAlongX ? step * 0.8 : f.gap) {
        for (let z = f.z0 + 0.8; z < f.z1 - 0.6 && pc < MAXP; z += f.rowsAlongX ? f.gap : step * 0.8) {
          const jx = x + (hash2(x, z) - 0.5) * 0.2
          const jz = z + (hash2(z, x) - 0.5) * 0.2
          if (Math.hypot(jx, jz) > FIELD_R - 1) continue
          const hgt = (tall ? 1.5 : 0.4) * (0.8 + hash2(jx * 3, jz) * 0.4)
          q.setFromEuler(eul.set((hash2(jx, 1) - 0.5) * 0.25, hash2(jz, 2) * 3, (hash2(1, jx) - 0.5) * 0.25))
          sV.set(tall ? 1.4 : 1.6, hgt, tall ? 1.4 : 1.6)
          pV.set(jx, height(jx, jz) - 0.05, jz)
          plants.setMatrixAt(pc, m4.compose(pV, q, sV))
          const base = tall ? '#365522' : '#4f6c27'
          col.set(base).offsetHSL((hash2(jx, jz) - 0.5) * 0.03, 0, (hash2(jz, jx) - 0.5) * 0.08)
          plants.setColorAt(pc, col)
          pc++
        }
      }
    }
    plants.count = pc
    scene.add(plants)

    // Trees: instanced trunks and foliage blobs, swayed each frame
    const trunkGeo = new THREE.CylinderGeometry(0.12, 0.22, 1, 7)
    trunkGeo.translate(0, 0.5, 0)
    const foliageGeos = [foliageGeometry(1), foliageGeometry(9), foliageGeometry(17)]
    type Blob = { v: number; pos: THREE.Vector3; scale: THREE.Vector3; rot: THREE.Quaternion; phase: number; amp: number; idx: number }
    const blobs: Blob[] = []
    const trunks: { pos: THREE.Vector3; h: number; w: number; pale: boolean }[] = []
    const villageAt = (x: number, z: number) => x > 18 && x < 44 && z > -40 && z < -16
    const placeTree = (x: number, z: number, scl: number, kind: 'round' | 'tall') => {
      if (villageAt(x, z) || Math.hypot(x - pondSpot.x, z - pondSpot.z) < 8) return
      // Keep the camera's side clear so nothing big blocks the view
      if (Math.hypot(x - 57, z - 53) < 42) return
      const y = height(x, z) - 0.1
      const th = (kind === 'tall' ? 4.2 : 1.6) * scl
      trunks.push({ pos: new THREE.Vector3(x, y, z), h: th, w: kind === 'tall' ? 0.7 * scl : scl, pale: kind === 'tall' })
      const n = kind === 'tall' ? 4 : 7 + Math.floor(r() * 4)
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2
        const off = kind === 'tall' ? 0.3 : 0.6 + r() * 0.6
        const s = (kind === 'tall' ? 0.6 + r() * 0.25 : 0.65 + r() * 0.45) * scl
        blobs.push({
          v: Math.floor(r() * 3),
          pos: new THREE.Vector3(x + Math.cos(a) * off * scl, y + th + (kind === 'tall' ? i * 0.8 * scl : 0.3 * scl + r() * 1.3 * scl), z + Math.sin(a) * off * scl),
          scale: new THREE.Vector3(s, s * (kind === 'tall' ? 1.35 : 0.85), s),
          rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(r(), r() * 6, r())),
          phase: x * 0.3 + z * 0.2,
          amp: 0.06 + r() * 0.05,
          idx: 0,
        })
      }
    }
    for (let i = 0; i < 46; i++) {
      // Along the field edges
      const a = r() * Math.PI * 2
      const d = FIELD_R + 1 + r() * 5
      placeTree(Math.cos(a) * d, Math.sin(a) * d, 0.9 + r() * 0.5, r() > 0.75 ? 'tall' : 'round')
    }
    for (let i = 0; i < 170; i++) {
      // Hills, thicker further out
      const a = r() * Math.PI * 2
      const d = FIELD_R + 6 + Math.sqrt(r()) * 60
      placeTree(Math.cos(a) * d, Math.sin(a) * d, 0.9 + r() * 0.8, r() > 0.85 ? 'tall' : 'round')
    }
    for (let c = 0; c < 9; c++) {
      // Groves on the hills
      const a = r() * Math.PI * 2
      const d = FIELD_R + 14 + r() * 40
      const gx = Math.cos(a) * d
      const gz = Math.sin(a) * d
      for (let i = 0; i < 16; i++) placeTree(gx + (r() - 0.5) * 16, gz + (r() - 0.5) * 16, 0.9 + r() * 0.7, 'round')
    }
    for (let i = 0; i < 14; i++) {
      // A few shade trees out in the fields, as farmers keep
      const x = (r() - 0.5) * 50
      const z = (r() - 0.5) * 50
      if (Math.hypot(x, z) < FIELD_R - 6) placeTree(x, z, 1.1 + r() * 0.4, 'round')
    }
    const trunkMesh = new THREE.InstancedMesh(trunkGeo, std('#ffffff', 1), trunks.length)
    trunkMesh.castShadow = true
    trunks.forEach((t, i) => {
      trunkMesh.setMatrixAt(i, m4.compose(t.pos, q.identity(), sV.set(t.w, t.h, t.w)))
      trunkMesh.setColorAt(i, col.set(t.pale ? '#8d8474' : '#4f3b2a'))
    })
    scene.add(trunkMesh)
    const foliageMeshes = foliageGeos.map((geo, v) => {
      const list = blobs.filter((b) => b.v === v)
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), Math.max(1, list.length))
      mesh.count = list.length
      mesh.castShadow = true
      mesh.receiveShadow = true
      list.forEach((b, i) => {
        b.idx = i
        mesh.setMatrixAt(i, m4.compose(b.pos, b.rot, b.scale))
        col.set(['#2f4f22', '#3a5c27', '#44652c', '#566c30', '#33521f'][Math.floor(hash2(b.pos.x, b.pos.z) * 5)])
        mesh.setColorAt(i, col)
      })
      scene.add(mesh)
      return { mesh, list }
    })

    // Village: built house by house, then merged into a few draw calls
    const village = new THREE.Group()
    for (let i = 0; i < 14; i++) {
      const x = 22 + (i % 5) * 4 + r() * 1.4
      const z = -37 + Math.floor(i / 5) * 5.5 + r() * 1.4
      const h = buildHouse(r)
      h.position.set(x, height(x, z) - 0.1, z)
      h.rotation.y = -0.4 + r() * 0.25
      village.add(h)
    }
    mergeStatic(village)
    scene.add(village)

    // Pond that reflects the sky
    const pondGeo = new THREE.CircleGeometry(1, 48)
    const pp = pondGeo.attributes.position as THREE.BufferAttribute
    for (let i = 1; i < pp.count; i++) {
      const a = Math.atan2(pp.getY(i), pp.getX(i))
      const rr = 1 + (vnoise(Math.cos(a) * 2 + 3, Math.sin(a) * 2) - 0.5) * 0.35
      pp.setXY(i, Math.cos(a) * rr, Math.sin(a) * rr)
    }
    const pond = new THREE.Mesh(pondGeo, new THREE.MeshStandardMaterial({ color: '#2f4a44', roughness: 0.75, metalness: 0, envMapIntensity: 0.3 }))
    pond.rotation.x = -Math.PI / 2
    pond.scale.set(pondSpot.r * 1.5, pondSpot.r, 1)
    pond.position.set(pondSpot.x, height(pondSpot.x, pondSpot.z) + 0.2, pondSpot.z)
    pond.receiveShadow = true
    scene.add(pond)

    // Tractors
    const tA = buildTractor('#a3221c', true)
    const tB = buildTractor('#2f6a3a', false)
    scene.add(tA.group, tB.group)

    // Dust behind the first tractor
    const dustTex = softSprite('rgba(214,196,160,0.9)', 'rgba(214,196,160,0)')
    const dust = Array.from({ length: 26 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, transparent: true, opacity: 0, depthWrite: false }))
      scene.add(s)
      return { s, life: 1 }
    })
    let dustNext = 0
    let dustI = 0

    // Soft clouds far out in the sky
    const cloudTex = cloudTexture()
    const clouds = Array.from({ length: 9 }, (_, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, fog: false, opacity: 0.85 }))
      const a = -2.9 + i * 0.42 + r() * 0.2
      s.position.set(Math.cos(a) * 260, 55 + r() * 35, Math.sin(a) * 260)
      s.scale.set(90 + r() * 70, 30 + r() * 18, 1)
      scene.add(s)
      return { s, a, rad: 260, v: 0.004 + r() * 0.004 }
    })

    // Birds
    const birdMat = new THREE.MeshStandardMaterial({ color: '#2a2a28', side: THREE.DoubleSide, roughness: 1 })
    const birds = Array.from({ length: 7 }, (_, i) => {
      const b = buildBird(birdMat)
      scene.add(b.group)
      return { ...b, off: i * 0.5 + r() * 0.3, rad: 18 + r() * 6, y: 16 + r() * 5 }
    })

    // Size, input, visibility
    const size = { w: 1, h: 1 }
    const resize = () => {
      const w = host.clientWidth || 1
      const h = host.clientHeight || 1
      size.w = w
      size.h = h
      renderer.setSize(w, h, false)
      renderer.domElement.style.width = '100%'
      renderer.domElement.style.height = '100%'
      camera.aspect = w / h
      camera.fov = w < 700 ? 50 : 34
      camera.updateProjectionMatrix()
      if (reduced || !running) { renderer.shadowMap.needsUpdate = true; frame(0) }
    }
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 }
    const onMove = (e: PointerEvent) => {
      mouse.tx = (e.clientX / window.innerWidth) * 2 - 1
      mouse.ty = (e.clientY / window.innerHeight) * 2 - 1
    }
    let scrollP = 0
    const readScroll = () => {
      scrollP = Math.min(1, window.scrollY / Math.max(1, window.innerHeight))
    }

    const tmp = new THREE.Vector3()
    const place = (t: Tractor, curve: THREE.CatmullRomCurve3, u: number, speed: number, dt: number) => {
      const p = curve.getPointAt(u)
      const tan = curve.getTangentAt(u)
      t.group.position.set(p.x, height(p.x, p.z), p.z)
      t.group.rotation.y = Math.atan2(-tan.z, tan.x)
      tmp.copy(curve.getPointAt((u + 0.004) % 1))
      t.group.rotation.z = Math.atan2(height(tmp.x, tmp.z) - t.group.position.y, p.distanceTo(tmp) || 1) * 0.8
      for (const w of t.wheels) w.mesh.rotation.z -= (speed * dt) / w.r
    }

    let uA = 0.12
    let uB = 0.55
    const lenA = loopA.getLength()
    const lenB = loopB.getLength()
    const SPEED = 3

    let frameNo = 0
    function frame(dt: number) {
      frameNo++
      const now = performance.now() / 1000
      const tq = TIERS[tier]
      mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 2.5)
      mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 2.5)

      // Camera: slow drift, mouse lean, scroll rise
      const narrow = size.w < 700
      const angle = 0.75 + Math.sin(now * 0.04) * 0.3 + mouse.x * 0.1
      const radius = (narrow ? 92 : 78) - scrollP * 14
      const camY = (narrow ? 42 : 30) + scrollP * 16 - mouse.y * 2.5
      camera.position.set(Math.cos(angle) * radius, camY, Math.sin(angle) * radius)
      camera.lookAt(narrow ? 0 : -5, 7 - scrollP * 8, -6)

      uA = (uA + (SPEED * dt) / lenA) % 1
      uB = (uB + (SPEED * 0.8 * dt) / lenB) % 1
      place(tA, loopA, uA, SPEED, dt)
      place(tB, loopB, uB, SPEED * 0.8, dt)

      dustNext -= dt
      if (dt > 0 && dustNext <= 0) {
        dustNext = 0.12
        const d = dust[dustI++ % dust.length]
        d.life = 0
        tmp.set(-1.3, 0.25, (Math.random() - 0.5) * 1.0).applyMatrix4(tA.group.matrixWorld)
        d.s.position.copy(tmp)
      }
      for (const d of dust) {
        if (d.life >= 1) continue
        d.life = Math.min(1, d.life + dt * 0.55)
        d.s.position.y += dt * 0.6
        d.s.scale.setScalar(0.8 + d.life * 3.2)
        d.s.material.opacity = 0.45 * (1 - d.life)
      }

      // Wind in the trees: thousands of blobs, so not on every frame
      if (dt === 0 || frameNo % tq.windEvery === 0) for (const { mesh, list } of foliageMeshes) {
        for (const b of list) {
          const sx = Math.sin(now * 1.1 + b.phase) * b.amp
          const sz = Math.cos(now * 0.8 + b.phase) * b.amp * 0.6
          pV.set(b.pos.x + sx, b.pos.y, b.pos.z + sz)
          mesh.setMatrixAt(b.idx, m4.compose(pV, b.rot, b.scale))
        }
        mesh.instanceMatrix.needsUpdate = true
      }
      if (su.time) su.time.value = now
      for (const c of clouds) {
        c.a += c.v * dt
        c.s.position.x = Math.cos(c.a) * c.rad
        c.s.position.z = Math.sin(c.a) * c.rad
      }

      birds.forEach((b, i) => {
        const a = now * 0.18 + b.off
        b.group.position.set(Math.cos(a) * b.rad - 6, b.y + Math.sin(now * 0.7 + i) * 0.6, Math.sin(a) * b.rad - 10)
        b.group.rotation.y = -a
        const flap = Math.sin(now * 8 + i * 1.7) * 0.55
        b.l.rotation.x = flap
        b.r.rotation.x = -flap
      })

      if (frameNo % tq.shadowEvery === 0) renderer.shadowMap.needsUpdate = true
      renderer.render(scene, camera)
    }

    let raf = 0
    let last = performance.now()
    let running = false
    // Watch the real frame rate for 2 seconds at a time; step down when it is well under the target
    let watchFrom = 0
    let watchFrames = 0
    let slowWindows = 0
    let fastWindows = 0
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const t = performance.now()
      const target = TIERS[tier].fps
      // Skip screen refreshes to hold the tier's frame rate (a little early, so 60 Hz screens get 30 or 45 cleanly)
      if (t - last < 1000 / target - 2) return
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      frame(dt)
      watchFrames++
      if (t - watchFrom >= 2000) {
        const fps = (watchFrames * 1000) / (t - watchFrom)
        slowWindows = fps < target * 0.8 ? slowWindows + 1 : 0
        fastWindows = fps >= target * 0.95 ? fastWindows + 1 : 0
        if (slowWindows >= 2 && tier < TIERS.length - 1) {
          tier++
          steppedDown = true
          slowWindows = 0
          applyTier()
          resize()
        } else if (fastWindows >= 3 && tier > 0 && !steppedDown) {
          // Smooth for 6 seconds: try one step nicer. A step down later stops the climbing for good.
          tier--
          fastWindows = 0
          applyTier()
          resize()
        }
        watchFrom = t
        watchFrames = 0
      }
    }
    let onScreen = true
    const start = () => {
      if (running || reduced || document.hidden || !onScreen) return
      running = true
      last = performance.now()
      watchFrom = last
      watchFrames = 0
      raf = requestAnimationFrame(loop)
    }
    const stop = () => {
      running = false
      cancelAnimationFrame(raf)
    }
    const onVis = () => (document.hidden ? stop() : start())
    // Stop drawing while the scene is scrolled out of view
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting
      if (onScreen) start()
      else stop()
    })
    io.observe(host)

    const ro = new ResizeObserver(resize)
    ro.observe(host)
    resize()
    readScroll()
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('scroll', readScroll, { passive: true })
    document.addEventListener('visibilitychange', onVis)
    if (reduced) frame(0)
    else start()
    host.dataset.ready = 'true'

    return () => {
      stop()
      ro.disconnect()
      io.disconnect()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('scroll', readScroll)
      document.removeEventListener('visibilitychange', onVis)
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh
        mesh.geometry?.dispose()
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
        else mat?.dispose()
      })
      groundTex.dispose()
      dustTex.dispose()
      cloudTex.dispose()
      ;(scene.background as THREE.Texture).dispose()
      envRT.dispose()
      pmrem.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  return (
    <div className={cn('farm-scene bg-[linear-gradient(180deg,#5d97d2_0%,#bcd5e6_45%,#dfe3d6_58%,#7c8a4a_60%,#4f6a33_100%)]', className)}>
      <div ref={hostRef} className="absolute inset-0" />
      {/* Lens blur at the top and bottom edges, like a tilt-shift photo */}
      <div aria-hidden className="farm-tilt farm-tilt-top pointer-events-none absolute inset-0" />
      <div aria-hidden className="farm-tilt farm-tilt-bottom pointer-events-none absolute inset-0" />
    </div>
  )
}

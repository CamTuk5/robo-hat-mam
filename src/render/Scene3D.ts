import * as THREE from 'three'
import type {
  Direction,
  GameEvent,
  LevelData,
  Position,
  StepResult,
  TileType,
} from '../types/game'

interface CollectibleAnimation {
  mesh: THREE.Group
  baseY: number
  phase: number
}

interface GateBar {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  closedY: number
}

interface GateVisual {
  bars: GateBar[]
  indicator: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
}

const TILE_SIZE = 1
const TILE_COLORS = ['#89cf72', '#79c765'] as const

export class Scene3D {
  private readonly host: HTMLElement
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
  private readonly renderer: THREE.WebGLRenderer
  private readonly ambientLight = new THREE.AmbientLight('#ffffff', 1.7)
  private readonly directionalLight = new THREE.DirectionalLight('#fff4d6', 2.2)
  private world = new THREE.Group()
  private robot: THREE.Group | null = null
  private collectibles: CollectibleAnimation[] = []
  private gates: GateVisual[] = []
  private crateMeshes = new Map<string, THREE.Group>()
  private collectibleMeshes = new Map<string, THREE.Group>()
  private pitMeshes = new Map<string, THREE.Group>()
  private pitBridgeMeshes = new Map<string, THREE.Group>()
  private currentTiles: TileType[][] = []
  private animationFrame = 0
  private animationGeneration = 0
  private azimuth = Math.PI / 4
  private boardWidth = 1
  private boardDepth = 1
  private dragPointerId: number | null = null
  private lastPointerX = 0
  private disposed = false

  constructor(host: HTMLElement) {
    this.host = host
    this.scene.background = new THREE.Color('#d9eff6')
    this.scene.add(this.ambientLight, this.directionalLight)
    this.directionalLight.position.set(-5, 10, 7)

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'low-power',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.domElement.className = 'scene-canvas'
    this.renderer.domElement.style.touchAction = 'none'
    this.host.appendChild(this.renderer.domElement)

    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown)
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove)
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp)
    this.renderer.domElement.addEventListener('pointercancel', this.onPointerUp)

    this.resize()
    this.animationFrame = requestAnimationFrame(this.animate)
  }

  loadLevel(level: LevelData): void {
    this.animationGeneration += 1
    this.clearWorld()
    this.boardWidth = level.width
    this.boardDepth = level.height
    this.currentTiles = level.tiles.map((row) => [...row])
    this.azimuth = Math.PI / 4
    this.world = new THREE.Group()
    this.world.name = 'level'

    for (let y = 0; y < level.height; y += 1) {
      for (let x = 0; x < level.width; x += 1) {
        const tile = level.tiles[y]?.[x]
        if (tile === undefined) {
          throw new Error(`Missing tile at (${x}, ${y}) in level ${level.id}.`)
        }

        const position = this.gridToWorld({ x, y }, level)
        this.addTileBase(position, x, y, tile)
        this.addTileObject(tile, position, x, y)
      }
    }

    this.robot = this.createRobot()
    const start = this.gridToWorld(level.start.position, level)
    this.robot.position.set(start.x, 0, start.z)
    this.setRobotDirection(level.start.direction)
    this.world.add(this.robot)
    this.scene.add(this.world)
    this.resize()
  }

  setGateOpen(isOpen: boolean): void {
    for (const gate of this.gates) {
      for (const bar of gate.bars) {
        bar.mesh.visible = !isOpen
        bar.mesh.position.y = isOpen ? bar.closedY - 0.85 : bar.closedY
        bar.mesh.material.opacity = isOpen ? 0 : 1
      }
      gate.indicator.material.color.set(isOpen ? '#66d99a' : '#ff875e')
      gate.indicator.material.emissive.set(isOpen ? '#1a6c38' : '#8b211d')
    }
  }

  async animateStep(result: StepResult): Promise<void> {
    if (!this.robot) {
      return
    }

    const generation = this.animationGeneration
    const events = new Set<GameEvent>(result.events)

    if (events.has('MOVED')) {
      await this.animateRobotMove(result.position, false, generation)
    } else if (events.has('JUMPED')) {
      await this.animateRobotMove(result.position, true, generation)
    } else if (events.has('TURNED_LEFT') || events.has('TURNED_RIGHT')) {
      await this.animateTurn(result.direction, generation)
    }

    if (generation !== this.animationGeneration) {
      return
    }
    if (events.has('CRATE_PUSHED')) {
      await this.animateCratePush(result, events.has('PIT_FILLED'), generation)
    }
    if (events.has('GATE_OPENED')) {
      await this.animateGateOpening(generation)
    }
    if (events.has('COLLECTIBLE_COLLECTED')) {
      await this.animateCollectiblePickup(result.position, generation)
    }

    if (generation !== this.animationGeneration) {
      return
    }
    if (result.isError) {
      await this.animateFailure(events, generation)
    } else if (result.isWin) {
      await this.animateCelebration(generation)
    }

    if (generation === this.animationGeneration) {
      this.currentTiles = result.state.tiles.map((row) => [...row])
    }
  }

  setRobotPosition(position: Position, direction: Direction): void {
    if (!this.robot) {
      return
    }
    const worldPosition = this.gridToWorld(position)
    this.robot.position.set(worldPosition.x, 0, worldPosition.z)
    this.setRobotDirection(direction)
  }

  resize(): void {
    const width = this.host.clientWidth
    const height = this.host.clientHeight
    if (width <= 0 || height <= 0) {
      return
    }

    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.updateCamera()
  }

  dispose(): void {
    if (this.disposed) {
      return
    }
    this.disposed = true
    this.animationGeneration += 1
    cancelAnimationFrame(this.animationFrame)

    const canvas = this.renderer.domElement
    canvas.removeEventListener('pointerdown', this.onPointerDown)
    canvas.removeEventListener('pointermove', this.onPointerMove)
    canvas.removeEventListener('pointerup', this.onPointerUp)
    canvas.removeEventListener('pointercancel', this.onPointerUp)
    this.clearWorld()
    this.renderer.dispose()
    canvas.remove()
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.dragPointerId = event.pointerId
    this.lastPointerX = event.clientX
    this.renderer.domElement.setPointerCapture(event.pointerId)
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.dragPointerId !== event.pointerId) {
      return
    }
    const deltaX = event.clientX - this.lastPointerX
    this.lastPointerX = event.clientX
    this.azimuth = THREE.MathUtils.clamp(this.azimuth + deltaX * 0.006, 0.12, 1.45)
    this.updateCamera()
  }

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.dragPointerId === event.pointerId) {
      this.dragPointerId = null
    }
  }

  private readonly animate = (time: number): void => {
    if (this.disposed) {
      return
    }
    const seconds = time * 0.001
    for (const collectible of this.collectibles) {
      collectible.mesh.rotation.y += 0.012
      collectible.mesh.position.y =
        collectible.baseY + Math.sin(seconds * 2.2 + collectible.phase) * 0.07
    }
    this.renderer.render(this.scene, this.camera)
    this.animationFrame = requestAnimationFrame(this.animate)
  }

  private animateRobotMove(
    position: Position,
    isJump: boolean,
    generation: number,
  ): Promise<void> {
    if (!this.robot) {
      return Promise.resolve()
    }

    const start = this.robot.position.clone()
    const target = this.gridToWorld(position)
    const duration = isJump ? 650 : 360
    return this.tween(duration, (progress) => {
      if (!this.robot) {
        return
      }
      this.robot.position.x = THREE.MathUtils.lerp(start.x, target.x, progress)
      this.robot.position.z = THREE.MathUtils.lerp(start.z, target.z, progress)
      this.robot.position.y = isJump
        ? Math.sin(progress * Math.PI) * 0.9
        : Math.sin(progress * Math.PI) * 0.045
      if (progress === 1) {
        this.robot.position.y = 0
      }
    }, generation)
  }

  private async animateTurn(
    direction: Direction,
    generation: number,
  ): Promise<void> {
    const robot = this.robot
    if (!robot) {
      return
    }

    const startAngle = robot.rotation.y
    const targetAngle = this.normalizeAngle(this.directionRotation(direction))
    let delta = targetAngle - startAngle
    while (delta > Math.PI) delta -= Math.PI * 2
    while (delta < -Math.PI) delta += Math.PI * 2

    await this.tween(280, (easedT) => {
      robot.rotation.y = startAngle + delta * easedT
    }, generation)
    if (generation === this.animationGeneration) {
      robot.rotation.y = targetAngle
      await this.tween(100, () => {}, generation)
    }
  }

  private async animateCratePush(
    result: StepResult,
    fillsPit: boolean,
    generation: number,
  ): Promise<void> {
    let source: Position | null = null
    for (let y = 0; y < this.currentTiles.length && source === null; y += 1) {
      const row = this.currentTiles[y] ?? []
      for (let x = 0; x < row.length; x += 1) {
        if (row[x] === 'CRATE' && result.state.tiles[y]?.[x] !== 'CRATE') {
          source = { x, y }
          break
        }
      }
    }
    if (!source) {
      return
    }

    const delta = this.directionDelta(result.direction)
    let destination: Position | null = null
    if (fillsPit) {
      const candidate = { x: source.x + delta.x, y: source.y + delta.y }
      if (this.currentTiles[candidate.y]?.[candidate.x] === 'PIT') {
        destination = candidate
      }
    } else {
      for (let y = 0; y < result.state.tiles.length && destination === null; y += 1) {
        const row = result.state.tiles[y] ?? []
        for (let x = 0; x < row.length; x += 1) {
          if (
            row[x] === 'CRATE' &&
            this.currentTiles[y]?.[x] !== 'CRATE'
          ) {
            destination = { x, y }
            break
          }
        }
      }
    }
    if (!destination) {
      return
    }

    const crate = this.crateMeshes.get(this.positionKey(source))
    if (!crate) {
      return
    }

    const start = crate.position.clone()
    const target = this.gridToWorld(destination)
    await this.tween(430, (progress) => {
      crate.position.x = THREE.MathUtils.lerp(start.x, target.x, progress)
      crate.position.z = THREE.MathUtils.lerp(start.z, target.z, progress)
      crate.position.y = fillsPit ? -0.55 * progress : 0
      if (fillsPit) {
        crate.scale.setScalar(1 - progress * 0.35)
      }
    }, generation)

    this.crateMeshes.delete(this.positionKey(source))
    if (fillsPit) {
      crate.visible = false
      crate.scale.setScalar(1)
      const pit = this.pitMeshes.get(this.positionKey(destination))
      if (pit) {
        pit.visible = false
      }
      const bridge = this.pitBridgeMeshes.get(this.positionKey(destination))
      if (bridge) {
        bridge.visible = true
      }
      this.pitMeshes.delete(this.positionKey(destination))
    } else {
      this.crateMeshes.set(this.positionKey(destination), crate)
      crate.position.y = 0
    }
  }

  private async animateGateOpening(generation: number): Promise<void> {
    await this.tween(520, (progress) => {
      for (const gate of this.gates) {
        for (const bar of gate.bars) {
          bar.mesh.position.y = bar.closedY - progress * 0.85
          bar.mesh.material.opacity = 1 - progress
        }
        gate.indicator.material.color.set(
          new THREE.Color('#ff875e').lerp(new THREE.Color('#66d99a'), progress),
        )
        gate.indicator.material.emissive.set(
          new THREE.Color('#8b211d').lerp(new THREE.Color('#1a6c38'), progress),
        )
      }
    }, generation)
    if (generation === this.animationGeneration) {
      this.setGateOpen(true)
    }
  }

  private async animateCollectiblePickup(
    position: Position,
    generation: number,
  ): Promise<void> {
    const collectible = this.collectibleMeshes.get(this.positionKey(position))
    if (!collectible) {
      return
    }

    await this.tween(260, (progress) => {
      collectible.position.y = 0.3 + progress * 0.55
      collectible.scale.setScalar(Math.max(0.001, 1 - progress))
    }, generation)
    collectible.visible = false
    collectible.scale.setScalar(1)
    this.collectibleMeshes.delete(this.positionKey(position))
  }

  private async animateFailure(
    events: Set<GameEvent>,
    generation: number,
  ): Promise<void> {
    if (!this.robot) {
      return
    }
    const robot = this.robot
    const startingY = robot.position.y
    const startingScale = robot.scale.clone()
    const fell = events.has('PIT_FALL')

    await this.tween(480, (progress) => {
      if (fell) {
        robot.position.y = startingY - progress * 0.8
        robot.rotation.z = progress * 0.35
        robot.scale.setScalar(1 - progress * 0.65)
      } else {
        robot.position.y = startingY + Math.abs(Math.sin(progress * Math.PI * 3)) * 0.13
        robot.rotation.z = Math.sin(progress * Math.PI * 8) * (1 - progress) * 0.2
      }
    }, generation)

    robot.position.y = startingY
    robot.rotation.z = 0
    robot.scale.copy(startingScale)
  }

  private async animateCelebration(generation: number): Promise<void> {
    if (!this.robot) {
      return
    }
    const robot = this.robot
    const startingY = robot.position.y
    await this.tween(850, (progress) => {
      robot.position.y = startingY + Math.abs(Math.sin(progress * Math.PI * 3)) * 0.42
      robot.rotation.z = Math.sin(progress * Math.PI * 6) * 0.12
    }, generation)
    robot.position.y = startingY
    robot.rotation.z = 0
  }

  private tween(
    duration: number,
    update: (progress: number) => void,
    generation: number,
  ): Promise<void> {
    const startTime = performance.now()
    return new Promise((resolve) => {
      const frame = (time: number): void => {
        if (generation !== this.animationGeneration || this.disposed) {
          resolve()
          return
        }
        const rawProgress = Math.min(1, (time - startTime) / duration)
        const progress = 1 - (1 - rawProgress) ** 3
        update(progress)
        if (rawProgress >= 1) {
          resolve()
        } else {
          requestAnimationFrame(frame)
        }
      }
      requestAnimationFrame(frame)
    })
  }

  private directionDelta(direction: Direction): Position {
    const deltas: Record<Direction, Position> = {
      N: { x: 0, y: -1 },
      E: { x: 1, y: 0 },
      S: { x: 0, y: 1 },
      W: { x: -1, y: 0 },
    }
    return deltas[direction]
  }

  private directionRotation(direction: Direction): number {
    const rotations: Record<Direction, number> = {
      N: Math.PI,
      E: Math.PI / 2,
      S: 0,
      W: -Math.PI / 2,
    }
    return rotations[direction]
  }

  private normalizeAngle(angle: number): number {
    let normalized = angle
    while (normalized > Math.PI) normalized -= Math.PI * 2
    while (normalized < -Math.PI) normalized += Math.PI * 2
    return normalized
  }

  private positionKey(position: Position): string {
    return `${position.x},${position.y}`
  }

  private updateCamera(): void {
    const elevation = THREE.MathUtils.degToRad(43)
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2)
    const horizontalSpan =
      Math.abs(Math.sin(this.azimuth)) * this.boardWidth +
      Math.abs(Math.cos(this.azimuth)) * this.boardDepth
    const radialSpan =
      Math.abs(Math.cos(this.azimuth)) * this.boardWidth +
      Math.abs(Math.sin(this.azimuth)) * this.boardDepth
    const horizontalDistance =
      horizontalSpan / (2 * Math.tan(halfFov) * Math.max(this.camera.aspect, 0.1))
    const verticalDistance =
      (radialSpan * Math.sin(elevation) + 1.5) / (2 * Math.tan(halfFov))
    const distance = Math.max(horizontalDistance, verticalDistance) * 1.2
    const horizontalDistanceFromCenter = distance * Math.cos(elevation)
    const target = new THREE.Vector3(0, 0.22, 0)

    this.camera.position.set(
      target.x + horizontalDistanceFromCenter * Math.cos(this.azimuth),
      target.y + distance * Math.sin(elevation),
      target.z + horizontalDistanceFromCenter * Math.sin(this.azimuth),
    )
    this.camera.lookAt(target)
  }

  private clearWorld(): void {
    this.world.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose()
        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material]
        for (const material of materials) {
          material.dispose()
        }
      }
    })
    this.scene.remove(this.world)
    this.world.clear()
    this.collectibles = []
    this.gates = []
    this.crateMeshes.clear()
    this.collectibleMeshes.clear()
    this.pitMeshes.clear()
    this.pitBridgeMeshes.clear()
    this.robot = null
  }

  private gridToWorld(
    position: Position,
    level?: Pick<LevelData, 'width' | 'height'>,
  ): THREE.Vector3 {
    const width = level?.width ?? this.boardWidth
    const height = level?.height ?? this.boardDepth
    return new THREE.Vector3(
      (position.x - (width - 1) / 2) * TILE_SIZE,
      0,
      (position.y - (height - 1) / 2) * TILE_SIZE,
    )
  }

  private addTileBase(
    position: THREE.Vector3,
    x: number,
    y: number,
    tile: TileType,
  ): void {
    const isPit = tile === 'PIT'
    const color = TILE_COLORS[(x + y) % TILE_COLORS.length]!
    const base = this.createMesh(
      new THREE.BoxGeometry(0.96, isPit ? 0.12 : 0.18, 0.96),
      this.createMaterial(isPit ? '#6b4f35' : color),
    )
    base.position.set(position.x, isPit ? -0.15 : -0.09, position.z)
    this.world.add(base)
  }

  private addTileObject(
    tile: TileType,
    position: THREE.Vector3,
    x: number,
    y: number,
  ): void {
    switch (tile) {
      case 'FLOOR':
        break
      case 'WALL':
        this.addWall(position)
        break
      case 'PIT':
        this.addPit(position, { x, y })
        break
      case 'CRATE':
        this.addCrate(position, { x, y })
        break
      case 'SWITCH':
        this.addSwitch(position)
        break
      case 'GATE':
        this.addGate(position)
        break
      case 'COLLECTIBLE':
        this.addCollectible(position, { x, y })
        break
      case 'GOAL':
        this.addGoal(position)
        break
    }
  }

  private addWall(position: THREE.Vector3): void {
    const rocks: Array<{
      x: number
      y: number
      z: number
      scale: [number, number, number]
      color: string
    }> = [
      { x: -0.19, y: 0.2, z: 0, scale: [0.62, 0.68, 0.67], color: '#75858a' },
      { x: 0.18, y: 0.18, z: -0.08, scale: [0.61, 0.58, 0.6], color: '#8a999b' },
      { x: 0, y: 0.48, z: 0.08, scale: [0.68, 0.7, 0.62], color: '#9eacad' },
    ]

    for (const rock of rocks) {
      const mesh = this.createMesh(
        new THREE.DodecahedronGeometry(0.36, 0),
        this.createMaterial(rock.color),
      )
      mesh.position.set(
        position.x + rock.x,
        rock.y,
        position.z + rock.z,
      )
      mesh.scale.set(...rock.scale)
      this.world.add(mesh)
    }
  }

  private addPit(position: THREE.Vector3, gridPosition: Position): void {
    const pit = new THREE.Group()
    pit.position.set(position.x, 0, position.z)
    const basin = this.createMesh(
      new THREE.CylinderGeometry(0.36, 0.42, 0.18, 8),
      this.createMaterial('#493728'),
    )
    basin.position.y = -0.12
    pit.add(basin)

    const waterMaterial = this.createMaterial('#0284c7', '#075985', 0.12)
    waterMaterial.transparent = true
    waterMaterial.opacity = 0.9
    waterMaterial.depthWrite = false
    const water = this.createMesh(
      new THREE.CircleGeometry(0.31, 8),
      waterMaterial,
    )
    water.rotation.x = -Math.PI / 2
    water.position.y = -0.025
    pit.add(water)
    this.world.add(pit)
    const key = this.positionKey(gridPosition)
    this.pitMeshes.set(key, pit)

    const bridge = new THREE.Group()
    bridge.position.set(position.x, 0, position.z)
    const foundation = this.createMesh(
      new THREE.BoxGeometry(0.9, 0.08, 0.9),
      this.createMaterial('#8b5734'),
    )
    foundation.position.y = -0.045
    bridge.add(foundation)
    for (const [index, color] of ['#b77a48', '#c18750', '#a96e40'].entries()) {
      const plank = this.createMesh(
        new THREE.BoxGeometry(0.86, 0.02, 0.27),
        this.createMaterial(color),
      )
      plank.position.set(0, -0.01, (index - 1) * 0.28)
      bridge.add(plank)
    }
    bridge.visible = false
    this.world.add(bridge)
    this.pitBridgeMeshes.set(key, bridge)
  }

  private addCrate(position: THREE.Vector3, gridPosition: Position): void {
    const crateGroup = new THREE.Group()
    crateGroup.position.set(position.x, 0, position.z)
    const crate = this.createMesh(
      new THREE.BoxGeometry(0.64, 0.64, 0.64),
      this.createMaterial('#b8753e'),
    )
    crate.position.y = 0.34
    crateGroup.add(crate)

    const braceMaterial = this.createMaterial('#704326')
    const zFace = 0.325
    this.addBeam(
      new THREE.Vector3(-0.24, 0.1, zFace),
      new THREE.Vector3(0.24, 0.58, zFace),
      0.035,
      braceMaterial,
      crateGroup,
    )
    this.addBeam(
      new THREE.Vector3(0.24, 0.1, zFace),
      new THREE.Vector3(-0.24, 0.58, zFace),
      0.035,
      this.createMaterial('#704326'),
      crateGroup,
    )
    this.world.add(crateGroup)
    this.crateMeshes.set(this.positionKey(gridPosition), crateGroup)
  }

  private addSwitch(position: THREE.Vector3): void {
    const plate = this.createMesh(
      new THREE.BoxGeometry(0.62, 0.09, 0.62),
      this.createMaterial('#e68436'),
    )
    plate.position.set(position.x, 0.05, position.z)
    this.world.add(plate)

    const button = this.createMesh(
      new THREE.CylinderGeometry(0.19, 0.23, 0.12, 8),
      this.createMaterial('#ffb54b'),
    )
    button.position.set(position.x, 0.14, position.z)
    this.world.add(button)
  }

  private addGate(position: THREE.Vector3): void {
    const postMaterial = this.createMaterial('#596f83')
    const bars: GateBar[] = []
    for (const offset of [-0.34, 0.34]) {
      const post = this.createMesh(
        new THREE.BoxGeometry(0.1, 0.78, 0.1),
        postMaterial,
      )
      post.position.set(position.x + offset, 0.39, position.z)
      this.world.add(post)
    }
    for (const height of [0.2, 0.56]) {
      const bar = this.createMesh(
        new THREE.BoxGeometry(0.68, 0.09, 0.09),
        this.createMaterial('#f06b59', '#6f221c', 0.22),
      )
      bar.position.set(position.x, height, position.z)
      bar.material.transparent = true
      this.world.add(bar)
      bars.push({ mesh: bar, closedY: height })
    }
    const indicator = this.createMesh(
      new THREE.IcosahedronGeometry(0.11, 0),
      this.createMaterial('#ff875e', '#8b211d', 0.3),
    )
    indicator.position.set(position.x, 0.88, position.z)
    this.world.add(indicator)
    this.gates.push({ bars, indicator })
  }

  private addCollectible(position: THREE.Vector3, gridPosition: Position): void {
    const collectibleGroup = new THREE.Group()
    collectibleGroup.position.set(position.x, 0, position.z)
    const mesh = this.createMesh(
      new THREE.IcosahedronGeometry(0.22, 0),
      this.createMaterial('#ffd85a', '#a16c08', 0.48),
    )
    mesh.position.y = 0.4
    collectibleGroup.add(mesh)
    this.collectibles.push({
      mesh: collectibleGroup,
      baseY: 0,
      phase: position.x * 0.7 + position.z * 0.4,
    })

    const leaf = this.createMesh(
      new THREE.TetrahedronGeometry(0.12, 0),
      this.createMaterial('#61bd61', '#255b27', 0.12),
    )
    leaf.position.set(0.09, 0.58, 0)
    leaf.rotation.z = -0.55
    collectibleGroup.add(leaf)
    this.world.add(collectibleGroup)
    this.collectibleMeshes.set(this.positionKey(gridPosition), collectibleGroup)
  }

  private addGoal(position: THREE.Vector3): void {
    const ring = this.createMesh(
      new THREE.TorusGeometry(0.29, 0.055, 5, 10),
      this.createMaterial('#ffd34f', '#91701e', 0.3),
    )
    ring.rotation.x = Math.PI / 2
    ring.position.set(position.x, 0.08, position.z)
    this.world.add(ring)

    const center = this.createMesh(
      new THREE.IcosahedronGeometry(0.14, 0),
      this.createMaterial('#64d4ae', '#246b54', 0.25),
    )
    center.position.set(position.x, 0.1, position.z)
    this.world.add(center)
  }

  private createRobot(): THREE.Group {
    const robot = new THREE.Group()
    robot.name = 'robot'

    const body = this.createMesh(
      new THREE.DodecahedronGeometry(0.34, 1),
      this.createMaterial('#55b9bd'),
    )
    body.position.y = 0.47
    body.scale.set(0.95, 0.9, 0.82)
    robot.add(body)

    const eyeWhiteMaterial = this.createMaterial('#ffffff')
    const pupilMaterial = this.createMaterial('#263844')
    for (const x of [-0.12, 0.12]) {
      const eye = this.createMesh(
        new THREE.SphereGeometry(0.105, 8, 6),
        eyeWhiteMaterial,
      )
      eye.position.set(x, 0.54, 0.25)
      robot.add(eye)

      const pupil = this.createMesh(
        new THREE.SphereGeometry(0.052, 7, 5),
        pupilMaterial,
      )
      pupil.position.set(x + 0.015, 0.535, 0.337)
      robot.add(pupil)
    }

    const stem = this.createMesh(
      new THREE.CylinderGeometry(0.035, 0.055, 0.2, 5),
      this.createMaterial('#4eaa55'),
    )
    stem.position.set(0, 0.8, 0)
    robot.add(stem)

    const sprout = this.createMesh(
      new THREE.TetrahedronGeometry(0.16, 0),
      this.createMaterial('#78cf61'),
    )
    sprout.position.set(0.1, 0.9, 0)
    sprout.rotation.z = -0.45
    robot.add(sprout)

    const arrowShape = new THREE.Shape()
    arrowShape.moveTo(0, 0.29)
    arrowShape.lineTo(-0.15, -0.12)
    arrowShape.lineTo(0, -0.05)
    arrowShape.lineTo(0.15, -0.12)
    arrowShape.closePath()
    const arrow = this.createMesh(
      new THREE.ShapeGeometry(arrowShape),
      this.createMaterial('#3688dd'),
    )
    arrow.rotation.x = Math.PI / 2
    arrow.position.y = 0.015
    robot.add(arrow)

    return robot
  }

  private setRobotDirection(direction: Direction): void {
    if (!this.robot) {
      return
    }
    this.robot.rotation.y = this.directionRotation(direction)
  }

  private addBeam(
    start: THREE.Vector3,
    end: THREE.Vector3,
    radius: number,
    material: THREE.Material,
    parent: THREE.Group = this.world,
  ): void {
    const direction = new THREE.Vector3().subVectors(end, start)
    const beam = this.createMesh(
      new THREE.CylinderGeometry(radius, radius, direction.length(), 6),
      material,
    )
    beam.position.copy(start).add(end).multiplyScalar(0.5)
    beam.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.normalize(),
    )
    parent.add(beam)
  }

  private createMesh<TMaterial extends THREE.Material>(
    geometry: THREE.BufferGeometry,
    material: TMaterial,
  ): THREE.Mesh<THREE.BufferGeometry, TMaterial> {
    return new THREE.Mesh(geometry, material)
  }

  private createMaterial(
    color: THREE.ColorRepresentation,
    emissive?: THREE.ColorRepresentation,
    emissiveIntensity = 0,
  ): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color,
      emissive,
      emissiveIntensity,
      flatShading: true,
      roughness: 0.82,
      metalness: 0,
    })
  }
}

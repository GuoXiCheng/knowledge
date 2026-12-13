import { quadtree, type Force, type SimulationLinkDatum, type SimulationNodeDatum } from "d3"

interface GraphNode extends SimulationNodeDatum {
  id: string
}

interface GraphLink<Node extends GraphNode> extends SimulationLinkDatum<Node> {
  source: string | Node
  target: string | Node
}

interface Point {
  x: number
  y: number
}

function endpointId<Node extends GraphNode>(endpoint: string | Node): string {
  return typeof endpoint === "string" ? endpoint : endpoint.id
}

export function forceSeparateComponents<Node extends GraphNode, Link extends GraphLink<Node>>(
  links: Link[],
  radii: ReadonlyMap<string, number>,
  strength = 0.2,
): Force<Node, Link> {
  let components: Node[][] = []

  const force: Force<Node, Link> = Object.assign(
    (alpha: number) => {
      const bounds = components.map((members, index) => {
        const center = members.reduce<Point>(
          (point, node) => ({
            x: point.x + (node.x ?? 0) / members.length,
            y: point.y + (node.y ?? 0) / members.length,
          }),
          { x: 0, y: 0 },
        )
        const radius = members.reduce(
          (maximum, node) =>
            Math.max(
              maximum,
              Math.hypot((node.x ?? 0) - center.x, (node.y ?? 0) - center.y) +
                (radii.get(node.id) ?? 0),
            ),
          0,
        )
        return { members, center, radius, index }
      })

      if (bounds.length < 2) return

      const maxRadius = bounds.reduce((maximum, bound) => Math.max(maximum, bound.radius), 0)
      const tree = quadtree(
        bounds,
        (bound) => bound.center.x,
        (bound) => bound.center.y,
      )
      for (const a of bounds) {
        const reach = a.radius + maxRadius
        tree.visit((quad, x0, y0, x1, y1) => {
          if (
            x0 > a.center.x + reach ||
            x1 < a.center.x - reach ||
            y0 > a.center.y + reach ||
            y1 < a.center.y - reach
          ) {
            return true
          }
          if (!("data" in quad)) return false
          let leaf: typeof quad | undefined = quad
          while (leaf) {
            const b = leaf.data
            if (b.index > a.index) {
              let dx = b.center.x - a.center.x
              let dy = b.center.y - a.center.y
              let distance = Math.hypot(dx, dy)
              if (distance === 0) {
                const angle = ((a.index + b.index) * Math.PI) / bounds.length
                dx = Math.cos(angle)
                dy = Math.sin(angle)
                distance = 1
              }

              const overlap = a.radius + b.radius - distance
              if (overlap > 0) {
                const push = (overlap * strength * alpha) / distance
                const x = dx * push
                const y = dy * push
                for (const node of a.members) {
                  node.vx = (node.vx ?? 0) - x
                  node.vy = (node.vy ?? 0) - y
                }
                for (const node of b.members) {
                  node.vx = (node.vx ?? 0) + x
                  node.vy = (node.vy ?? 0) + y
                }
              }
            }
            leaf = leaf.next
          }
          return false
        })
      }
    },
    {
      initialize(nodes: Node[]) {
        const nodesById = new Map(nodes.map((node) => [node.id, node]))
        const nodeIds = new Set(nodesById.keys())
        const neighbours = new Map(nodes.map((node) => [node.id, new Set<string>()]))
        for (const link of links) {
          const source = endpointId(link.source)
          const target = endpointId(link.target)
          if (nodeIds.has(source) && nodeIds.has(target)) {
            neighbours.get(source)?.add(target)
            neighbours.get(target)?.add(source)
          }
        }

        const visited = new Set<string>()
        components = []
        for (const node of nodes) {
          if (visited.has(node.id)) continue
          const members: Node[] = []
          const pending = [node.id]
          visited.add(node.id)
          while (pending.length > 0) {
            const id = pending.pop()
            if (id === undefined) continue
            const member = nodesById.get(id)
            if (member) members.push(member)
            for (const neighbour of neighbours.get(id) ?? []) {
              if (!visited.has(neighbour)) {
                visited.add(neighbour)
                pending.push(neighbour)
              }
            }
          }
          components.push(members)
        }
      },
    },
  )

  return force
}

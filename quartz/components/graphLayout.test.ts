import { strict as assert } from "node:assert"
import { test } from "node:test"
import { forceSimulation, type SimulationLinkDatum, type SimulationNodeDatum } from "d3"
import { forceSeparateComponents } from "./graphLayout"

interface Node extends SimulationNodeDatum {
  id: string
}

interface Link extends SimulationLinkDatum<Node> {
  source: string | Node
  target: string | Node
}

function midpoint(first: Node, second: Node) {
  return {
    x: ((first.x ?? 0) + (second.x ?? 0)) / 2,
    y: ((first.y ?? 0) + (second.y ?? 0)) / 2,
  }
}

function center(nodes: Node[]) {
  return {
    x: nodes.reduce((sum, node) => sum + (node.x ?? 0), 0) / nodes.length,
    y: nodes.reduce((sum, node) => sum + (node.y ?? 0), 0) / nodes.length,
  }
}

function distance(first: { x: number; y: number }, second: { x: number; y: number }) {
  return Math.hypot(first.x - second.x, first.y - second.y)
}

test("separates disconnected components and isolated nodes without stretching linked nodes", () => {
  const nodes: Node[] = [
    { id: "a", x: 0, y: 0 },
    { id: "b", x: 10, y: 0 },
    { id: "c", x: 12, y: 0 },
    { id: "d", x: 22, y: 0 },
    { id: "e", x: 32, y: 0 },
    { id: "isolated", x: 4, y: 3 },
  ]
  const links: Link[] = [
    { source: "a", target: "b" },
    { source: "c", target: "d" },
    { source: "d", target: "e" },
  ]
  const initialGroupDistance = distance(midpoint(nodes[0], nodes[1]), center(nodes.slice(2, 5)))
  const initialIsolatedDistance = distance(
    { x: nodes[5].x ?? 0, y: nodes[5].y ?? 0 },
    midpoint(nodes[0], nodes[1]),
  )

  const simulation = forceSimulation(nodes)
    .stop()
    .force(
      "component-separation",
      forceSeparateComponents<Node, Link>(links, new Map(nodes.map((node) => [node.id, 5]))),
    )
  simulation.tick(300)

  const groupDistance = distance(midpoint(nodes[0], nodes[1]), center(nodes.slice(2, 5)))
  const isolatedDistance = distance(
    { x: nodes[5].x ?? 0, y: nodes[5].y ?? 0 },
    midpoint(nodes[0], nodes[1]),
  )
  assert.ok(groupDistance > initialGroupDistance + 10)
  assert.ok(isolatedDistance > initialIsolatedDistance + 10)
  for (const [source, target] of [
    [nodes[0], nodes[1]],
    [nodes[2], nodes[3]],
    [nodes[3], nodes[4]],
  ]) {
    assert.ok(
      Math.abs(
        distance({ x: source.x ?? 0, y: source.y ?? 0 }, { x: target.x ?? 0, y: target.y ?? 0 }) -
          10,
      ) < 0.001,
    )
  }
})

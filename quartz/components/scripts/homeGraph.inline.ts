import {
  drag,
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  select,
  zoom,
  type D3DragEvent,
  type D3ZoomEvent,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from "d3"
import { simplifySlug, type FullSlug } from "../../util/path"
import { forceSeparateComponents } from "../graphLayout"
import { homeGraphData } from "../homeGraphData"
import type { ContentDetails } from "../../plugins/types"

interface GraphNode extends SimulationNodeDatum {
  id: FullSlug
  title: string
}

interface GraphLink extends SimulationLinkDatum<GraphNode> {
  source: FullSlug | GraphNode
  target: FullSlug | GraphNode
}

let dispose: (() => void) | undefined
let generation = 0

function renderGraph(
  outer: HTMLElement,
  index: Record<string, ContentDetails>,
  slugs: Set<string>,
  current?: string,
): () => void {
  try {
    const data = homeGraphData(index, slugs, current)
    const nodes: GraphNode[] = data.nodes
    const links: GraphLink[] = data.links

    outer.querySelector(".home-graph-svg")?.remove()
    const svg = select(outer)
      .append("svg")
      .attr("class", "home-graph-svg")
      .attr("aria-label", "知识图谱")
    const layer = svg.append("g")
    const lines = layer.append("g").selectAll("line").data(links).join("line")
    const root = new URL("../", window.quartzStaticUrl)
    const labels = layer
      .append("g")
      .selectAll<SVGAElement, GraphNode>("a")
      .data(nodes)
      .join((enter) => enter.append<SVGAElement>("svg:a"))
      .attr("href", (node) => new URL(simplifySlug(node.id), root).href)
      .classed(
        "graph-current",
        (node) =>
          current !== undefined && simplifySlug(node.id) === simplifySlug(current as FullSlug),
      )
      .on("click", (event: MouseEvent, node) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey ||
          !window.spaNavigate
        ) {
          return
        }
        event.preventDefault()
        window.spaNavigate(new URL(simplifySlug(node.id), root), false)
      })
    labels.append("circle").attr("r", 5)
    const text = labels
      .append("text")
      .attr("text-anchor", "middle")
      .attr("y", -11)
      .text((node) => node.title)
    const radii = new Map<FullSlug, number>()
    text.each(function (node) {
      radii.set(node.id, Math.max(55, this.getComputedTextLength() / 2 + 12))
    })

    const center = forceCenter<GraphNode>(outer.clientWidth / 2, outer.clientHeight / 2)
    const simulation = forceSimulation(nodes)
      .force("center", center)
      .force("charge", forceManyBody().strength(-250))
      .force(
        "collision",
        forceCollide<GraphNode>((node) => radii.get(node.id) ?? 55),
      )
      .force(
        "links",
        forceLink<GraphNode, GraphLink>(links)
          .id((node) => node.id)
          .distance(120),
      )
    if (current === undefined) {
      simulation.force(
        "component-separation",
        forceSeparateComponents<GraphNode, GraphLink>(links, radii),
      )
    }
    simulation.on("tick", () => {
      lines
        .attr("x1", (link) => (link.source as GraphNode).x ?? 0)
        .attr("y1", (link) => (link.source as GraphNode).y ?? 0)
        .attr("x2", (link) => (link.target as GraphNode).x ?? 0)
        .attr("y2", (link) => (link.target as GraphNode).y ?? 0)
      labels.attr("transform", (node) => `translate(${node.x ?? 0},${node.y ?? 0})`)
    })

    labels.call(
      drag<SVGAElement, GraphNode>()
        .on("start", (event: D3DragEvent<SVGAElement, GraphNode, GraphNode>, node) => {
          if (!event.active) simulation.alphaTarget(0.3).restart()
          node.fx = node.x
          node.fy = node.y
        })
        .on("drag", (event: D3DragEvent<SVGAElement, GraphNode, GraphNode>, node) => {
          node.fx = event.x
          node.fy = event.y
        })
        .on("end", (event: D3DragEvent<SVGAElement, GraphNode, GraphNode>, node) => {
          if (!event.active) simulation.alphaTarget(0)
          node.fx = null
          node.fy = null
        }),
    )
    svg.call(
      zoom<SVGSVGElement, unknown>()
        .scaleExtent([0.25, 4])
        .on("zoom", (event: D3ZoomEvent<SVGSVGElement, unknown>) => {
          layer.attr("transform", event.transform.toString())
        }),
    )

    const resize = new ResizeObserver(() => {
      center.x(outer.clientWidth / 2).y(outer.clientHeight / 2)
      simulation.alpha(0.3).restart()
    })
    resize.observe(outer)
    return () => {
      resize.disconnect()
      simulation.stop()
      svg.remove()
    }
  } catch (error) {
    console.error("[ContentGraph] Failed to render graph:", error)
    const message = document.createElement("p")
    message.textContent = "知识图谱加载失败，请刷新页面重试。"
    outer.replaceChildren(message)
    return () => message.remove()
  }
}

document.addEventListener("prenav", () => {
  generation++
  dispose?.()
  dispose = undefined
})

document.addEventListener("nav", async () => {
  dispose?.()
  dispose = undefined
  const currentGeneration = ++generation
  const container = document.querySelector<HTMLElement>(".content-graph")
  const local = container?.querySelector<HTMLElement>(".graph-container")
  const global = container?.querySelector<HTMLElement>(".global-graph-container")
  const dialog = container?.querySelector<HTMLDialogElement>(".global-graph-dialog")
  const openButton = container?.querySelector<HTMLButtonElement>(".global-graph-icon")
  const closeButton = container?.querySelector<HTMLButtonElement>(".global-graph-close")
  if (!container || !local || !global || !dialog || !openButton || !closeButton) return
  const graphDialog = dialog
  const globalContainer = global

  try {
    const slugs = new Set<string>(JSON.parse(container.dataset.contentGraphSlugs ?? "[]"))
    const index = await fetchData
    if (generation !== currentGeneration || !container.isConnected) return
    const current = container.classList.contains("content-graph-home")
      ? undefined
      : container.dataset.graphCurrent
    const disposeLocal = renderGraph(local, index, slugs, current)
    let disposeGlobal: (() => void) | undefined

    function open() {
      if (graphDialog.open) return
      graphDialog.showModal()
      disposeGlobal = renderGraph(globalContainer, index, slugs, current)
    }
    function close() {
      if (graphDialog.open) graphDialog.close()
      disposeGlobal?.()
      disposeGlobal = undefined
    }
    function onCancel(event: Event) {
      event.preventDefault()
      close()
    }
    function onBackdrop(event: MouseEvent) {
      if (event.target === graphDialog) close()
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && graphDialog.open) {
        event.preventDefault()
        close()
        return
      }
      if (event.key.toLowerCase() === "g" && (event.ctrlKey || event.metaKey) && !event.shiftKey) {
        event.preventDefault()
        if (graphDialog.open) close()
        else open()
      }
    }
    openButton.addEventListener("click", open)
    closeButton.addEventListener("click", close)
    dialog.addEventListener("cancel", onCancel)
    dialog.addEventListener("click", onBackdrop)
    document.addEventListener("keydown", onKey)
    dispose = () => {
      close()
      disposeLocal()
      openButton.removeEventListener("click", open)
      closeButton.removeEventListener("click", close)
      dialog.removeEventListener("cancel", onCancel)
      dialog.removeEventListener("click", onBackdrop)
      document.removeEventListener("keydown", onKey)
    }
  } catch (error) {
    console.error("[ContentGraph] Failed to load graph:", error)
    local.textContent = "知识图谱加载失败，请刷新页面重试。"
  }
})

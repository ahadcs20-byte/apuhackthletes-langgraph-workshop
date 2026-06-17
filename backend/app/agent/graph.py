"""
graph.py — LangGraph workflow definition
Nodes: intake → research → structure → draft → review → export
"""
# NOTE: LangGraph only. LangChain is a transitive dependency and not imported directly.
from langgraph.graph import StateGraph, END
from app.agent.state import AgentState
from app.agent.nodes import intake, research, structure, draft, review, export as export_node


def build_graph() -> StateGraph:
    graph = StateGraph(AgentState)

    # ── Register nodes ───────────────────────────────
    graph.add_node("intake",    intake.run)
    graph.add_node("research",  research.run)
    graph.add_node("structure", structure.run)
    graph.add_node("draft",     draft.run)
    graph.add_node("review",    review.run)
    graph.add_node("export",    export_node.run)

    # ── Entry point ──────────────────────────────────
    graph.set_entry_point("intake")

    # ── Edges ────────────────────────────────────────
    graph.add_edge("intake",    "research")
    graph.add_edge("research",  "structure")
    graph.add_edge("structure", "draft")
    graph.add_edge("draft",     "review")

    # Conditional: review → export OR back to draft for revision
    graph.add_conditional_edges(
        "review",
        _route_after_review,
        {"export": "export", "draft": "draft"},
    )
    graph.add_edge("export", END)

    return graph.compile()


def _route_after_review(state: AgentState) -> str:
    """
    Route to 'export' if review passes, or 'draft' if a revision is needed.
    TODO: implement rubric alignment scoring to decide automatically.
    """
    return state.get("next_node", "export")


# Compiled singleton — import this in routes
agent_graph = build_graph()

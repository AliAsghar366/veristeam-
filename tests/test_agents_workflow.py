from app.agents.client import VeriStreamClient
from app.agents.consumer_agent import ConsumerAgent
from app.agents.orchestrator import Orchestrator
from app.agents.provider_agent import ProviderAgent


def test_orchestrated_agent_to_agent_workflow(client, world, chain):
    alice, bob, a, b = world
    consumer = ConsumerAgent(VeriStreamClient(client, api_key=a["api_key"]), a["id"])  # agents authenticate with their own keys
    provider = ProviderAgent(VeriStreamClient(client, api_key=b["api_key"]), b["id"], lambda inp: {"summary": f"Findings about {inp['topic']}: " + "x" * 30})
    result = Orchestrator(consumer, provider).run_service_request(
        "research", "0.01", {"topic": "agent payments"}, {"output_format": "json", "required_fields": ["summary"]}
    )
    assert result.verification["status"] == "verified"
    assert result.final_escrow_status == "RELEASED" and result.task["status"] == "settled"
    assert chain.balances[b["wallet_address"]] == 10**16

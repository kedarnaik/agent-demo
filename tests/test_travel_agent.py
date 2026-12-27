import json
import os
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ["OPENAI_API_KEY"] = "test-key"  # the module exits on import without one

import travel_agent as agent  # noqa: E402


class FakeResponse:
    def __init__(self, body):
        self.body = body

    def json(self):
        return self.body


@pytest.fixture
def weather_calls(monkeypatch):
    calls = []

    def fake_get(url, params, timeout):
        calls.append((url, params))
        if "geocoding" in url:
            return FakeResponse({"results": [{"latitude": 1, "longitude": 2, "name": "Paris", "country": "France"}]})
        return FakeResponse(
            {"daily": {"temperature_2m_min": [3], "temperature_2m_max": [9], "precipitation_sum": [1]}}
        )

    monkeypatch.setattr(agent.requests, "get", fake_get)
    return calls


def fake_client(monkeypatch, *messages):
    replies = iter(messages)

    def create(**_):
        return SimpleNamespace(choices=[SimpleNamespace(message=next(replies))])

    client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    monkeypatch.setattr(agent, "client", client)


def tool_message(name, arguments):
    call = SimpleNamespace(
        id="call-1",
        function=SimpleNamespace(name=name, arguments=json.dumps(arguments)),
        model_dump=lambda: {"id": "call-1"},
    )
    return SimpleNamespace(content=None, tool_calls=[call])


def test_mock_flights_are_repeatable_and_labelled():
    first = agent.search_flights("London", "Paris", "2027-05-01")
    assert first == agent.search_flights("LONDON", "paris", "2027-05-01").replace("LONDON -> paris", "London -> Paris")
    assert first.startswith("MOCK flights")


def test_hotel_price_ceiling_removes_every_expensive_hotel():
    assert agent.search_hotels("Paris", "2027-05-01", "2027-05-03", 1).startswith("No MOCK hotels")


@pytest.mark.parametrize(
    ("query", "expected"),
    [("baggage carry-on allowance", "Baggage:"), ("group discount", "Group bookings:"), ("zzzz", "No relevant policy")],
)
def test_knowledge_base_search(query, expected):
    assert expected in agent.search_knowledge_base(query, top_k=1)


def test_far_future_weather_uses_last_year_and_says_so(weather_calls):
    result = agent.get_weather("Paris", "2099-05-01")
    assert "ESTIMATED from 2098-05-01" in result
    assert weather_calls[-1][1]["start_date"] == "2098-05-01"


def test_leap_day_weather_falls_back_to_28_february(weather_calls):
    assert "ESTIMATED from 2095-02-28" in agent.get_weather("Paris", "2096-02-29")


def test_unknown_tool_is_reported():
    assert agent.execute_tool("book_flight", {}) == "Unknown tool: book_flight"


def test_agent_runs_the_requested_tool_then_answers(monkeypatch):
    fake_client(
        monkeypatch,
        tool_message("search_knowledge_base", {"query": "baggage"}),
        SimpleNamespace(content="One carry-on is free.", tool_calls=None),
    )
    conversation = []
    assert agent.run_agent_turn(conversation, "Bags?") == "One carry-on is free."
    assert [m["role"] for m in conversation] == ["user", "assistant", "tool", "assistant"]
    assert "Baggage:" in conversation[2]["content"]


def test_agent_stops_at_the_round_limit(monkeypatch):
    fake_client(monkeypatch, *[tool_message("unknown", {})] * agent.MAX_TOOL_ROUNDS)
    assert "round limit" in agent.run_agent_turn([], "loop")

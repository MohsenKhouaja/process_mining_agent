import httpx
import openai
import pytest

from observe.api.runner import classify_error


def status_error(code):
    req = httpx.Request("POST", "https://x")
    return openai.APIStatusError("boom", response=httpx.Response(code, request=req), body=None)


def test_402_is_budget_exhausted():
    assert classify_error(status_error(402))[0] == "budget_exhausted"


def test_connection_and_5xx_errors_are_provider_unavailable():
    assert classify_error(openai.APIConnectionError(request=httpx.Request("POST", "https://x")))[0] == "provider_unavailable"
    assert classify_error(status_error(503))[0] == "provider_unavailable"


def test_other_exceptions_are_internal_and_do_not_leak_details():
    code, text = classify_error(RuntimeError("secret path /etc/passwd"))
    assert code == "internal" and "passwd" not in text


def test_context_length_400s_say_the_conversation_is_too_long():
    req = httpx.Request("POST", "https://x")
    e = openai.BadRequestError("This model's maximum context length is 200000 tokens", response=httpx.Response(400, request=req), body=None)
    code, text = classify_error(e)
    assert code == "context_too_long" and "new conversation" in text.lower()

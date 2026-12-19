"""Provider seam: one env var picks the model; prices come from the profile table (never assumed)."""
from __future__ import annotations

import os
from typing import Any

from langchain_core.language_models.chat_models import BaseChatModel
from pydantic import BaseModel


class ModelProfile(BaseModel):
    slug: str
    price_in_per_m: float = 0.0
    price_out_per_m: float = 0.0
    price_cache_read_per_m: float | None = None
    provider_order: list[str] | None = None
    reasoning: str = "off"               # off | low | medium
    cache_breakpoints: bool = False      # Anthropic-family: mark the system prompt as cacheable
    price_known: bool = True


# Prices in USD per million tokens (OpenRouter list prices, Dec 2026). Add a row per model you use.
PRICE_TABLE: dict[str, ModelProfile] = {
    "anthropic/claude-haiku-5.5": ModelProfile(slug="anthropic/claude-haiku-5.5", price_in_per_m=0.10, price_out_per_m=0.50,
                                               price_cache_read_per_m=0.01, cache_breakpoints=True),
    "deepseek/deepseek-v4.1-flash-1214": ModelProfile(slug="deepseek/deepseek-v4.1-flash-1214", price_in_per_m=0.14, price_out_per_m=0.28),
    "z-ai/glm-4.6": ModelProfile(slug="z-ai/glm-4.6", price_in_per_m=0.40, price_out_per_m=1.75),
}


def current_slug() -> str:
    return os.environ.get("OPENROUTER_MODEL", "anthropic/claude-haiku-5.5")


def get_profile(slug: str | None = None) -> ModelProfile:
    slug = slug or current_slug()
    if slug in PRICE_TABLE:
        p = PRICE_TABLE[slug].model_copy()
    else:
        p = ModelProfile(slug=slug, price_known=False)
    if os.environ.get("OBSERVE_PRICE_IN"):
        p.price_in_per_m, p.price_known = float(os.environ["OBSERVE_PRICE_IN"]), True
    if os.environ.get("OBSERVE_PRICE_OUT"):
        p.price_out_per_m = float(os.environ["OBSERVE_PRICE_OUT"])
    return p


def price(usage: dict[str, Any] | None, profile: ModelProfile) -> float:
    """USD cost of one LLM call from LangChain `usage_metadata`."""
    if not usage:
        return 0.0
    tin, tout = int(usage.get("input_tokens", 0) or 0), int(usage.get("output_tokens", 0) or 0)
    cached = int((usage.get("input_token_details") or {}).get("cache_read", 0) or 0)
    fresh = max(tin - cached, 0)
    cache_price = profile.price_cache_read_per_m if profile.price_cache_read_per_m is not None else profile.price_in_per_m
    return (fresh * profile.price_in_per_m + cached * cache_price + tout * profile.price_out_per_m) / 1_000_000


def get_model(role: str = "main") -> BaseChatModel:
    """Tests monkeypatch this (or pass a model into the graph builder); no model name is hard-coded elsewhere."""
    from langchain_openai import ChatOpenAI

    p = get_profile()
    extra: dict[str, Any] = {"usage": {"include": True}}
    if p.provider_order:
        extra["provider"] = {"order": p.provider_order, "allow_fallbacks": False, "require_parameters": True}
    if p.reasoning != "off":
        extra["reasoning"] = {"effort": p.reasoning}
    return ChatOpenAI(
        model=p.slug, base_url=os.environ.get("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"),
        api_key=os.environ["OPENROUTER_API_KEY"], streaming=True, temperature=0.2, stream_usage=True,
        max_retries=2, timeout=90, extra_body=extra,
        default_headers={"X-Title": "ContextPath Observe demo"},
    )
